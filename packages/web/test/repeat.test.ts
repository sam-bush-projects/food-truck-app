import { describe, expect, it } from "vitest";
import { addTruck } from "../src/db.ts";
import { EMAIL, site } from "./helpers/owner.ts";

const at = (d: string, time = "17:00", zone = "-06:00") => Date.parse(`${d}T${time}:00${zone}`);
const on = (d: string, from = "17:00", to = "20:00") => ({
  start: `${d}T${from}`,
  end: `${d}T${to}`,
});
const STOP = { place: "Library Lot", lat: "40.23", lon: "-111.66", ...on("2027-05-12") };
const MAY = ["2027-05-12", "2027-05-19", "2027-05-26", "2027-06-02"].map((date) => at(date));
const WEEK = 7 * 86_400_000;
const LIVE = "SELECT * FROM stops WHERE truck_id = ? AND cancelled_at IS NULL ORDER BY starts_at";

async function owner(app = site(), email = EMAIL, name = "Taco Cart") {
  const cookie = await app.signIn(email);
  const account = app.db.prepare("SELECT id FROM accounts WHERE email = ?").get(email);
  const truck = { name, food: "Tacos", link: "", accountId: Number(account?.["id"]) };
  const truckId = addTruck(app.db, { ...truck, status: "approved" });
  const save = (fields = {}, path = "/schedule") => app.post(path, { ...STOP, ...fields }, cookie);
  const weekly = (fields = {}) => save({ repeat: "weekly", ...fields });
  const page = async (path = "/schedule") =>
    (await (await app.get(path, cookie)).text()).replace(/\s+/g, " ");
  const ids = async () =>
    [...(await page()).matchAll(/action="\/schedule\/(\d+)\/cancel"/g)].map((found) => found[1]);
  const held = (column: "starts_at" | "ends_at" = "starts_at") =>
    Array.from(app.db.prepare(LIVE).all(truckId), (row) => row[column]);
  const shown = async () => (await app.get("/api/stops")).text();
  return { ...app, save, weekly, page, ids, held, shown };
}

async function two() {
  const first = await owner();
  const both = [first, await owner(first, "b@example.com", "Bao Bus")] as const;
  for (const truck of both) await truck.weekly();
  return both;
}
const count = (text: string, part: string) => text.split(part).length - 1;
const box = (html: string) => /<input(?=[^>]*name="repeat")[^>]*>/.exec(html)?.[0] ?? "";

