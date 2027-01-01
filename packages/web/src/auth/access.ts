// Who may do what.
import type { MiddlewareHandler } from "hono";
import { messagePage } from "./pages.ts";

/** Refuses changes from another or no `Origin`. Compared with the settings, never with `Host`. */
export function sameSiteOnly(publicUrl: string): MiddlewareHandler {
  const { origin } = new URL(publicUrl);
  return async (c, next) => {
    if (["GET", "HEAD"].includes(c.req.method) || c.req.header("Origin") === origin) return next();
    return c.html(messagePage("That request didn't come from this site."), 403);
  };
}
