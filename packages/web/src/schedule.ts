// The rules for an owner's stops: times, length, overlap and launch area.
// Every query here filters by truck, so that no owner reaches another's stop.
import type { DatabaseSync } from "node:sqlite";
import { addStop, transaction } from "./db.ts";
import { fromDenver } from "./denver-time.ts";
import { stopState, type StopState, type StopTimes } from "./stop-state.ts";
import { tidy, words } from "./truck.ts";

/** Provo and Orem. */
export const LAUNCH_AREA = { south: 40.15, north: 40.36, west: -111.8, east: -111.58 };
export const LONGEST = 16 * 3_600_000;
const FURTHEST = 365 * 86_400_000; // catches a mistyped year

export type OwnStop = Required<StopTimes> & {
  id: number;
  place: string;
  lat: number;
  lon: number;
  state: StopState;
  repeatId: number | null;
  /** Its weekly repeat hasn't been stopped. */
  repeats: boolean;
};
export type TypedStop = {
  place: string;
  lat: string;
  lon: string;
  start: string;
  end: string;
  repeat?: boolean;
};

/** The truck's stops whose end is ahead, by start: left ones too, which can be put back. */
export function truckStops(db: DatabaseSync, truckId: number, now: number): OwnStop[] {
  const rows = db
    .prepare(
      `SELECT id, place, lat, lon, starts_at AS startsAt, ends_at AS endsAt,
              checked_in_at AS checkedInAt, left_at AS leftAt, back_soon_until AS backSoonUntil,
              asked_at AS askedAt, repeat_id AS repeatId,
              EXISTS (SELECT 1 FROM repeats WHERE id = repeat_id AND last_date IS NULL) AS repeats
       FROM stops WHERE truck_id = ? AND cancelled_at IS NULL ORDER BY starts_at, id`,
    )
    .all(truckId) as (Omit<OwnStop, "state" | "repeats"> & { repeats: number })[];
  return rows
    .map((stop) => ({ ...stop, repeats: Boolean(stop.repeats), state: stopState(stop, now) }))
    .filter((stop) => now < stop.endsAt);
}

/** The truck's stop `id`, if it is one that `truckStops()` lists. */
export const ownStop = (db: DatabaseSync, truckId: number, id: number, now: number) =>
  truckStops(db, truckId, now).find((stop) => stop.id === id);

/** Only before check-in: a pin means the truck checked in at that place. */
export const canChange = (stop: OwnStop) => stop.state === "planned";

/** Another stop of the truck in that time, if any. A left one is over, and counts only if `left`. */
export const overlapping = (
  db: DatabaseSync,
  truckId: number,
  id: number | null,
  startsAt: number,
  endsAt: number,
  left = false,
) =>
  db
    .prepare(
      `SELECT place FROM stops WHERE truck_id = ? AND cancelled_at IS NULL AND (left_at IS NULL OR ?)
       AND id IS NOT ? AND starts_at < ? AND ends_at > ? ORDER BY starts_at`,
    )
    .get(truckId, Number(left), id, endsAt, startsAt);

/** Reads what was typed for a new stop, or for stop `id`, and says what is wrong with it. */
export function checkStop(
  db: DatabaseSync,
  truckId: number,
  typed: TypedStop,
  now: number,
  id: number | null,
) {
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
    const other = overlapping(db, truckId, id, stop.startsAt, stop.endsAt);
    if (other) wrong.push(`Start: this overlaps your stop at ${other["place"]}.`);
  }
  return { wrong, stop };
}

/**
 * Saves a new stop, or a change to stop `id`, and returns nothing wrong; or saves nothing and
 * says what is. `undefined`: the truck has no such stop.
 */
export function saveStop(
  db: DatabaseSync,
  truckId: number,
  typed: TypedStop,
  now: number,
  id?: number,
): string[] | undefined {
  return transaction(db, () => {
    if (id !== undefined) {
      const old = ownStop(db, truckId, id, now);
      if (!old) return undefined;
      if (!canChange(old)) return ["A stop can only be changed before you check in."];
    }
    const { wrong, stop } = checkStop(db, truckId, typed, now, id ?? null);
    if (wrong.length) return wrong;
    if (id === undefined) addStop(db, { ...stop, truckId, checkedInAt: null });
    else {
      const sql = `UPDATE stops SET place = ?, lat = ?, lon = ?, starts_at = ?, ends_at = ?
                   WHERE id = ? AND truck_id = ?`;
      db.prepare(sql).run(
        ...[stop.place, stop.lat, stop.lon, stop.startsAt, stop.endsAt],
        ...[id, truckId],
      );
    }
    return wrong;
  });
}

/** Whether the truck had such a stop. An open one can be cancelled: it takes the pin down. */
export function cancelStop(db: DatabaseSync, truckId: number, id: number, now: number): boolean {
  return transaction(db, () => {
    const stop = ownStop(db, truckId, id, now);
    if (!stop) return false;
    if (stop.leftAt !== null) return true; // from an old page: it can still be put back
    const sql = "UPDATE stops SET cancelled_at = ? WHERE id = ? AND truck_id = ?";
    db.prepare(sql).run(now, id, truckId);
    return true;
  });
}