describe("live-map", () => {
  it.each([
    ["autumn", ["2027-10-27", "2027-11-03", "2027-11-10", "2027-11-17", "2027-11-24"], 2, -6],
    ["spring", ["2027-03-03", "2027-03-10", "2027-03-17", "2027-03-24", "2027-03-31"], 2, -7],
  ])("AC-20: a weekly stop lists the next 4 dates at 17:00 in %s", async (...row) => {
    const [[, dates, before, hours], app] = [row, site()];
    app.client.now = at(dates[0]!, "09:00", `-0${-hours}:00`) - 2 * 86_400_000;
    const { weekly, page, held, client } = await owner(app);
    expect((await weekly(on(dates[0]!))).status).toBe(303);
    const zone = (index: number) => `-0${index < before ? -hours : 13 + hours}:00`;
    const all = (time: string) => dates.map((date, index) => at(date, time, zone(index)));
    expect(count(await page(), "<h3>Library Lot</h3>")).toBe(4);
    expect(held()).toEqual(all("17:00").slice(0, 4));
    expect(held("ends_at")).toEqual(all("20:00").slice(0, 4));
    client.now += WEEK;
    await page();
    expect(count(await page(), "<h3>Library Lot</h3>")).toBe(4);
    expect(held()).toEqual(all("17:00")); // the next date, and none twice
  });

  it("AC-20: the box stays ticked; an overlap on the first 4 dates or a bad field saves nothing", async () => {
    const { save, weekly, page, held } = await owner();
    expect(box(await page())).toMatch(/^(?!.*checked)(?=.*type="checkbox").*value="weekly"/);
    await save({ place: "Mill", ...on("2027-05-26", "19:00", "21:00") }); // without the box
    const reply = await weekly();
    expect(reply.status).toBe(400);
    const body = await reply.text();
    expect(body).toMatch(/Start: on Wed, May 26 this overlaps your stop at Mill\./);
    expect(box(body)).toContain("checked");
    const replies = [await weekly({ place: "" }), await save({ place: "" })];
    const [asWeekly, asSingle] = await Promise.all(replies.map((each) => each.text()));
    expect(asWeekly?.match(/Place: [^<]*/)?.[0]).toBe(asSingle?.match(/Place: [^<]*/)?.[0]);
    await page();
    expect(held()).toEqual([at("2027-05-26", "19:00")]); // one stop, and no weekly ones
  });

  it("AC-20: a later date that overlaps is skipped, said, and added once it is free", async () => {
    const { save, weekly, page, ids, held, client } = await owner();
    await weekly();
    await save({ place: "Mill", ...on("2027-06-09", "16:00", "18:00") });
    client.now += WEEK; // June 9 is now among the next 4
    const skipped =
      /Wed, Jun 9: your weekly stop at Library Lot wasn(’|'|&#39;)t added, because it overlaps your stop at Mill\./;
    expect(await page()).toMatch(skipped);
    expect(held()).toEqual([...MAY, at("2027-06-09", "16:00")]);
    await save({}, `/schedule/${(await ids()).at(-1)}/cancel`);
    expect(await page()).not.toMatch(skipped);
    expect(held()).toEqual([...MAY, at("2027-06-09")]);
  });

  it.each(["16:30", "17:30"])("AC-20: left at %s, no skipped date returns", async (left) => {
    const { save, weekly, page, ids, held, shown, client } = await owner();
    await weekly();
    await save({ place: "Mill", ...on("2027-06-09", "16:00", "18:00") });
    const mill = `/schedule/${(await ids()).at(-1)}`;
    client.now = at("2027-06-09", "15:55");
    await save({}, `${mill}/here`);
    client.now = at("2027-06-09", left);
    await save({}, `${mill}/leave`);
    await page();
    expect((await save({}, `${mill}/put-back`)).status).toBe(303);
    expect(await shown()).toMatch(/"place":"Mill"[^}]*"state":"open"/);
    await page();
    expect(held()).not.toContain(at("2027-06-09"));
  });

  it("AC-20: topUp() without a truck adds dates for every truck, for customers too", async () => {
    const [first] = await two();
    first.client.now += WEEK;
    const { topUp } = await import("../src/repeat.ts");
    topUp(first.db, first.client.now);
    const shown = await first.shown();
    expect([count(shown, "Taco Cart"), count(shown, "Bao Bus")]).toEqual([4, 4]);
  });

  it("AC-21: a cancelled date is gone for good, and a moved one stays moved", async () => {
    const { save, weekly, page, ids, held, client } = await owner();
    await weekly();
    const [, second, third] = await ids();
    await save({}, `/schedule/${second}/cancel`);
    await page();
    expect(held()).toEqual([MAY[0], MAY[2], MAY[3]]); // no fifth date takes its place
    expect(await page(`/schedule/${third}`)).toContain("This changes only this date.");
    expect(box(await page(`/schedule/${third}`))).toBe("");
    expect((await save(on("2027-05-27"), `/schedule/${third}`)).status).toBe(303);
    client.now += WEEK;
    await page();
    expect(held()).toEqual([MAY[0], at("2027-05-27"), MAY[3], at("2027-06-09")]);
  });

  it("AC-21: stopping the repeat is the owner's alone, and removes only that repeat's later dates", async () => {
    const [first, second] = await two();
    const id = (await first.ids())[1];
    const before = await first.page();
    expect(count(before, "Repeats every week")).toBe(4);
    expect(before).toContain(`action="/schedule/${id}/stop-repeat"`);
    expect(before).toContain("This date stays. Every later date goes.");
    expect((await first.post(`/schedule/${id}/stop-repeat`)).status).toBe(401);
    for (const path of [`/schedule/${id}/stop-repeat`, "/schedule/999/stop-repeat"]) {
      const refused = await second.save({}, path);
      expect(refused.status).toBe(404);
      expect(await refused.text()).toContain("You have no such stop.");
    }
    expect(first.held()).toEqual(MAY);
    const reply = await first.save({}, `/schedule/${id}/stop-repeat`);
    expect([reply.status, reply.headers.get("Location")]).toEqual([303, "/schedule"]);
    expect(await first.page()).not.toContain("Stop repeating");
    expect(first.held()).toEqual(MAY.slice(0, 2));
    expect(count(await first.shown(), "Taco Cart")).toBe(2);
    first.client.now += 3 * WEEK;
    await first.page();
    await second.page();
    expect(first.held()).toEqual(MAY.slice(0, 2));
    const shown = await first.shown();
    expect([count(shown, "Taco Cart"), count(shown, "Bao Bus")]).toEqual([0, 4]);
  });
});
