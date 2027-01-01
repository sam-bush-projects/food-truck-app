// What the public sees: approved trucks, stops that haven't ended or been cancelled, never an
// email address.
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
};

type Row = Omit<PublicStop, "state"> & Pick<StopTimes, "checkedInAt">;

/** Sorted by start time. */
export function publicStops(db: DatabaseSync, now: number): PublicStop[] {
  const rows = db
    .prepare(
      `SELECT stops.id, trucks.name AS truck, trucks.food, stops.place, stops.lat, stops.lon,
              stops.starts_at AS startsAt, stops.ends_at AS endsAt,
              stops.checked_in_at AS checkedInAt
       FROM stops JOIN trucks ON trucks.id = stops.truck_id
       WHERE trucks.status = 'approved' AND stops.cancelled_at IS NULL
       ORDER BY stops.starts_at, stops.id`,
    )
    .all() as Row[];
  return rows.flatMap(({ checkedInAt, ...stop }) => {
    const state = stopState({ ...stop, checkedInAt }, now);
    return state === "ended" ? [] : [{ ...stop, state }];
  });
}
