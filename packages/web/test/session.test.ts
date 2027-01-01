import { describe, expect, it } from "vitest";
import { cookieOf, EMAIL, MINUTE, ORIGIN, site } from "./helpers/owner.ts";

const DAY = 24 * 60 * MINUTE;

/** Every value in every table, as text. */
function stored(db: ReturnType<typeof site>["db"]): string {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const rows = tables.flatMap((table) => db.prepare(`SELECT * FROM "${table["name"]}"`).all());
  const text = (value: unknown) => {
    if (!(value instanceof Uint8Array)) return String(value);
    return `${Buffer.from(value).toString("latin1")} ${Buffer.from(value).toString("base64url")}`;
  };
  return rows.flatMap((row) => Object.values(row).map(text)).join("\n");
}

describe("live-map", () => {
  it("AC-12: the session cookie is HttpOnly, Secure, SameSite=Lax and lasts 30 days, until sign-out", async () => {
    const { client, post, link, confirm, signIn, signedIn } = site();
    const reply = await confirm(await link());
    const [pair = "", ...flags] = (reply.headers.get("Set-Cookie") ?? "").split("; ");
    expect(pair).toMatch(/^__Host-session=.+/);
    expect(flags.sort()).toEqual(
      ["HttpOnly", "Max-Age=2592000", "Path=/", "SameSite=Lax", "Secure"].sort(),
    );
    const start = client.now;
    client.now = start + 30 * DAY - MINUTE;
    expect(await signedIn(pair)).toBe(true);
    client.now = start + 30 * DAY + 1; // the server ends it too, even after a recent visit
    expect(await signedIn(pair)).toBe(false);
    const kept = await signIn(); // signing out ends it, also for a kept copy of the cookie
    expect((await post("/sign-out", {}, kept)).status).toBe(303);
    expect(await signedIn(kept)).toBe(false);
  });

  it("AC-12: only hashes of tokens and of the network address are stored", async () => {
    const { db, client, link, confirm } = site();
    const token = await link();
    const before = stored(db);
    const session = cookieOf(await confirm(token)).split("=")[1] ?? "";
    expect(session).not.toBe("");
    const all = `${before}\n${stored(db)}`;
    expect(all).toContain(EMAIL);
    for (const secret of [token, session, client.ip]) expect(all).not.toContain(secret);
  });

  it.each([
    ...["https://evil.example", "null", null],
    ...["http://trucks.example", `${ORIGIN}.evil.example`, "http://localhost"],
  ])("AC-13: a post with Origin %j gives 403 and changes nothing", async (origin) => {
    const { mails, get, post, link, confirm, signIn, signedIn } = site();
    const cookie = await signIn();
    const token = await link();
    expect((await get("/sign-in")).headers.get("Referrer-Policy")).toBe("same-origin");
    const replies = [
      await post("/sign-in", { email: EMAIL }, "", origin),
      await post("/sign-in/confirm", { token }, "", origin),
      await post("/sign-out", {}, cookie, origin),
    ];
    for (const reply of replies) expect([reply.status, cookieOf(reply)]).toEqual([403, ""]);
    expect(mails).toHaveLength(2);
    expect(await signedIn(cookie)).toBe(true);
    expect((await confirm(token)).status).toBe(303); // from the site itself it succeeds
  });
});
