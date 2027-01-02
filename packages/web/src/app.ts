import type { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { sameSiteOnly } from "./auth/access.ts";
import { addSignInRoutes } from "./auth/routes.ts";
import { printMail, type SendMail } from "./mailer.ts";
import { mapData } from "./map-data.ts";
import { addMapRoutes, mapFilePath } from "./map-routes.ts";
import { randomKey } from "./network-hash.ts";
import { addNotHereRoutes } from "./not-here-routes.ts";
import { privacyPage } from "./privacy-page.ts";
import { publicPage } from "./public-page.ts";
import { publicStops } from "./public-stops.ts";
import { rateLimit, type ClientAddress } from "./rate-limit.ts";
import { addScheduleRoutes } from "./schedule-routes.ts";
import { securityHeaders } from "./security-headers.ts";
import { addTruckRoutes } from "./truck-routes.ts";

type Deps = {
  db: DatabaseSync;
  now: () => number;
  clientAddress?: ClientAddress;
  mapFile?: string;
  publicUrl?: string;
  sendMail?: SendMail;
  hashKey?: string;
  adminEmail?: string;
  contactEmail?: string;
};

export function createApp(deps: Deps): Hono {
  const { db, now, clientAddress, mapFile = mapFilePath(), adminEmail } = deps;
  const { publicUrl = "http://localhost:3000", sendMail = printMail, hashKey = randomKey() } = deps;
  const app = new Hono();
  const limit = rateLimit(now, clientAddress);
  app.use(securityHeaders(publicUrl));
  app.use(sameSiteOnly(publicUrl));
  // Outside the request limits, so that frequent health checks are never refused.
  app.get("/healthz", (c) => {
    c.header("Cache-Control", "no-store");
    try {
      db.prepare("SELECT 1 FROM accounts LIMIT 1").get();
      return c.text("ok");
    } catch {
      return c.text("unavailable", 503);
    }
  });
  const signIn = { clientAddress, publicUrl, sendMail, hashKey, adminEmail };
  addSignInRoutes(app, { db, now, limit, ...signIn });
  addTruckRoutes(app, { db, now, limit, adminEmail });
  addScheduleRoutes(app, { db, now, limit });
  addNotHereRoutes(app, { db, now, limit, clientAddress, hashKey });
  // Their own, higher count: one visitor panning the map makes many range requests.
  addMapRoutes(app, rateLimit(now, clientAddress, 3000), mapFile);
  app.get("/", limit, (c) => {
    const time = now();
    return c.html(publicPage(publicStops(db, time), time));
  });
  app.get("/privacy", limit, (c) => c.html(privacyPage(deps.contactEmail)));
  app.get("/api/stops", limit, (c) => c.json({ stops: publicStops(db, now()) }));
  app.get("/api/map", limit, (c) => {
    const time = now();
    return c.json(mapData(publicStops(db, time), time));
  });
  return app;
}
