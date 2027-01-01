// The one-tap buttons on the owner's schedule: which fit a stop, and what each does.
import type { DatabaseSync } from "node:sqlite";
import { transaction } from "./db.ts";
import { toDenver } from "./denver-time.ts";
import { clearReports } from "./not-here.ts";
import { LONGEST, overlapping, truckStops, type OwnStop } from "./schedule.ts";
import { isHere } from "./stop-state.ts";

export const ACTIONS = [
  "still-here",
  "here",
  "more-time",
  "back-soon",
  "back",
  "leave",
  "put-back",
] as const;
export type Action = (typeof ACTIONS)[number];

const MORE_TIME = 30 * 60_000;
const BACK_IN = 20 * 60_000;

const date = (time: number) => toDenver(time).slice(0, 10);
/** A stop that started yesterday and is still on counts too. */
const onTheDay = ({ startsAt }: OwnStop, now: number) =>
  startsAt <= now || date(startsAt) === date(now);

export function taps(stop: OwnStop, now: number): Action[] {
  if (stop.leftAt !== null) return ["put-back"];
  if (stop.state === "planned") return onTheDay(stop, now) ? ["here"] : [];
  const here: Action[] = ["more-time", stop.state === "back-soon" ? "back" : "back-soon", "leave"];
  return stop.askedAt === null ? here : ["still-here", ...here];
}

/**
 * Does what a button says and returns nothing wrong, or says why not. A button that no longer
 * fits (a second tap, an old page) changes nothing. `end` is the end the page showed.
 * `undefined`: the truck has no such stop.
 */
export function tap(
  db: DatabaseSync,
  truckId: number,
  id: number,
  action: Action,
  now: number,
  end: number,
): string[] | undefined {
  return transaction(db, () => {
    const stops = truckStops(db, truckId, now);
    const stop = stops.find((own) => own.id === id);
    if (!stop) return undefined;
    if (action === "here" && stop.state === "planned" && !onTheDay(stop, now)) {
      return ["You can check in on the day of the stop."];
    }
    if (!taps(stop, now).includes(action)) return [];

    const set = (columns: string, ...values: (number | null)[]) => {
      db.prepare(`UPDATE stops SET ${columns} WHERE id = ? AND truck_id = ?`).run(
        ...values,
        id,
        truckId,
      );
      return [];
    };
    const openElsewhere = stops.some((own) => own.id !== id && isHere(own.state));
    const ELSEWHERE = "You're open at another stop. Tap \"We've left\" there first.";

    // These answer the question that "Not here" reports asked. More time doesn't.
    if (action === "still-here" || action === "back-soon" || action === "leave") {
      clearReports(db, id);
    }

    switch (action) {
      case "still-here":
        return [];
      case "here":
        return openElsewhere ? [ELSEWHERE] : set("checked_in_at = ?", now);
      case "more-time": {
        if (end !== stop.endsAt) return [];
        const later = stop.endsAt + MORE_TIME;
        if (later - stop.startsAt > LONGEST) return ["A stop can last 16 hours at most."];
        const next = overlapping(db, truckId, id, stop.endsAt, later);
        if (next) return [`That would overlap your stop at ${next["place"]}.`];
        return set("ends_at = ?", later);
      }
      case "back-soon":
        return set("back_soon_until = ?", now + BACK_IN);
      case "back":
        return set("back_soon_until = ?", null);
      case "leave":
        return set("left_at = ?, back_soon_until = ?", now, null);
      case "put-back": {
        if (openElsewhere) return [ELSEWHERE];
        const other = overlapping(db, truckId, id, stop.startsAt, stop.endsAt);
        if (other) return [`This now overlaps your stop at ${other["place"]}.`];
        return set("left_at = ?", null);
      }
    }
  });
}
