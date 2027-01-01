// Times are shown in America/Denver for everyone.
const inDenver = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", ...options });
export const weekday = inDenver({ weekday: "short" });
export const clock = inDenver({ hour: "numeric", minute: "2-digit" });

/** For example "Wed 11:30 AM to 2:00 PM". The end has its own weekday if it is another day. */
export function times({ startsAt, endsAt }: { startsAt: number; endsAt: number }): string {
  const [first, last] = [weekday.format(startsAt), weekday.format(endsAt)];
  const end = first === last ? "" : `${last} `;
  return `${first} ${clock.format(startsAt)} to ${end}${clock.format(endsAt)}`;
}
