import { describe, expect, it } from "vitest";
import { addStop, addTruck } from "../src/db.ts";
import { EMAIL, MINUTE, site } from "./helpers/owner.ts";

const at = (local: string) => Date.parse(`${local}:00-06:00`);
const on = (day: number, from: string, to: string) => ({
  start: `2027-05-${day}T${from}` as string,
  end: `2027-05-${day}T${to}` as string,
});
const STOP = { place: "Library Lot", lat: "40.23", lon: "-111.66", ...on(13, "11:00", "14:00") };
const SEEDED = { ...STOP, ...on(15, "11:00", "14:00") };
const item = (html: string, place: string) =>
  new RegExp(`<li\\b(?:(?!</li>)[\\s\\S])*?${place}[\\s\\S]*?</li>`).exec(html)?.[0] ?? "";

/** A signed-in owner with an approved truck. */
async function owner(app = site(), email = EMAIL) {
  const cookie = await app.signIn(email);
  const account = app.db.prepare("SELECT id FROM accounts WHERE email = ?").get(email);
  const accountId = Number(account?.["id"]);
  const link = "https://example.com/";
  const truck = { accountId, name: "Taco Cart", food: "Tacos", link, status: "approved" } as const;
  const truckId = addTruck(app.db, truck);
  const seed = (fields: Partial<typeof STOP> = {}, checkedInAt: number | null = null) => {
    const { place, start, end } = { ...SEEDED, ...fields };
    const times = { startsAt: at(start), endsAt: at(end), checkedInAt };
    return addStop(app.db, { truckId, place, lat: 40.23, lon: -111.66, ...times });
  };
  const save = (fields = {}, path = "/schedule") => app.post(path, { ...STOP, ...fields }, cookie);
  const page = async (path = "/schedule") => (await app.get(path, cookie)).text();
  const rows = () => app.db.prepare("SELECT * FROM stops ORDER BY id").all();
  const shown = async () => (await app.get("/api/stops")).text();
  return { ...app, cookie, seed, save, page, rows, shown };
}

type Row = [string, Record<string, string>, string?];
const BAD: Row[] = [
  ["End", on(13, "11:00", "10:00"), "after the start"],
  ["End", on(12, "09:00", "12:50"), "later than now"], // ends now
  ["End", on(14, "06:00", "22:01"), "16 hours"],
  ["End", { start: "2028-05-13T11:00", end: "2028-05-13T14:00" }, "within a year"],
  ["Start", on(15, "13:59", "15:00")], // overlaps
  ...[{ lat: "40.1499" }, { lat: "40.3601" }].map((point): Row => ["Point", point]),
  ...[{ lon: "-111.8001" }, { lon: "-111.5799" }].map((point): Row => ["Point", point]),
  ["Point", { lat: "", lon: "abc" }],
  ...["", "!!!", "p".repeat(101)].map((place): Row => ["Place", { place }]),
  ["Start End", { start: "tomorrow", end: "2027-13-01T10:00" }],
  ["Place Point Start End", { place: "", lat: "", lon: "", start: "", end: "" }],
];

function element<T extends object>(props: T) {
  const heard: Record<string, () => void> = {};
  const seen = { focused: false };
  return Object.defineProperties(props, {
    addEventListener: { value: (event: string, run: () => void) => (heard[event] = run) },
    fire: { value: (event: string) => heard[event]?.() },
    focus: { value: () => (seen.focused = true) },
    seen: { value: seen },
  }) as T & { fire: (event: string) => void; seen: typeof seen };
}

