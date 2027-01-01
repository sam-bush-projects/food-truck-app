// The rules for an owner's stops: times, length, overlap and launch area.
// Every query here filters by truck, so that no owner reaches another's stop.
import type { DatabaseSync } from "node:sqlite";
import { addStop, transaction } from "./db.ts";
import { fromDenver } from "./denver-time.ts";
import { stopState, type StopState, type StopTimes } from "./stop-state.ts";
import { tidy, words } from "./truck.ts";

/** Provo and Orem. */
export const LAUNCH_AREA = { south: 40.15, north: 40.36, west: -111.8, east: -111.58 };
const LONGEST = 16 * 3_600_000;
const FURTHEST = 365 * 86_400_000; // catches a mistyped year

export type OwnStop = StopTimes & {
  id: number;
  place: string;
  lat: number;
  lon: number;
  state: StopState;
};
export type TypedStop = { place: string; lat: string; lon: string; start: string; end: string };

/** The truck's stops that haven't ended, by start. */
export function truckStops(db: DatabaseSync, truckId: number, now: number): OwnStop[] {
  const rows = db
    .prepare(
      `SELECT id, place, lat, lon, starts_at AS startsAt, ends_at AS endsAt,
              checked_in_at AS checkedInAt
       FROM stops WHERE truck_id = ? ORDER BY starts_at, id`,
    )
    .all(truckId) as Omit<OwnStop, "state">[];
  return rows
    .map((stop) => ({ ...stop, state: stopState(stop, now) }))
    .filter((stop) => stop.state !== "ended");
}

/** Reads what was typed, and says what is wrong with it. */
function check(db: DatabaseSync, truckId: number, typed: TypedStop, now: number) {
  const wrong: string[] = [];
  const place = tidy(typed.place);
  if (!words(place, 100)) {
    wrong.push("Place: use up to 100 characters, with a letter or a number.");
  }
  const [lat, lon] = [Number(typed.lat), Number(typed.lon)];
  const { south, north, west, east } = LAUNCH_AREA;
  if (!(lat >= south && lat <= north && lon >= west && lon <= east)) {
    wrong.push("Point: tap the map where your truck will stand, inside Provo or Orem.");
  }
  const [startsAt, endsAt] = [fromDenver(typed.start), fromDenver(typed.end)];
  if (startsAt === undefined) wrong.push("Start: pick a date and time.");
  if (endsAt === undefined) wrong.push("End: pick a date and time.");
  else if (startsAt !== undefined && endsAt <= startsAt) {
    wrong.push("End: must be after the start.");
  } else if (endsAt <= now) wrong.push("End: must be later than now.");
  else if (endsAt - now > FURTHEST) wrong.push("End: must be within a year from now.");
  else if (startsAt !== undefined && endsAt - startsAt > LONGEST) {
    wrong.push("End: a stop can last 16 hours at most.");
  }
  // With nothing wrong, both times are set.
  const stop = { place, lat, lon, startsAt: startsAt ?? 0, endsAt: endsAt ?? 0 };
  // Looked for last: only a stop that is otherwise right is compared with the others.
  if (!wrong.length) {
    const other = db
      .prepare(
        `SELECT place FROM stops WHERE truck_id = ?
         AND starts_at < ? AND ends_at > ? ORDER BY starts_at`,
      )
      .get(truckId, stop.endsAt, stop.startsAt);
    if (other) wrong.push(`Start: this overlaps your stop at ${other["place"]}.`);
  }
  return { wrong, stop };
}

/** Saves the stop and returns nothing wrong, or saves nothing and says what is. */
export function addTypedStop(
  db: DatabaseSync,
  truckId: number,
  typed: TypedStop,
  now: number,
): string[] {
  return transaction(db, () => {
    const { wrong, stop } = check(db, truckId, typed, now);
    if (!wrong.length) addStop(db, { ...stop, truckId, checkedInAt: null });
    return wrong;
  });
}
