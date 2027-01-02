// Weekly repeats. Each date is an ordinary stop, so check-in, change, cancel and reports work
// on it unchanged.
import type { DatabaseSync } from "node:sqlite";
import { addStop, newId, transaction } from "./db.ts";
import { dated, fromDenver, weeksLater } from "./denver-time.ts";
import { checkStop, overlapping, ownStop, type TypedStop } from "./schedule.ts";

const AHEAD = 4;
const WEEK = 7 * 86_400_000;

type Repeat = {
  truckId: number;
  place: string;
  lat: number;
  lon: number;
  starts: string;
  ends: string;
  lastDate: string | null;
};
export type Skipped = { startsAt: number; place: string; other: string };

/** The next dates: the first 4 whose end is ahead, none after the last one. */
function coming({ starts, ends, lastDate }: Repeat, now: number) {
  const found: { date: string; startsAt: number; endsAt: number }[] = [];
  const past = Math.floor((now - fromDenver(starts)!) / WEEK) - 1;
  for (let week = Math.max(0, past); found.length < AHEAD; week++) {
    const start = weeksLater(starts, week);
    const date = start.slice(0, 10);
    if (lastDate !== null && date > lastDate) break;
    const endsAt = fromDenver(weeksLater(ends, week))!;
    if (endsAt > now) found.push({ date, startsAt: fromDenver(start)!, endsAt });
  }
  return found;
}

function addDate(
  db: DatabaseSync,
  repeatId: number,
  { truckId, place, lat, lon }: Repeat,
  { date, startsAt, endsAt }: ReturnType<typeof coming>[number],
) {
  const stop = { truckId, place, lat, lon, startsAt, endsAt, checkedInAt: null };
  addStop(db, stop, { id: repeatId, date });
}

/** Saves a weekly stop with its first 4 dates, or saves nothing and says what is wrong. */
export function saveRepeat(
  db: DatabaseSync,
  truckId: number,
  typed: TypedStop,
  now: number,
): string[] {
  return transaction(db, () => {
    const { wrong, stop } = checkStop(db, truckId, typed, now, null);
    if (wrong.length) return wrong;
    const { place, lat, lon } = stop;
    const { start: starts, end: ends } = typed;
    const repeat = { truckId, place, lat, lon, starts, ends, lastDate: null };
    const dates = coming(repeat, now);
    for (const { startsAt, endsAt } of dates) {
      const other = overlapping(db, truckId, null, startsAt, endsAt);
      if (other) {
        const on = dated.format(startsAt);
        return [`Start: on ${on} this overlaps your stop at ${other["place"]}.`];
      }
    }
    const sql = `INSERT INTO repeats (id, truck_id, place, lat, lon, starts, ends)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`;
    const id = newId();
    db.prepare(sql).run(id, truckId, place, lat, lon, starts, ends);
    for (const date of dates) addDate(db, id, repeat, date);
    return [];
  });
}

/**
 * Adds the dates that have come within reach, for one truck or all. A date that overlaps a stop
 * is returned, and tried again next time. A cancelled date has its row, so it never comes back.
 */
export function topUp(db: DatabaseSync, now: number, truckId?: number): Skipped[] {
  const repeats = db
    .prepare(
      `SELECT id, truck_id AS truckId, place, lat, lon, starts, ends, last_date AS lastDate
       FROM repeats WHERE truck_id = ifnull(?, truck_id)`,
    )
    .all(truckId ?? null) as (Repeat & { id: number })[];
  const has = db.prepare("SELECT 1 FROM stops WHERE repeat_id = ? AND repeat_date = ?");
  const skipped: Skipped[] = [];
  for (const repeat of repeats) {
    const missing = () => coming(repeat, now).filter(({ date }) => !has.get(repeat.id, date));
    if (!missing().length) continue; // no write for a read that adds nothing
    transaction(db, () => {
      for (const date of missing()) {
        const { startsAt, endsAt } = date;
        // A left stop counts: it can be put back, and its date was already said to be skipped.
        const other = overlapping(db, repeat.truckId, null, startsAt, endsAt, true);
        if (other) skipped.push({ startsAt, place: repeat.place, other: String(other["place"]) });
        else addDate(db, repeat.id, repeat, date);
      }
    });
  }
  return skipped;
}

/**
 * Makes stop `id`'s date the last one, and cancels later dates that aren't checked in.
 * `false`: the truck has no such stop.
 */
export function stopRepeat(db: DatabaseSync, truckId: number, id: number, now: number): boolean {
  return transaction(db, () => {
    const stop = ownStop(db, truckId, id, now);
    if (!stop) return false;
    const { repeatId } = stop;
    if (repeatId === null) return true;
    const sql = "SELECT repeat_date AS date FROM stops WHERE id = ?";
    const { date } = db.prepare(sql).get(id) as { date: string };
    // From an old page, a later date never brings back the ones already stopped.
    db.prepare("UPDATE repeats SET last_date = min(ifnull(last_date, ?), ?) WHERE id = ?").run(
      date,
      date,
      repeatId,
    );
    db.prepare(
      `UPDATE stops SET cancelled_at = ? WHERE repeat_id = ? AND repeat_date > ?
       AND cancelled_at IS NULL AND checked_in_at IS NULL`,
    ).run(now, repeatId, date);
    return true;
  });
}