/** Runs `startPicker()` with a fake map and form. */
async function pick(fails: boolean, typed = { lat: "", lon: "" }) {
  const { startPicker } = await import("../public/map.js");
  const [box, note] = [{ hidden: true }, { hidden: false, textContent: "" }];
  const fields: { hidden?: boolean } & ReturnType<typeof element> = element({});
  const [lat, lon] = [element({ value: typed.lat }), element({ value: typed.lon })];
  const typeButton = element({ hidden: true });
  const handlers: Record<string, (event?: unknown) => void> = {};
  const pins = new Set<{ at?: unknown }>();
  let removed = false;
  class Map {
    constructor() {
      setTimeout(() => handlers[fails ? "error" : "load"]?.({}));
    }
    on = (event: string, handler: () => void) => (handlers[event] = handler);
    remove = () => (removed = true);
  }
  class Marker {
    at?: unknown;
    setLngLat = (to: unknown) => ((this.at = to), this);
    addTo = () => (pins.add(this), this);
    remove = () => pins.delete(this);
  }
  const fetch = async () => Response.json({});
  const parts = { box, note, fields, lat, lon, typeButton, fetch };
  await startPicker({ ...parts, loadLibrary: () => ({ Map, Marker }) });
  const where = () => [...pins].map((pin) => pin.at);
  return { box, note, fields, lat, lon, typeButton, handlers, where, removed: () => removed };
}

