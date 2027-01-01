// Times are shown in America/Denver for everyone.
const inDenver = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", ...options });
export const weekday = inDenver({ weekday: "short" });
export const clock = inDenver({ hour: "numeric", minute: "2-digit" });

export const backSoon = (until: number) => `Back soon, about ${clock.format(until)}`;

export const dated = inDenver({ weekday: "short", month: "short", day: "numeric" });

/** "Wed", or "Wed, May 19" over 6 days ahead, so that a weekday alone means the next one. */
export const day = (time: number, now: number) =>
  (time - now > 6 * 86_400_000 ? dated : weekday).format(time);

/** For example "Wed 11:30 AM to 2:00 PM". The end has its own day if it is another one. */
export function times(
  { startsAt, endsAt }: { startsAt: number; endsAt: number },
  now: number,
): string {
  const first = day(startsAt, now);
  const end = weekday.format(startsAt) === weekday.format(endsAt) ? "" : `${day(endsAt, now)} `;
  return `${first} ${clock.format(startsAt)} to ${end}${clock.format(endsAt)}`;
}

/** A `datetime-local` value read as Denver time, as epoch ms, or `undefined`. */
export function fromDenver(value: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  try {
    const local = Temporal.PlainDateTime.from(value, { overflow: "reject" });
    return local.toZonedDateTime("America/Denver").epochMilliseconds;
  } catch {
    return undefined; // no such date or time
  }
}

/** The `datetime-local` value for a time. */
export const toDenver = (time: number) =>
  Temporal.Instant.fromEpochMilliseconds(time)
    .toZonedDateTimeISO("America/Denver")
    .toPlainDateTime()
    .toString({ smallestUnit: "minute" });

/** The same local time, whole weeks later: 17:00 stays 17:00 across a clock change. */
export const weeksLater = (local: string, weeks: number) =>
  Temporal.PlainDateTime.from(local).add({ weeks }).toString({ smallestUnit: "minute" });
