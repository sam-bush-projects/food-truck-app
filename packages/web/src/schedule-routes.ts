// `/schedule`: an owner's own stops.
import type { DatabaseSync } from "node:sqlite";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { requireAccount } from "./auth/access.ts";
import { privatePages } from "./auth/routes.ts";
import { schedulePage } from "./schedule-page.ts";
import { addTypedStop, truckStops, type TypedStop } from "./schedule.ts";
import { accountTruck } from "./truck.ts";

type Deps = { db: DatabaseSync; now: () => number; limit: MiddlewareHandler };
type Env = { Variables: { accountId: number; truckId: number } };

async function typedFields(c: Context): Promise<TypedStop> {
  const body: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
  const text = (name: string) => (typeof body[name] === "string" ? body[name] : "");
  const [place, lat, lon] = [text("place"), text("lat"), text("lon")];
  return { place, lat, lon, start: text("start"), end: text("end") };
}

export function addScheduleRoutes(app: Hono, { db, now, limit }: Deps): void {
  privatePages(app, limit, ["/schedule/*"]);
  const owner = requireAccount(db, now);
  const withTruck: MiddlewareHandler<Env> = async (c, next) => {
    const truck = accountTruck(db, c.var.accountId);
    if (!truck) return c.redirect("/my-truck", 303);
    c.set("truckId", truck.id);
    return next();
  };

  app.get("/schedule", owner, withTruck, (c) => {
    const time = now();
    return c.html(schedulePage(truckStops(db, c.var.truckId, time), time));
  });

  app.post("/schedule", owner, withTruck, async (c) => {
    const typed = await typedFields(c);
    const time = now();
    const wrong = addTypedStop(db, c.var.truckId, typed, time);
    if (!wrong.length) return c.redirect("/schedule", 303);
    const stops = truckStops(db, c.var.truckId, time);
    return c.html(schedulePage(stops, time, typed, wrong), 400);
  });
}
