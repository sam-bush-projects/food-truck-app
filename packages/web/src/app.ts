import type { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { mapData } from "./map-data.ts";
import { addMapRoutes, mapFilePath } from "./map-routes.ts";
import { publicPage } from "./public-page.ts";
import { publicStops } from "./public-stops.ts";
import { rateLimit, type ClientAddress } from "./rate-limit.ts";
import { securityHeaders } from "./security-headers.ts";

type Deps = {
  db: DatabaseSync;
  now: () => number;
  clientAddress?: ClientAddress;
  mapFile?: string;
};

export function createApp({ db, now, clientAddress, mapFile = mapFilePath() }: Deps): Hono {
  const app = new Hono();
  const limit = rateLimit(now, clientAddress);
  app.use(securityHeaders);
  // Their own, higher count: one visitor panning the map makes many range requests.
  addMapRoutes(app, rateLimit(now, clientAddress, 3000), mapFile);
  app.get("/", limit, (c) => {
    const time = now();
    return c.html(publicPage(publicStops(db, time), time));
  });
  app.get("/api/stops", limit, (c) => c.json({ stops: publicStops(db, now()) }));
  app.get("/api/map", limit, (c) => {
    const time = now();
    return c.json(mapData(publicStops(db, time), time));
  });
  return app;
}
