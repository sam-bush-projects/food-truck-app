import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { StopTimes } from "./stop-state.ts";

/** Applied in order, tracked by `PRAGMA user_version`. Append only: never edit an entry. */
const MIGRATIONS = [
  `CREATE TABLE accounts (
     id INTEGER PRIMARY KEY,
     email TEXT NOT NULL UNIQUE
   );
   CREATE TABLE trucks (
     id INTEGER PRIMARY KEY,
     account_id INTEGER NOT NULL UNIQUE REFERENCES accounts (id),
     name TEXT NOT NULL,
     food TEXT NOT NULL,
     link TEXT NOT NULL,
     status TEXT NOT NULL CHECK (status IN ('waiting', 'approved', 'refused'))
   );
   CREATE TABLE stops (
     id INTEGER PRIMARY KEY,
     truck_id INTEGER NOT NULL REFERENCES trucks (id),
     place TEXT NOT NULL,
     lat REAL NOT NULL,
     lon REAL NOT NULL,
     starts_at INTEGER NOT NULL,
     ends_at INTEGER NOT NULL,
     checked_in_at INTEGER
   );`,
  `CREATE TABLE sign_in_links (
     token_hash TEXT PRIMARY KEY,
     email TEXT NOT NULL,
     network_hash TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     used_at INTEGER
   );
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY,
     account_id INTEGER NOT NULL REFERENCES accounts (id),
     expires_at INTEGER NOT NULL
   );`,
  `ALTER TABLE stops ADD COLUMN cancelled_at INTEGER;`,
  `ALTER TABLE stops ADD COLUMN left_at INTEGER;
   ALTER TABLE stops ADD COLUMN back_soon_until INTEGER;`,
  `ALTER TABLE stops ADD COLUMN asked_at INTEGER;
   CREATE TABLE not_here_reports (
     stop_id INTEGER NOT NULL REFERENCES stops (id) ON DELETE CASCADE,
     visitor_hash TEXT NOT NULL,
     network_hash TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     UNIQUE (stop_id, visitor_hash),
     UNIQUE (stop_id, network_hash)
   );`,
  // `starts` and `ends` are the first date's Denver times, as typed. `repeat_date` stays when
  // the owner moves that date.
  `CREATE TABLE repeats (
     id INTEGER PRIMARY KEY,
     truck_id INTEGER NOT NULL REFERENCES trucks (id),
     place TEXT NOT NULL,
     lat REAL NOT NULL,
     lon REAL NOT NULL,
     starts TEXT NOT NULL,
     ends TEXT NOT NULL,
     last_date TEXT
   );
   ALTER TABLE stops ADD COLUMN repeat_id INTEGER REFERENCES repeats (id);
   ALTER TABLE stops ADD COLUMN repeat_date TEXT;
   CREATE UNIQUE INDEX stops_repeat_date ON stops (repeat_id, repeat_date);`,
];

/** The `DATABASE_PATH` setting, or a file in the package's `data/` folder. */
export function databasePath(): string {
  return (
    process.env["DATABASE_PATH"] ||
    fileURLToPath(new URL("../data/food-truck-map.db", import.meta.url))
  );
}

/** Runs `work` in one transaction: all of it is saved, or none of it. */
export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
  transaction(db, () => {
    const applied = Number(db.prepare("PRAGMA user_version").get()?.["user_version"]);
    for (const migration of MIGRATIONS.slice(applied)) db.exec(migration);
    // Never lowers the version: a newer release may have opened this file.
    if (applied < MIGRATIONS.length) db.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
  });
  return db;
}

let lastId = 0;

/**
 * The id for a new account, truck, stop or repeat. SQLite gives a deleted highest id to the next
 * row, so an old link or form could act on someone else's. These come from the time, in
 * microseconds: always growing, so lists by id stay oldest first, and exact as a number until
 * 2255. After a restart only the clock keeps them growing, so it must not have gone back.
 */
export function newId(): number {
  lastId = Math.max(lastId + 1, Date.now() * 1000);
  return lastId;
}

export function addAccount(db: DatabaseSync, email: string): number {
  const id = newId();
  db.prepare("INSERT INTO accounts (id, email) VALUES (?, ?)").run(id, email);
  return id;
}

export function addTruck(
  db: DatabaseSync,
  truck: {
    accountId: number;
    name: string;
    food: string;
    link: string;
    status: "waiting" | "approved" | "refused";
  },
): number {
  const id = newId();
  db.prepare(
    "INSERT INTO trucks (id, account_id, name, food, link, status) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, truck.accountId, truck.name, truck.food, truck.link, truck.status);
  return id;
}

export function addStop(
  db: DatabaseSync,
  stop: StopTimes & { truckId: number; place: string; lat: number; lon: number },
  repeat?: { id: number; date: string },
): number {
  const id = newId();
  db.prepare(
    `INSERT INTO stops
       (id, truck_id, place, lat, lon, starts_at, ends_at, checked_in_at, repeat_id, repeat_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    stop.truckId,
    stop.place,
    stop.lat,
    stop.lon,
    stop.startsAt,
    stop.endsAt,
    stop.checkedInAt,
    repeat?.id ?? null,
    repeat?.date ?? null,
  );
  return id;
}
