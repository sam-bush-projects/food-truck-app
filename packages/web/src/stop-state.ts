// The one rule for a stop's state. Everything else calls it.

export type StopState = "planned" | "open" | "back-soon" | "ended";

/** All times are epoch milliseconds. */
export type StopTimes = {
  startsAt: number;
  endsAt: number;
  checkedInAt: number | null;
  leftAt?: number | null;
  backSoonUntil?: number | null;
};

/** Planned, but its start has passed: "Not here yet". */
export function isLate({ state, startsAt }: { state: StopState; startsAt: number }, now: number) {
  return state === "planned" && startsAt <= now;
}

export function stopState(stop: StopTimes, now: number): StopState {
  if (now >= stop.endsAt || (stop.leftAt ?? null) !== null) return "ended";
  if (stop.checkedInAt === null || stop.checkedInAt > now) return "planned";
  // Past its time too: only the owner can say that they are back.
  return (stop.backSoonUntil ?? null) === null ? "open" : "back-soon";
}
