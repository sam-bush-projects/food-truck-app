// Who may do what.
import type { DatabaseSync } from "node:sqlite";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { messagePage } from "./pages.ts";
import { sessionAccount } from "./session.ts";
import { normalEmail } from "./sign-in.ts";

// `__Host-session`: sent over HTTPS (and to localhost) only, and set by this host only.
export const COOKIE = "session";
export const sessionToken = (c: Context) => getCookie(c, COOKIE, "host") ?? "";

/** The approver is the account with the `ADMIN_EMAIL` address. Without one, nobody is. */
export const isApprover = (email: string, adminEmail: string | undefined) =>
  email === normalEmail(adminEmail);

/** 401 when not signed in, 403 when `allowed` says no. Sets `accountId`. */
export function requireAccount(
  db: DatabaseSync,
  now: () => number,
  allowed: (email: string) => boolean = () => true,
): MiddlewareHandler<{ Variables: { accountId: number } }> {
  return async (c, next) => {
    const account = sessionAccount(db, sessionToken(c), now());
    if (!account) return c.html(messagePage("Sign in to see this page."), 401);
    if (!allowed(account.email)) return c.html(messagePage("You can't see this page."), 403);
    c.set("accountId", account.id);
    return next();
  };
}

/** Refuses changes from another or no `Origin`. Compared with the settings, never with `Host`. */
export function sameSiteOnly(publicUrl: string): MiddlewareHandler {
  const { origin } = new URL(publicUrl);
  return async (c, next) => {
    if (["GET", "HEAD"].includes(c.req.method) || c.req.header("Origin") === origin) return next();
    return c.html(messagePage("That request didn't come from this site."), 403);
  };
}
