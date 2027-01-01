// The one rule for a stop's state. Everything else calls it.

export type StopState = "planned" | "open" | "back-soon" | "unconfirmed" | "ended";

/** All times are epoch milliseconds. */
export type StopTimes = {
  startsAt: number;
  endsAt: number;
  checkedInAt: number | null;
  leftAt?: number | null;
  backSoonUntil?: number | null;
  /** When 2 "Not here" reports asked the owner whether they are still there. */
  askedAt?: number | null;
};

/** How long the owner has to answer before customers see "Not confirmed". */
export const ANSWER_TIME = 10 * 60_000;

/** The truck checked in and hasn't left. */
export const isHere = (state: StopState) =>
  state === "open" || state === "back-soon" || state === "unconfirmed";

/** Customers expect the truck there now, so they can say that it isn't. */
export const isReportable = (state: StopState) => state === "open" || state === "unconfirmed";

/** Planned, but its start has passed: "Not here yet". */
export function isLate({ state, startsAt }: { state: StopState; startsAt: number }, now: number) {
  return state === "planned" && startsAt <= now;
}

export function stopState(stop: StopTimes, now: number): StopState {
  if (now >= stop.endsAt || (stop.leftAt ?? null) !== null) return "ended";
  if (stop.checkedInAt === null || stop.checkedInAt > now) return "planned";
  // Past its time too: only the owner can say that they are back.
  if ((stop.backSoonUntil ?? null) !== null) return "back-soon";
  const askedAt = stop.askedAt ?? null;
  return askedAt !== null && now >= askedAt + ANSWER_TIME ? "unconfirmed" : "open";
}
