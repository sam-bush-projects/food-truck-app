import type { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { publicPage } from "./public-page.ts";
import { publicStops } from "./public-stops.ts";
import { rateLimit, type ClientAddress } from "./rate-limit.ts";
import { securityHeaders } from "./security-headers.ts";

type Deps = { db: DatabaseSync; now: () => number; clientAddress?: ClientAddress };

export function createApp({ db, now, clientAddress }: Deps): Hono {
  const app = new Hono();
  const limit = rateLimit(now, clientAddress);
  app.use(securityHeaders);
  app.get("/", limit, (c) => {
    const time = now();
    return c.html(publicPage(publicStops(db, time), time));
  });
  app.get("/api/stops", limit, (c) => c.json({ stops: publicStops(db, now()) }));
  return app;
}
