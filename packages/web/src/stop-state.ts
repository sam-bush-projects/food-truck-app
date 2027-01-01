// The one rule for a stop's state. Everything else calls it.

export type StopState = "planned" | "open" | "ended";

/** All times are epoch milliseconds. */
export type StopTimes = { startsAt: number; endsAt: number; checkedInAt: number | null };

/** Planned, but its start has passed: "Not here yet". */
export function isLate({ state, startsAt }: { state: StopState; startsAt: number }, now: number) {
  return state === "planned" && startsAt <= now;
}

export function stopState(stop: StopTimes, now: number): StopState {
  if (now >= stop.endsAt) return "ended";
  if (stop.checkedInAt !== null && stop.checkedInAt <= now) return "open";
  return "planned";
}
