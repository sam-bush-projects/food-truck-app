import { describe, expect, it, vi } from "vitest";
import { hashToken } from "../src/auth/session.ts";
import { addStop, addTruck } from "../src/db.ts";
import { networkHash } from "../src/network-hash.ts";
import { cookieOf, MINUTE, site } from "./helpers/owner.ts";

const HOUR = 60 * MINUTE;
const ASKED = /Customers say you(?:'|&#39;)re not at Library Lot\. Are you still there\?/;

async function openStop() {
  const app = site();
  const owner = await app.signIn();
  const accountId = app.accountId();
  const truck = { accountId, name: "Taco Cart", food: "Tacos", link: "https://x.test/" };
  const truckId = addTruck(app.db, { ...truck, status: "approved" });
  const { now } = app.client;
  const spot = { truckId, place: "Library Lot", lat: 40.23, lon: -111.66 };
  const id = addStop(app.db, { ...spot, startsAt: now, endsAt: now + HOUR, checkedInAt: now });
  const path = `/stops/${id}/not-here`;
  const report = async (ip: string, cookie = "") => {
    app.client.ip = ip;
    const reply = await app.post(path, {}, cookie);
    expect(reply.status).toBe(200);
    return { reply, cookie: cookieOf(reply) || cookie, text: await reply.text() };
  };
  const twoReports = async () => [await report("198.51.100.1"), await report("198.51.100.2")];
  const rows = () => app.db.prepare("SELECT * FROM not_here_reports").all();
  const schedule = async () => (await app.get("/schedule", owner)).text();
  const tap = async (action: string, stop = id) =>
    (await app.post(`/schedule/${stop}/${action}`, { end: String(now + HOUR) }, owner)).status;
  const read = async (url: string) => (await app.get(url)).text();
  const state = async () => /"state":"([\w-]+)"/.exec(await read("/api/stops"))?.[1];
  return { ...app, spot, id, path, report, twoReports, rows, schedule, tap, read, state };
}

describe("live-map", () => {
  it("AC-26: 2 visitors' reports ask the owner, and the pin still says open", async () => {
    const { id, path, get, post, report, rows, schedule, read, state } = await openStop();
    expect(await read("/")).toContain(`href="${path}"`);
    const asking = await get(path);
    expect([asking.status, asking.headers.get("Set-Cookie")]).toEqual([200, null]);
    expect(asking.headers.get("Cache-Control")).toBe("no-store");
    expect(await asking.text()).toMatch(/Is Taco Cart not at Library Lot\?/);
    expect([(await post(path, {}, "", "https://x.test")).status, rows()]).toEqual([403, []]);
    await report("198.51.100.1");
    expect(await schedule()).not.toMatch(ASKED);
    await report("198.51.100.2");
    const page = await schedule();
    expect(page).toMatch(ASKED);
    expect(page).toMatch(/id="asked"[\s\S]*\/still-here"[\s\S]*Yes, we(?:'|&#39;)re still here/);
    expect(page.match(/\/schedule\/\d+\/[\w-]+(?=")/)?.[0]).toBe(`/schedule/${id}/still-here`);
    expect(await state()).toBe("open");
    expect(await read("/api/map")).toContain('"state":"open"');
    expect(await read("/api/stops")).not.toContain("askedAt");
  });

  it.each(["planned", "back-soon", "ended", "left", "unapproved", "missing"])(
    "AC-26: a %s stop can't be reported: 404, and nothing is stored",
    async (kind) => {
      const { db, client, get, post, path, rows, tap } = await openStop();
      if (kind === "planned") db.exec("UPDATE stops SET checked_in_at = NULL");
      if (kind === "back-soon" || kind === "left") await tap(kind === "left" ? "leave" : kind);
      if (kind === "ended") client.now += HOUR;
      if (kind === "unapproved") db.exec("UPDATE trucks SET status = 'waiting'");
      const url = kind === "missing" ? "/stops/999/not-here" : path;
      for (const reply of [await get(url), await post(url)]) {
        expect(reply.status).toBe(404);
        expect(await reply.text()).toContain('href="/"');
      }
      expect(rows()).toEqual([]);
    },
  );

  it('AC-27: unanswered for 10 minutes it is unconfirmed, until "still here"', async () => {
    const app = await openStop();
    const { client, db, spot, report, twoReports, rows, schedule, tap, read, state } = app;
    await twoReports();
    const asked = client.now;
    client.now = asked + 5 * MINUTE;
    await report("198.51.100.3"); // doesn't start the 10 minutes again
    client.now = asked + 10 * MINUTE - 1;
    expect(await state()).toBe("open");
    client.now = asked + 10 * MINUTE;
    expect(await state()).toBe("unconfirmed");
    const home = await read("/");
    expect(home).toMatch(/Open now[\s\S]*Not confirmed[\s\S]*Library Lot[\s\S]*Coming later/);
    expect(home).toContain(`href="${app.path}"`);
    expect(await read("/api/map")).toContain('"state":"unconfirmed","label":"Not confirmed"');
    const times = { startsAt: asked + 2 * HOUR, endsAt: asked + 3 * HOUR, checkedInAt: null };
    expect(await tap("here", addStop(db, { ...spot, ...times }))).toBe(400);
    expect(await tap("still-here")).toBe(303);
    expect([await state(), rows()]).toEqual(["open", []]);
    await report("198.51.100.1");
    expect(await schedule()).not.toMatch(ASKED);
    await report("198.51.100.2");
    expect(await schedule()).toMatch(ASKED);
  });

  it.each(["back-soon", "leave"])('AC-27: "%s" answers too and clears them', async (action) => {
    const { twoReports, rows, schedule, tap } = await openStop();
    await twoReports();
    await tap("more-time"); // no answer
    expect(await schedule()).toMatch(ASKED);
    expect(await tap(action)).toBe(303);
    expect(rows()).toEqual([]);
    expect(await schedule()).not.toMatch(ASKED);
  });

  it("AC-28: one visitor counts once: 5 times, a cleared cookie or a new address", async () => {
    const { report, rows, schedule } = await openStop();
    const first = await report("198.51.100.1");
    for (let again = 0; again < 4; again++) await report("198.51.100.1", first.cookie);
    const cleared = await report("198.51.100.1");
    await report("198.51.100.9", first.cookie);
    expect(cleared.text).toBe(first.text); // the reply doesn't say whether it counted
    expect(first.text).toContain('href="/"');
    expect(rows()).toHaveLength(1);
    expect(await schedule()).not.toMatch(ASKED);
    await report("198.51.100.2");
    expect(await schedule()).toMatch(ASKED);
  });

  it("AC-29: only hashes are stored, and reports go after 23 hours", async () => {
    const { db, client, report, rows } = await openStop();
    const { reply, cookie } = await report("203.0.113.5");
    const flags = ["HttpOnly", "Secure", "SameSite=Lax", "Max-Age=86400", "Path=/"];
    expect(reply.headers.get("Set-Cookie")?.split("; ")).toEqual(expect.arrayContaining(flags));
    const token = /^__Host-visitor=([\w-]{20,})$/.exec(cookie)?.[1] ?? "no visitor cookie";
    expect((await report("203.0.113.5", cookie)).reply.headers.get("Set-Cookie")).toBeNull();
    const network_hash = networkHash("test-key", "203.0.113.5");
    expect(rows()).toMatchObject([{ visitor_hash: hashToken(token), network_hash }]);
    expect(rows()).not.toMatchObject([{ network_hash: networkHash("other", "203.0.113.5") }]);
    expect(JSON.stringify(rows())).not.toContain("203.0.113.5");
    expect(JSON.stringify(rows())).not.toContain(token);
    const { deleteOldReports } = await import("../src/not-here.ts");
    deleteOldReports(db, client.now + 23 * HOUR - 1);
    expect(rows()).toHaveLength(1);
    deleteOldReports(db, client.now + 23 * HOUR);
    expect(rows()).toEqual([]);
  });
  it("AC-29: old reports go at once and hourly, even after a failed run", async () => {
    const { db, id: stopId, client, rows } = await openStop();
    const { addReport, deleteReportsHourly } = await import("../src/not-here.ts");
    const old = { stopId, visitor: "v", network: "n", now: client.now - 23 * HOUR };
    const now = vi.fn(() => client.now);
    const log = vi.spyOn(console, "error").mockReturnValue();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    addReport(db, old);
    deleteReportsHourly(db, now);
    expect(rows()).toEqual([]);
    addReport(db, old);
    now.mockImplementationOnce(() => JSON.parse("no clock"));
    vi.advanceTimersByTime(HOUR);
    expect([rows().length, log.mock.calls.length]).toEqual([1, 1]);
    vi.advanceTimersByTime(HOUR);
    expect(rows()).toEqual([]);
    vi.useRealTimers(); // drops the fake interval with the fake clock
  });
});
