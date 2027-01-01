// Invented trucks for trying the site: `pnpm --filter @ai-bootstrap/web sample`.
import type { DatabaseSync } from "node:sqlite";
import { addAccount, addStop, addTruck, databasePath, openDatabase, transaction } from "./db.ts";

const MINUTE = 60_000;

// Times are minutes from now. A `checkedIn` stop shows as open.
const SAMPLES = [
  {
    name: "Dough Patrol",
    food: "Wood-fired pizza",
    stops: [
      {
        place: "Pioneer Park, Provo",
        lat: 40.2338,
        lon: -111.6688,
        start: -60,
        end: 120,
        checkedIn: true,
      },
      { place: "The Riverwoods, Provo", lat: 40.3004, lon: -111.6585, start: 1440, end: 1620 },
    ],
  },
  {
    name: "Green Wagon",
    food: "Falafel and salads",
    stops: [
      {
        place: "University Place, Orem",
        lat: 40.2764,
        lon: -111.6807,
        start: -30,
        end: 180,
        checkedIn: true,
      },
    ],
  },
  {
    name: "Bao Wow",
    food: "Steamed buns",
    stops: [{ place: "Orem City Center Park", lat: 40.2981, lon: -111.6953, start: 180, end: 360 }],
  },
];

/** Replaces the sample accounts (`@sample.invalid`), their trucks and stops. Nothing else. */
export function addSampleData(db: DatabaseSync, now: number): void {
  const sampleAccounts = "SELECT id FROM accounts WHERE email LIKE '%@sample.invalid'";
  transaction(db, () => {
    db.exec(`
      DELETE FROM sessions WHERE account_id IN (${sampleAccounts});
      DELETE FROM stops WHERE truck_id IN
        (SELECT id FROM trucks WHERE account_id IN (${sampleAccounts}));
      DELETE FROM repeats WHERE truck_id IN
        (SELECT id FROM trucks WHERE account_id IN (${sampleAccounts}));
      DELETE FROM trucks WHERE account_id IN (${sampleAccounts});
      DELETE FROM accounts WHERE id IN (${sampleAccounts});
    `);
    SAMPLES.forEach(({ name, food, stops }, index) => {
      const accountId = addAccount(db, `truck${index + 1}@sample.invalid`);
      const link = "https://example.com/";
      const truckId = addTruck(db, { accountId, name, food, link, status: "approved" });
      for (const { start, end, checkedIn, ...where } of stops) {
        const startsAt = now + start * MINUTE;
        const endsAt = now + end * MINUTE;
        const checkedInAt = checkedIn ? startsAt : null;
        addStop(db, { ...where, truckId, startsAt, endsAt, checkedInAt });
      }
    });
  });
}

if (import.meta.main) {
  addSampleData(openDatabase(databasePath()), Date.now());
  console.log("sample trucks added");
}
