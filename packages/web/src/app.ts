import type { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { sameSiteOnly } from "./auth/access.ts";
import { addSignInRoutes } from "./auth/routes.ts";
import { printMail, type SendMail } from "./mailer.ts";
import { mapData } from "./map-data.ts";
import { addMapRoutes, mapFilePath } from "./map-routes.ts";
import { randomKey } from "./network-hash.ts";
import { publicPage } from "./public-page.ts";
import { publicStops } from "./public-stops.ts";
import { rateLimit, type ClientAddress } from "./rate-limit.ts";
import { securityHeaders } from "./security-headers.ts";

type Deps = {
  db: DatabaseSync;
  now: () => number;
  clientAddress?: ClientAddress;
  mapFile?: string;
  publicUrl?: string;
  sendMail?: SendMail;
  hashKey?: string;
};

export function createApp(deps: Deps): Hono {
  const { db, now, clientAddress, mapFile = mapFilePath() } = deps;
  const { publicUrl = "http://localhost:3000", sendMail = printMail, hashKey = randomKey() } = deps;
  const app = new Hono();
  const limit = rateLimit(now, clientAddress);
  app.use(securityHeaders);
  app.use(sameSiteOnly(publicUrl));
  addSignInRoutes(app, { db, now, limit, clientAddress, publicUrl, sendMail, hashKey });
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
