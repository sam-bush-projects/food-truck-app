// `/schedule`: an owner's own stops.
import type { DatabaseSync } from "node:sqlite";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { html } from "hono/html";
import { requireAccount } from "./auth/access.ts";
import { page } from "./auth/pages.ts";
import { privatePages } from "./auth/routes.ts";
import { ACTIONS, tap } from "./check-in.ts";
import { saveRepeat, stopRepeat, topUp } from "./repeat.ts";
import { changePage, schedulePage, typedStop } from "./schedule-page.ts";
import { cancelStop, ownStop, saveStop, truckStops, type TypedStop } from "./schedule.ts";
import { accountTruck } from "./truck.ts";

type Deps = { db: DatabaseSync; now: () => number; limit: MiddlewareHandler };
type Env = { Variables: { accountId: number; truckId: number } };

async function typedFields(c: Context): Promise<TypedStop> {
  const body: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
  const text = (name: string) => (typeof body[name] === "string" ? body[name] : "");
  const [place, lat, lon] = [text("place"), text("lat"), text("lon")];
  const repeat = text("repeat") === "weekly";
  return { place, lat, lon, start: text("start"), end: text("end"), repeat };
}

const noStop = (c: Context) => {
  const back = html`<p>You have no such stop.</p>
    <p><a href="/schedule">Back to my schedule</a></p>`;
  return c.html(page(back, "My schedule"), 404);
};

export function addScheduleRoutes(app: Hono, { db, now, limit }: Deps): void {
  privatePages(app, limit, ["/schedule/*"]);
  const owner = requireAccount(db, now);
  const withTruck: MiddlewareHandler<Env> = async (c, next) => {
    const truck = accountTruck(db, c.var.accountId);
    if (!truck) return c.redirect("/my-truck", 303);
    c.set("truckId", truck.id);
    return next();
  };

  // Every view of the schedule first adds the weekly dates that have come within reach.
  const view = (
    truckId: number,
    time: number,
    typed?: TypedStop,
    wrong?: string[],
    refused?: string[],
  ) => {
    const skipped = topUp(db, time, truckId);
    const stops = truckStops(db, truckId, time);
    return schedulePage(stops, time, typed, wrong, refused, skipped);
  };

  app.get("/schedule", owner, withTruck, (c) => c.html(view(c.var.truckId, now())));

  app.post("/schedule", owner, withTruck, async (c) => {
    const typed = await typedFields(c);
    const time = now();
    const save = typed.repeat ? saveRepeat : saveStop;
    const wrong = save(db, c.var.truckId, typed, time);
    if (!wrong?.length) return c.redirect("/schedule", 303);
    return c.html(view(c.var.truckId, time, typed, wrong), 400);
  });

  app.get("/schedule/:id", owner, withTruck, (c) => {
    const id = Number(c.req.param("id"));
    const stop = ownStop(db, c.var.truckId, id, now());
    if (!stop) return noStop(c);
    return c.html(changePage(id, typedStop(stop), stop.repeatId !== null));
  });

  app.post("/schedule/:id", owner, withTruck, async (c) => {
    const id = Number(c.req.param("id"));
    const typed = await typedFields(c);
    const wrong = saveStop(db, c.var.truckId, typed, now(), id);
    if (!wrong) return noStop(c);
    if (!wrong.length) return c.redirect("/schedule", 303);
    const repeated = ownStop(db, c.var.truckId, id, now())?.repeatId != null;
    return c.html(changePage(id, typed, repeated, wrong), 400);
  });

  for (const action of ACTIONS) {
    app.post(`/schedule/:id/${action}`, owner, withTruck, async (c) => {
      const body: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
      const [id, time] = [Number(c.req.param("id")), now()];
      const refused = tap(db, c.var.truckId, id, action, time, Number(body["end"]));
      if (!refused) return noStop(c);
      if (!refused.length) return c.redirect("/schedule", 303);
      return c.html(view(c.var.truckId, time, undefined, [], refused), 400);
    });
  }

  app.post("/schedule/:id/stop-repeat", owner, withTruck, (c) =>
    stopRepeat(db, c.var.truckId, Number(c.req.param("id")), now())
      ? c.redirect("/schedule", 303)
      : noStop(c),
  );

  app.post("/schedule/:id/cancel", owner, withTruck, (c) =>
    cancelStop(db, c.var.truckId, Number(c.req.param("id")), now())
      ? c.redirect("/schedule", 303)
      : noStop(c),
  );
}
