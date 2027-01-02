import type { DatabaseSync } from "node:sqlite";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, setCookie } from "hono/cookie";
import type { SendMail } from "../mailer.ts";
import { networkHash } from "../network-hash.ts";
import type { ClientAddress } from "../rate-limit.ts";
import { COOKIE, isApprover, requireAccount, sessionToken } from "./access.ts";
import { deleteAccount } from "./account.ts";
import { confirmPage, deletedPage, deletePage, messagePage, signInPage } from "./pages.ts";
import { endSession, SESSION_SECONDS, sessionAccount } from "./session.ts";
import { confirmLink, linkEmail, normalEmail, requestLink } from "./sign-in.ts";

type Deps = {
  db: DatabaseSync;
  now: () => number;
  limit: MiddlewareHandler;
  clientAddress: ClientAddress | undefined;
  publicUrl: string;
  sendMail: SendMail;
  hashKey: string;
  adminEmail: string | undefined;
};

const FLAGS = { prefix: "host", httpOnly: true, secure: true, sameSite: "Lax" } as const;

const field = async (c: Context, name: string) =>
  (await c.req.parseBody().catch(() => undefined))?.[name];

const badLink = (c: Context) =>
  c.html(messagePage("This link has expired or was already used. Ask for a new one."), 400);

const small = bodyLimit({
  maxSize: 10 * 1024,
  onError: (c) => c.html(messagePage("That was too much to send."), 413),
});
// These pages name who is signed in, or can sign someone in: never cached.
const noStore: MiddlewareHandler = async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
};

/** What every page behind or around sign-in gets: no caching, the limit and small bodies. */
export function privatePages(app: Hono, limit: MiddlewareHandler, paths: string[]): void {
  for (const path of paths) app.use(path, noStore, limit, small);
}

export function addSignInRoutes(app: Hono, deps: Deps): void {
  const { db, now, publicUrl, sendMail } = deps;
  privatePages(app, deps.limit, ["/sign-in/*", "/sign-out", "/account/delete"]);
  const owner = requireAccount(db, now);

  app.get("/sign-in", (c) => {
    const email = sessionAccount(db, sessionToken(c), now())?.email;
    return c.html(signInPage(email, !!email && isApprover(email, deps.adminEmail)));
  });

  app.post("/sign-in", async (c) => {
    const email = normalEmail(await field(c, "email"));
    if (!email) return c.html(messagePage("Email: enter one email address."), 400);
    const network = networkHash(deps.hashKey, deps.clientAddress?.(c));
    const token = requestLink(db, email, network, now());
    if (!token) return c.html(messagePage("Too many links asked for. Try again in an hour."), 429);
    const link = new URL("/sign-in/confirm", publicUrl);
    link.searchParams.set("token", token);
    const text = `Open this link to sign in. It works once, for 15 minutes.\n\n${link.href}\n\nIf you didn't ask for it, ignore this email.`;
    try {
      await sendMail({ to: email, subject: "Your sign-in link", text });
    } catch (error) {
      // Not the message: it can hold the address.
      const { code, name } = error as { code?: string; name?: string };
      console.error(`sign-in mail failed: ${code ?? name ?? "unknown error"}`);
      return c.html(messagePage("We couldn't send the email. Please try again later."), 503);
    }
    return c.html(messagePage("Check your email for a sign-in link. It works for 15 minutes."));
  });

  app.get("/sign-in/confirm", (c) => {
    const token = c.req.query("token") ?? "";
    const email = linkEmail(db, token, now());
    return email ? c.html(confirmPage(email, token)) : badLink(c);
  });

  app.post("/sign-in/confirm", async (c) => {
    const token = await field(c, "token");
    const session = typeof token === "string" ? confirmLink(db, token, now()) : undefined;
    if (!session) return badLink(c);
    endSession(db, sessionToken(c)); // the one this browser had before, if any
    setCookie(c, COOKIE, session, { ...FLAGS, maxAge: SESSION_SECONDS });
    return c.redirect("/sign-in", 303);
  });

  app.post("/sign-out", (c) => {
    endSession(db, sessionToken(c));
    deleteCookie(c, COOKIE, FLAGS);
    return c.redirect("/sign-in", 303);
  });

  app.get("/account/delete", owner, (c) => c.html(deletePage()));

  app.post("/account/delete", owner, (c) => {
    deleteAccount(db, c.var.accountId, now());
    deleteCookie(c, COOKIE, FLAGS);
    return c.html(deletedPage());
  });
}
