// At most 300 requests a minute (or the given limit) from one address.
// Counts live in memory only, never in the database.
import { isIP } from "node:net";
import type { Context, MiddlewareHandler } from "hono";

const LIMIT = 300;
const WINDOW_MS = 60_000;

export type ClientAddress = (c: Context) => string | undefined;

/** One key per client: an IPv4 address, or an IPv6 /64. Anything else shares one key. */
export function clientKey(address = ""): string {
  const ip = address.replace(/%.*$/, ""); // the zone id
  if (isIP(ip) !== 6) return isIP(ip) === 4 ? ip : "unknown";
  const short = new URL(`http://[${ip}]`).hostname.slice(1, -1); // one spelling per address
  const mapped = /^::ffff:([^:]+):([^:]+)$/.exec(short);
  if (mapped) {
    const bytes = mapped
      .slice(1)
      .flatMap((hex) => [parseInt(hex, 16) >> 8, parseInt(hex, 16) & 255]);
    return bytes.join(".");
  }
  const [head = [], tail = []] = short.split("::").map((part) => part.split(":").filter(Boolean));
  const zeros = Array<string>(8 - head.length - tail.length).fill("0");
  return [...head, ...zeros, ...tail].slice(0, 4).join(":");
}

/** Routes given the same returned handler share one count per client. */
export function rateLimit(
  now: () => number,
  clientAddress?: ClientAddress,
  limit = LIMIT,
): MiddlewareHandler {
  const counts = new Map<string, number>();
  let current = NaN;
  return async (c, next) => {
    const time = now();
    const window = Math.floor(time / WINDOW_MS);
    // Everyone's window ends together, so old counts go all at once.
    if (window !== current) counts.clear();
    current = window;

    const key = clientKey(clientAddress?.(c));
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count <= limit) return next();
    const wait = Math.ceil(((window + 1) * WINDOW_MS - time) / 1000);
    const error = "Too many requests. Please wait a minute and try again.";
    return c.json({ error }, 429, { "Retry-After": String(wait) });
  };
}
