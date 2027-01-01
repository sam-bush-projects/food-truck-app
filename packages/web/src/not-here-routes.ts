// `/stops/:id/not-here`: a visitor reports that a truck isn't there.
import type { DatabaseSync } from "node:sqlite";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { privatePages } from "./auth/routes.ts";
import { hashToken, newToken } from "./auth/session.ts";
import { networkHash } from "./network-hash.ts";
import { askPage, noReportPage, thanksPage } from "./not-here-page.ts";
import { addReport, reportable } from "./not-here.ts";
import type { ClientAddress } from "./rate-limit.ts";

type Deps = {
  db: DatabaseSync;
  now: () => number;
  limit: MiddlewareHandler;
  clientAddress: ClientAddress | undefined;
  hashKey: string;
};

// `__Host-visitor`, for a day, which covers most stops. The network address counts too.
const FLAGS = { prefix: "host", httpOnly: true, secure: true, sameSite: "Lax" } as const;

/** The browser's random token. A new one is set when it has none. */
function visitorToken(c: Context): string {
  const old = getCookie(c, "visitor", "host");
  if (old) return old;
  const token = newToken();
  setCookie(c, "visitor", token, { ...FLAGS, maxAge: 86_400 });
  return token;
}

export function addNotHereRoutes(app: Hono, deps: Deps): void {
  const { db, now, hashKey, clientAddress } = deps;
  privatePages(app, deps.limit, ["/stops/*"]);

  app.get("/stops/:id/not-here", (c) => {
    const stop = reportable(db, Number(c.req.param("id")), now());
    return stop ? c.html(askPage(stop)) : c.html(noReportPage(), 404);
  });

  app.post("/stops/:id/not-here", (c) => {
    const time = now();
    const stop = reportable(db, Number(c.req.param("id")), time);
    if (!stop) return c.html(noReportPage(), 404);
    const visitor = hashToken(visitorToken(c));
    const network = networkHash(hashKey, clientAddress?.(c));
    addReport(db, { stopId: stop.id, visitor, network, now: time });
    return c.html(thanksPage());
  });
}
