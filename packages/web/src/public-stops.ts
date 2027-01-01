// What the public sees: approved trucks, stops that haven't ended, been left or been
// cancelled, never an email address.
// This is the only public query. Every public view is built from it.
import type { DatabaseSync } from "node:sqlite";
import { stopState, type StopState, type StopTimes } from "./stop-state.ts";

export type PublicStop = {
  id: number;
  truck: string;
  food: string;
  place: string;
  lat: number;
  lon: number;
  startsAt: number;
  endsAt: number;
  state: Exclude<StopState, "ended">;
  /** Only on a `back-soon` stop. */
  backSoonUntil?: number;
};

type Row = Omit<PublicStop, "state" | "backSoonUntil"> &
  Required<Pick<StopTimes, "checkedInAt" | "leftAt" | "backSoonUntil" | "askedAt">>;

/** Sorted by start time. */
export function publicStops(db: DatabaseSync, now: number): PublicStop[] {
  const rows = db
    .prepare(
      `SELECT stops.id, trucks.name AS truck, trucks.food, stops.place, stops.lat, stops.lon,
              stops.starts_at AS startsAt, stops.ends_at AS endsAt,
              stops.checked_in_at AS checkedInAt, stops.left_at AS leftAt,
              stops.back_soon_until AS backSoonUntil, stops.asked_at AS askedAt
       FROM stops JOIN trucks ON trucks.id = stops.truck_id
       WHERE trucks.status = 'approved' AND stops.cancelled_at IS NULL
       ORDER BY stops.starts_at, stops.id`,
    )
    .all() as Row[];
  return rows.flatMap(({ checkedInAt, leftAt, backSoonUntil, askedAt, ...stop }) => {
    const state = stopState({ ...stop, checkedInAt, leftAt, backSoonUntil, askedAt }, now);
    if (state === "ended") return [];
    return [{ ...stop, state, ...(state === "back-soon" && { backSoonUntil: backSoonUntil! }) }];
  });
}
