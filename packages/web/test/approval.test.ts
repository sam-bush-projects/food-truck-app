import { describe, expect, it } from "vitest";
import { addStop } from "../src/db.ts";
import { ADMIN, MINUTE, site } from "./helpers/owner.ts";

/** An owner's truck, signed up through the site, with a planned stop; and the approver's cookie. */
async function waiting(adminEmail?: string | null) {
  const app = site(undefined, adminEmail);
  const signUp = async (email: string, name: string) => {
    const cookie = await app.signIn(email);
    const fields = { name, food: "Street tacos", link: "https://example.com/menu" };
    expect((await app.post("/my-truck", fields, cookie)).status).toBe(303);
    return cookie;
  };
  const owner = await signUp("owner@example.com", "Taco Cart");
  const id = Number(app.db.prepare("SELECT id FROM trucks").get()?.["id"]);
  const startsAt = app.client.now + 60 * MINUTE;
  const times = { startsAt, endsAt: startsAt + 60 * MINUTE, checkedInAt: null };
  addStop(app.db, { truckId: id, place: "A lot", lat: 40.23, lon: -111.66, ...times });
  const admin = await app.signIn(ADMIN);
  const decide = (verb: string, cookie = admin, truck = id) =>
    app.post(`/approvals/${truck}/${verb}`, {}, cookie);
  const list = async () => (await app.get("/approvals", admin)).text();
  const publicStops = async () =>
    ((await (await app.get("/api/stops")).json()) as { stops: unknown[] }).stops;
  const status = () => app.db.prepare("SELECT status FROM trucks WHERE id = ?").get(id);
  return { ...app, id, owner, admin, signUp, decide, list, publicStops, status };
}

describe("live-map", () => {
  it.each([
    ["approve", "Approved", 1],
    ["refuse", "Not approved", 0],
  ])("AC-15: after %s the owner sees %j and it is final", async (verb, shown, visible) => {
    const app = await waiting(` ${ADMIN.toUpperCase()} `);
    const { id, get, owner, admin, decide, list, publicStops } = app;
    expect(await publicStops()).toEqual([]);
    await app.signUp("second@example.com", "Waffle Stand");
    const before = await list();
    expect(before).toMatch(/Taco Cart[\s\S]*Waffle Stand/); // oldest first
    for (const text of ["Taco Cart", "Street tacos", "https://example.com/menu"]) {
      expect(before).toContain(text);
    }
    for (const action of ["approve", "refuse"]) {
      expect(before).toContain(`action="/approvals/${id}/${action}"`);
    }
    const reply = await decide(verb);
    expect([reply.status, reply.headers.get("Location")]).toEqual([303, "/approvals"]);
    for (const again of ["approve", "refuse"]) expect((await decide(again)).status).toBe(404);
    expect((await decide(verb, admin, 999)).status).toBe(404);
    expect(await publicStops()).toHaveLength(visible);
    expect(await list()).not.toContain("Taco Cart");
    expect(await (await get("/my-truck", owner)).text()).toContain(shown);
  });

  it("AC-16: another owner, the truck's own or a visitor can't see the list or decide", async () => {
    const { get, signIn, owner, admin, decide, publicStops, status } = await waiting();
    const other = await signIn("other@example.com");
    for (const cookie of [other, owner, ""]) {
      const code = cookie ? 403 : 401;
      const replies = [await get("/approvals", cookie)];
      for (const verb of ["approve", "refuse"]) replies.push(await decide(verb, cookie));
      expect(replies.map((reply) => reply.status)).toEqual([code, code, code]);
      expect(await replies[0]?.text()).not.toContain("Taco Cart");
    }
    expect(status()).toEqual({ status: "waiting" });
    expect(await publicStops()).toEqual([]);
    expect(await (await get("/sign-in", other)).text()).not.toContain('href="/approvals"');
    expect(await (await get("/sign-in", admin)).text()).toContain('href="/approvals"');
  });

  it("AC-16: with no ADMIN_EMAIL nobody is the approver", async () => {
    const { get, admin, decide, status } = await waiting(null);
    expect((await get("/approvals", admin)).status).toBe(403);
    expect((await decide("approve")).status).toBe(403);
    expect(status()).toEqual({ status: "waiting" });
  });
});
