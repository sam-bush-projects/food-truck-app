import { describe, expect, it } from "vitest";
import { addStop, addTruck } from "../src/db.ts";
import { site } from "./helpers/owner.ts";

const at = (time: string, day = 12) => Date.parse(`2027-05-${day}T${time}:00-06:00`);

async function owner(app = site(), email = "owner@example.com") {
  const cookie = await app.signIn(email);
  const accountId = app.accountId(email);
  const truck = { accountId, name: "Taco Cart", food: "Tacos", link: "https://x.test/" };
  const truckId = addTruck(app.db, { ...truck, status: "approved" });
  const spot = { truckId, place: "Library Lot", lat: 40.23, lon: -111.66 };
  const seed = (startsAt = at("13:00"), endsAt = at("15:00"), checkedInAt: number | null = null) =>
    addStop(app.db, { ...spot, startsAt, endsAt, checkedInAt });
  const open = (from = at("12:00"), to = at("14:00")) => seed(from, to, app.client.now);
  const row = (id: number) => app.db.prepare("SELECT * FROM stops WHERE id = ?").get(id);
  const tap = async (id: number, action: string, end = row(id)?.["ends_at"]) =>
    (await app.post(`/schedule/${id}/${action}`, { end: String(end) }, cookie)).status;
  const page = async () => (await app.get("/schedule", cookie)).text();
  const buttons = async () =>
    Array.from((await page()).matchAll(/\/schedule\/\d+\/([\w-]+)"/g), (m) => m[1]).join(" ");
  const shown = async () =>
    ((await (await app.get("/api/stops")).json()) as { stops: { state: string }[] }).stops;
  return { ...app, cookie, seed, open, row, tap, page, buttons, shown };
}

describe("live-map", () => {
  it.each([
    ["today, early", 303, at("13:00"), at("15:00"), "here cancel"],
    ["on another day", 400, at("11:00", 13), at("14:00", 13), "cancel"],
    ["that started yesterday", 303, at("22:00", 11), at("14:00"), "here cancel"],
  ])('AC-22: "We\'re here" on a stop %s gives %i', async (_, status, from, to, offered) => {
    const { seed, tap, buttons, shown, page } = await owner();
    const id = seed(from, to);
    expect(await buttons()).toBe(offered);
    expect(await tap(id, "here")).toBe(status);
    expect((await shown())[0]?.state).toBe(status === 303 ? "open" : "planned");
    if (status === 400) return;
    expect(await buttons()).toBe("more-time back-soon leave cancel");
    expect(await page()).toMatch(/<details\b(?:(?!<\/details>)[\s\S])*\/cancel"/);
  });

  it.each(["open", "back-soon"])("AC-22: with another stop %s the reply is 400", async (state) => {
    const { seed, open, tap, row } = await owner();
    const other = open(at("11:00"), at("13:00"));
    if (state === "back-soon") await tap(other, "back-soon");
    const id = seed();
    expect(await tap(id, "here")).toBe(400);
    expect(row(id)?.["checked_in_at"]).toBeNull();
    await tap(other, "leave");
    expect(await tap(id, "here")).toBe(303);
    expect(await tap(other, "put-back")).toBe(400); // another one is open now
  });

  it("AC-23: 30 minutes are added once per end shown, up to the next stop or 16 hours", async () => {
    const { seed, open, tap, row } = await owner();
    const id = open();
    seed(at("14:30"), at("15:00")); // back to back after the first 30 minutes
    expect(await tap(id, "more-time")).toBe(303);
    expect(await tap(id, "more-time", at("14:00"))).toBe(303); // a double tap
    expect(await tap(id, "more-time")).toBe(400); // over the next stop
    expect(row(id)?.["ends_at"]).toBe(at("14:30"));
    const long = open(at("06:00", 13), at("21:30", 13));
    expect([await tap(long, "more-time"), await tap(long, "more-time")]).toEqual([303, 400]);
    expect(row(long)?.["ends_at"]).toBe(at("22:00", 13));
  });

  it("AC-23: a left stop is gone, blocks no new one, and can be put back", async () => {
    const { open, tap, shown, buttons, page, post, cookie, client } = await owner();
    const id = open();
    expect(await tap(id, "leave")).toBe(303);
    expect(await shown()).toEqual([]);
    expect(await page()).toMatch(/You(?:'|&#39;)ve left/);
    expect(await buttons()).toBe("put-back");
    expect(await tap(id, "cancel")).toBe(303); // from an old page: it can still be put back
    expect(await tap(id, "put-back")).toBe(303);
    expect(await shown()).toMatchObject([{ id, state: "open" }]);
    await tap(id, "leave");
    const spot = { place: "Mill", lat: "40.23", lon: "-111.66" };
    const times = { start: "2027-05-12T13:00", end: "2027-05-12T16:00" };
    expect((await post("/schedule", { ...spot, ...times }, cookie)).status).toBe(303);
    expect(await tap(id, "put-back")).toBe(400); // the new one overlaps
    client.now = at("14:00");
    expect(await tap(id, "put-back")).toBe(404);
  });

  it('AC-24: back soon lasts, past its time, until "We\'re back" or the end', async () => {
    const { open, tap, shown, buttons, page, get, client } = await owner();
    const id = open();
    expect(await tap(id, "back-soon")).toBe(303);
    expect(await buttons()).toBe("more-time back leave cancel");
    expect(await page()).toContain("Back soon, about 1:10 PM");
    const home = await (await get("/")).text();
    expect(home).toMatch(/Open now[\s\S]*Back soon, about 1:10 PM[\s\S]*Coming later/);
    expect(await (await get("/api/map")).text()).toContain("Back about 1:10 PM");
    client.now = at("13:50");
    expect(await shown()).toMatchObject([{ id, state: "back-soon", backSoonUntil: at("13:10") }]);
    expect([await tap(id, "more-time"), await tap(id, "back")]).toEqual([303, 303]);
    expect((await shown())[0]).toMatchObject({ state: "open" });
    expect((await shown())[0]).not.toHaveProperty("backSoonUntil");
    await tap(id, "back-soon");
    client.now = at("14:30");
    expect(await shown()).toEqual([]);
  });

  it("AC-23: a tap that no longer fits changes nothing", async () => {
    const { seed, tap, row } = await owner();
    const id = seed();
    const before = row(id);
    for (const action of ["more-time", "back-soon", "back", "leave", "put-back"]) {
      expect(await tap(id, action)).toBe(303);
    }
    expect(row(id)).toEqual(before);
  });

  it("AC-22: another truck's stop is 404, signed out 401, and no truck is sent on", async () => {
    const app = await owner();
    const other = await owner(app, "other@example.com");
    const id = app.seed();
    const newcomer = await app.signIn("new@example.com");
    for (const action of ["here", "more-time", "back-soon", "back", "leave", "put-back"]) {
      const path = `/schedule/${id}/${action}`;
      const reply = await app.post(path, {}, other.cookie);
      expect(await reply.text()).toContain('href="/schedule"');
      const sent = await app.post(path, {}, newcomer);
      const statuses = [reply.status, (await app.post(path)).status, sent.status];
      expect([...statuses, sent.headers.get("Location")]).toEqual([404, 401, 303, "/my-truck"]);
    }
    expect(app.row(id)?.["checked_in_at"]).toBeNull();
  });
});
