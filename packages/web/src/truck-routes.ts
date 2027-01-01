// Truck sign-up, for owners, and approval, for the approver.
import type { DatabaseSync } from "node:sqlite";
import type { Hono, MiddlewareHandler } from "hono";
import { approvalPage } from "./approval-page.ts";
import { isApprover, requireAccount } from "./auth/access.ts";
import { messagePage } from "./auth/pages.ts";
import { privatePages } from "./auth/routes.ts";
import { signUpPage, truckPage } from "./owner-page.ts";
import { accountTruck, decideTruck, signUpTruck, waitingTrucks } from "./truck.ts";

type Deps = {
  db: DatabaseSync;
  now: () => number;
  limit: MiddlewareHandler;
  adminEmail: string | undefined;
};

export function addTruckRoutes(app: Hono, { db, now, limit, adminEmail }: Deps): void {
  privatePages(app, limit, ["/my-truck/*", "/approvals/*"]);
  const owner = requireAccount(db, now);
  const approver = requireAccount(db, now, (email) => isApprover(email, adminEmail));

  app.get("/my-truck", owner, (c) => {
    const truck = accountTruck(db, c.var.accountId);
    return c.html(truck ? truckPage(truck) : signUpPage());
  });

  app.post("/my-truck", owner, async (c) => {
    const body: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
    const text = (name: string) => (typeof body[name] === "string" ? body[name] : "");
    const typed = { name: text("name"), food: text("food"), link: text("link") };
    const wrong = signUpTruck(db, c.var.accountId, typed);
    if (!wrong.length) return c.redirect("/my-truck", 303);
    const truck = accountTruck(db, c.var.accountId); // as after a double tap on the button
    return c.html(truck ? truckPage(truck, wrong) : signUpPage(typed, wrong), 400);
  });

  app.get("/approvals", approver, (c) => c.html(approvalPage(waitingTrucks(db))));

  for (const [verb, status] of [
    ["approve", "approved"],
    ["refuse", "refused"],
  ] as const) {
    app.post(`/approvals/:id/${verb}`, approver, (c) =>
      decideTruck(db, Number(c.req.param("id")), status)
        ? c.redirect("/approvals", 303)
        : c.html(messagePage("No truck is waiting there."), 404),
    );
  }
}