describe("live-map", () => {
  it("AC-17: a posted stop shows as planned, by start, with its date if over 6 days ahead", async () => {
    const { save, page, rows, get } = await owner();
    const form = await page();
    expect(form).toMatch(/action="\/schedule"[\s\S]*name="lat"[\s\S]*name="lon"/);
    expect(form).not.toMatch(/<input(?=[^>]*name="l(at|on)")[^>]*required/);
    expect(form).toContain('src="/map.js"');
    const far = { place: "Far Field", ...on(19, "17:00", "20:00") };
    const winter = { place: "Mill Yard", start: "2027-11-10T17:00", end: "2027-11-10T20:00" };
    for (const fields of [winter, { place: "  Library \t  Lot " }, far]) {
      const reply = await save(fields);
      expect([reply.status, reply.headers.get("Location")]).toEqual([303, "/schedule"]);
    }
    const times = { starts_at: at(STOP.start), ends_at: at(STOP.end) };
    expect(rows()[1]).toMatchObject({ place: "Library Lot", lat: 40.23, lon: -111.66, ...times });
    expect(rows()[0]?.["starts_at"]).toBe(Date.parse("2027-11-10T17:00:00-07:00"));
    const list = await page();
    expect(list).toMatch(/Library Lot[\s\S]*Far Field[\s\S]*Mill Yard/);
    for (const text of ["lanned", "Thu 11:00 AM to 2:00 PM"]) {
      expect(item(list, "Library Lot")).toContain(text);
    }
    for (const html of [list, await (await get("/")).text()]) {
      expect(item(html, "Far Field")).toContain("Wed, May 19");
    }
    expect(await (await get("/api/map")).text()).toContain("Wed, May 19");
    expect(await page("/my-truck")).toContain('href="/schedule"');
  });

  it.each<Row>(BAD)(
    "AC-18: a bad %s gives 400 with the reason and saves nothing (%j)",
    async (labels, fields, reason = "") => {
      const { seed, save, rows } = await owner();
      seed();
      const before = rows();
      const reply = await save({ place: "New Spot", ...fields });
      expect(reply.status).toBe(400);
      const body = await reply.text();
      const named = [...body.matchAll(/(Place|Point|Start|End): /g)].map((match) => match[1]);
      expect(named).toEqual(labels.split(" "));
      expect(body).toContain(reason);
      if (!("place" in fields)) expect(body).toContain('value="New Spot"'); // what was typed stays
      if (fields["start"]?.endsWith("13:59")) {
        expect(body).toMatch(/Start: [^<]*Library Lot/);
      }
      expect(rows()).toEqual(before);
    },
  );

  it.each([
    { place: "p".repeat(100), lat: "40.15", lon: "-111.8" },
    { place: "7", lat: "40.36", lon: "-111.58" },
    on(14, "06:00", "22:00"), // exactly 16 hours
    on(12, "09:00", "12:51"), // started already
    on(15, "14:00", "15:00"), // back to back
    { start: "2028-05-11T09:00", end: "2028-05-11T12:00" }, // just under a year ahead
  ])("AC-18: accepts a stop at the limits (%j)", async (fields) => {
    const { seed, save, rows } = await owner();
    seed();
    expect((await save(fields)).status).toBe(303);
    expect(rows()).toHaveLength(2);
  });

  it("AC-17: signed out gives 401, and an owner with no truck is sent to sign one up", async () => {
    const { get, post, signIn } = site();
    const cookie = await signIn();
    for (const [as, status] of Object.entries({ "": 401, [cookie]: 303 })) {
      const replies = [await get("/schedule", as), await post("/schedule", STOP, as)];
      for (const reply of replies) {
        expect(reply.status).toBe(status);
        expect(reply.headers.get("Location")).toBe(as ? "/my-truck" : null);
      }
    }
  });

  it("AC-19: each stop in the schedule can be changed and cancelled", async () => {
    const { seed, page } = await owner();
    const id = seed();
    const card = item(await page(), "Library Lot");
    expect(card).toContain(`href="/schedule/${id}"`);
    expect(card).toContain(`action="/schedule/${id}/cancel"`);
  });

  it.each<Row>(BAD)(
    "AC-18: a change to a bad %s gives 400 with the reason and saves nothing (%j)",
    async (labels, fields, reason = "") => {
      const { seed, save, rows } = await owner();
      seed();
      const other = seed({ place: "Mill", ...on(17, "11:00", "14:00") });
      const before = rows();
      const typed = { place: "New Spot", ...on(17, "11:00", "14:00"), ...fields };
      const reply = await save(typed, `/schedule/${other}`);
      expect(reply.status).toBe(400);
      const body = await reply.text();
      const named = [...body.matchAll(/(Place|Point|Start|End): /g)].map((match) => match[1]);
      expect(named).toEqual(labels.split(" "));
      expect(body).toContain(reason);
      if (!("place" in fields)) expect(body).toContain('value="New Spot"'); // what was typed stays
      if (fields["start"]?.endsWith("13:59")) {
        expect(body).toMatch(/Start: [^<]*Library Lot/);
      }
      expect(rows()).toEqual(before);
    },
  );

  it("AC-18: a stop can be changed to times that overlap only its own old times", async () => {
    const { seed, save, rows } = await owner();
    const id = seed();
    seed({ place: "Mill", ...on(17, "11:00", "14:00") });
    for (const times of [on(15, "11:00", "14:00"), on(15, "13:00", "16:00")]) {
      expect((await save(times, `/schedule/${id}`)).status).toBe(303);
    }
    expect(rows()[0]).toMatchObject({ id, starts_at: at("2027-05-15T13:00") });
    expect(rows()).toHaveLength(2);
  });

  it("AC-18: another truck's stop at the same time blocks nothing and isn't listed", async () => {
    const app = await owner();
    const other = await owner(app, "other@example.com");
    other.seed({ place: "Their Lot" });
    expect((await app.save(SEEDED)).status).toBe(303);
    expect(app.rows()).toHaveLength(2);
    expect(await app.page()).toContain("Library Lot");
    expect(await app.page()).not.toContain("Their Lot");
  });

  it("AC-19: another truck's stop, or an unknown, ended or cancelled one (cancelled twice), gives 404", async () => {
    const app = await owner();
    const other = await owner(app, "other@example.com");
    const id = app.seed();
    const ended = app.seed(on(12, "09:00", "12:00"));
    const gone = app.seed(on(14, "11:00", "14:00"));
    expect((await app.save({}, `/schedule/${gone}/cancel`)).status).toBe(303);
    const before = app.rows();
    app.client.now += MINUTE; // a second cancel that wrote would show
    const tries = { [id]: other, [ended]: app, [gone]: app, 999: app };
    for (const [stop, who] of Object.entries(tries)) {
      const path = `/schedule/${stop}`;
      const replies = [
        await who.get(path, who.cookie),
        await who.save({ place: "Taken", ...on(18, "11:00", "14:00") }, path),
      ];
      replies.push(await who.save({}, `${path}/cancel`));
      expect(replies.map((reply) => reply.status)).toEqual([404, 404, 404]);
    }
    expect(app.rows()).toEqual(before);
    expect(await other.page()).not.toContain("Library Lot");
    expect(await app.page()).not.toContain(`/schedule/${ended}`);
    expect(await app.page()).not.toContain(`/schedule/${gone}`);
  });

  it("AC-19: your own stop can be changed and cancelled; an open one only cancelled", async () => {
    const { seed, save, page, rows, shown, client } = await owner();
    const id = seed();
    const form = await page(`/schedule/${id}`);
    for (const value of [SEEDED.place, SEEDED.lat, SEEDED.lon, SEEDED.start, SEEDED.end]) {
      expect(form).toContain(`value="${value}"`);
    }
    expect((await save(on(15, "11:00", "15:00"), `/schedule/${id}`)).status).toBe(303);
    expect(rows()).toMatchObject([{ id, ends_at: at("2027-05-15T15:00") }]);
    const reply = await save({}, `/schedule/${id}/cancel`);
    expect([reply.status, reply.headers.get("Location")]).toEqual([303, "/schedule"]);
    expect(await page()).not.toContain("Library Lot");
    expect(await shown()).not.toContain("Library Lot");
    // A cancelled stop overlaps nothing. Then the new one is checked in.
    expect((await save(SEEDED)).status).toBe(303);
    const open = seed(on(12, "12:00", "13:30"), client.now);
    const card = item(await page(), "Library Lot"); // the open one starts first
    expect(card).toContain(`action="/schedule/${open}/cancel"`);
    expect(card).not.toContain(`href="/schedule/${open}"`);
    expect((await save({ place: "Moved" }, `/schedule/${open}`)).status).toBe(400);
    expect(await shown()).not.toContain("Moved");
    expect((await save({}, `/schedule/${open}/cancel`)).status).toBe(303);
    expect(await shown()).not.toContain('"state":"open"');
  });

  it("AC-19: signed out gives 401, and an owner with no truck is sent to sign one up", async () => {
    const { get, post, signIn } = site();
    const cookie = await signIn();
    for (const [as, status] of Object.entries({ "": 401, [cookie]: 303 })) {
      const replies = [await get("/schedule/1", as)];
      for (const path of ["/schedule/1", "/schedule/1/cancel"]) {
        replies.push(await post(path, STOP, as));
      }
      for (const reply of replies) {
        expect(reply.status).toBe(status);
        expect(reply.headers.get("Location")).toBe(as ? "/my-truck" : null);
      }
    }
  });

  it("AC-17: on the map, a tap sets one pin and fills the point", async () => {
    const empty = await pick(false);
    expect([empty.box.hidden, empty.note.hidden, empty.where()]).toEqual([false, true, []]);
    expect(empty.fields).toEqual({ hidden: true });
    for (const lat of [40.3, 40.234567891]) {
      empty.handlers["click"]?.({ lngLat: { lng: -111.663456789, lat } });
    }
    expect([empty.lat.value, empty.lon.value]).toEqual(["40.23457", "-111.66346"]);
    expect(empty.where()).toEqual([[-111.66346, 40.23457]]);
    expect((await pick(false, STOP)).where()).toEqual([[-111.66, 40.23]]);
  });

  it("AC-17: a button shows the point fields, and a typed point moves the pin", async () => {
    const { fields, lat, lon, typeButton, where } = await pick(false);
    expect([typeButton.hidden, fields.hidden]).toEqual([false, true]);
    typeButton.fire("click");
    expect([typeButton.hidden, fields.hidden, lat.seen.focused]).toEqual([true, false, true]);
    [lat.value, lon.value] = ["40.3", "-111.7"];
    for (const typedIn of [lat, lon, fields]) typedIn.fire("change"); // wherever it listens
    expect(where()).toEqual([[-111.7, 40.3]]);
    expect((await pick(true)).typeButton.hidden).toBe(true);
  });

  it("AC-17: if the picker's map fails, the point fields stay and a line says so", async () => {
    const { box, note, fields, where, removed } = await pick(true, STOP);
    expect([box.hidden, note.hidden, removed(), where()]).toEqual([true, false, true, []]);
    expect(note.textContent).toMatch(/unavailable/i);
    expect(fields).not.toEqual({ hidden: true });
  });
});
