// The one rule for a stop's state. Everything else calls it.

export type StopState = "planned" | "open" | "ended";

/** All times are epoch milliseconds. */
export type StopTimes = { startsAt: number; endsAt: number; checkedInAt: number | null };

export function stopState(stop: StopTimes, now: number): StopState {
  if (now >= stop.endsAt) return "ended";
  if (stop.checkedInAt !== null && stop.checkedInAt <= now) return "open";
  return "planned";
}
