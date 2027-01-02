import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { addAccount, addStop, addTruck, openDatabase } from "../src/db.ts";

const dir = mkdtempSync(join(tmpdir(), "backup-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const PRIVATE = ["SESSION-MARKER", "link-only@example.com", "NETWORK-MARKER", "VISITOR-MARKER"];
const rows = (db: DatabaseSync, table: string) =>
  db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all();

describe("deploy", () => {
  it("AC-12: the copy made during writes is whole and holds nothing private", async () => {
    const from = join(dir, "live.db");
    mkdirSync(join(dir, "copy"));
    const to = join(dir, "copy", "copy.db");
    const db = openDatabase(from);
    db.exec("PRAGMA wal_autocheckpoint = 0"); // new rows stay in the -wal file
    const accountId = addAccount(db, "owner@example.com");
    const truck = { accountId, name: "Taco Cart", food: "Tacos", link: "" };
    const truckId = addTruck(db, { ...truck, status: "approved" });
    const stop = { truckId, place: "Lot", lat: 40.23, lon: -111.66, checkedInAt: null };
    const stopId = addStop(db, { ...stop, startsAt: 1, endsAt: 2 });
    db.exec(`
      INSERT INTO repeats (truck_id, place, lat, lon, starts, ends)
        VALUES (${truckId}, 'Lot', 40, -111, '2027-05-12T11:00', '2027-05-12T13:00');
      INSERT INTO sessions VALUES ('SESSION-MARKER', ${accountId}, 9);
      INSERT INTO sign_in_links VALUES ('link', 'link-only@example.com', 'NETWORK-MARKER', 1, NULL);
      INSERT INTO not_here_reports VALUES (${stopId}, 'VISITOR-MARKER', 'NETWORK-MARKER', 1)`);
    const tables = ["accounts", "trucks", "stops", "repeats"];
    const saved = tables.map((table) => rows(db, table));

    const { backUp } = await import("../src/backup.ts");
    db.exec("BEGIN IMMEDIATE"); // the server is in the middle of a write
    addAccount(db, "uncommitted@example.com");
    await backUp(from, to);
    db.exec("COMMIT");
    addAccount(db, "later@example.com");

    expect(readdirSync(join(dir, "copy"))).toEqual(["copy.db"]);
    const bytes = readFileSync(to);
    for (const value of PRIVATE) expect(bytes.includes(value), value).toBe(false);
    const copy = new DatabaseSync(to, { readOnly: true });
    expect(copy.prepare("PRAGMA integrity_check").all()).toEqual([{ integrity_check: "ok" }]);
    expect(tables.map((table) => rows(copy, table))).toEqual(saved);
    for (const table of ["sessions", "sign_in_links", "not_here_reports"]) {
      expect(rows(copy, table), table).toEqual([]);
      expect(rows(db, table), `live ${table}`).toHaveLength(1);
    }
    copy.close();
    db.close();
  });
});
