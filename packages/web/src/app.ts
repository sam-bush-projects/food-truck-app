import type { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { publicStops } from "./public-stops.ts";
import { rateLimit, type ClientAddress } from "./rate-limit.ts";

type Deps = { db: DatabaseSync; now: () => number; clientAddress?: ClientAddress };

export function createApp({ db, now, clientAddress }: Deps): Hono {
  const app = new Hono();
  const limit = rateLimit(now, clientAddress);
  app.get("/api/stops", limit, (c) => c.json({ stops: publicStops(db, now()) }));
  return app;
}
