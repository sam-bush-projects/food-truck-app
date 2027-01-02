import { describe, expect, it, vi } from "vitest";
import { deleteAccount } from "../src/auth/account.ts";
import { addAccount, addStop, addTruck } from "../src/db.ts";
import { saveRepeat } from "../src/repeat.ts";
import { ADMIN, EMAIL, MINUTE, ORIGIN, site } from "./helpers/owner.ts";

const OTHER = "other@example.com";
const TABLES = ["accounts", "trucks", "stops", "repeats", "not_here_reports", "sessions"];

/** Two owners with everything an account can have. `others` is the second one's rows. */
async function twoOwners() {
  const app = site();
  const { db, client, signIn, link } = app;
  const rows = (table: string) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  const dump = () => Object.fromEntries(TABLES.map((table) => [table, rows(table)]));
  const owner = async (email: string, name: string) => {
    const cookie = await signIn(email);
    const accountId = Number(
      db.prepare("SELECT id FROM accounts WHERE email = ?").get(email)?.["id"],
    );
    const truck = { accountId, name, food: "Food", link: "", status: "approved" as const };
    const truckId = addTruck(db, truck);
    const place = { truckId, place: "Lot", lat: 40.23, lon: -111.66 };
    const times = { startsAt: client.now, endsAt: client.now + 60 * MINUTE };
    const stopId = addStop(db, { ...place, ...times, checkedInAt: client.now });
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO repeats (truck_id, place, lat, lon, starts, ends)
         VALUES (?, 'Lot', 40.23, -111.66, '2027-05-19T12:00', '2027-05-19T13:00')`,
      )
      .run(truckId);
    const next = { startsAt: times.startsAt + 10_080 * MINUTE, checkedInAt: null };
    const repeat = { id: Number(lastInsertRowid), date: "2027-05-19" };
    addStop(db, { ...place, ...next, endsAt: next.startsAt + 60 * MINUTE }, repeat);
    db.prepare("INSERT INTO not_here_reports VALUES (?, ?, ?, ?)").run(
      stopId,
      name,
      name,
      client.now,
    );
    return cookie;
  };
  await owner(OTHER, "Waffle Wagon");
  await link(OTHER);
  const others = dump();
  const cookie = await owner(EMAIL, "Taco Cart");
  const second = await signIn();
  const unused = await link();
  const links = () => rows("sign_in_links");
  return { ...app, dump, links, others, cookie, second, unused };
}

describe("deploy", () => {
  it("AC-20: /account/delete says what goes and changes nothing; /sign-in links to it", async () => {
    const { get, dump, links, cookie } = await twoOwners();
    const before = [dump(), links()];
    const reply = await get("/account/delete", cookie);
    expect(reply.status).toBe(200);
    const text = (await reply.text()).replaceAll("Food Truck Map", "");
    for (const words of [/account/i, /truck/i, /stops/i, /week|repeat/i])
      expect(text).toMatch(words);
    const tag = /<form\b[^>]*action="\/account\/delete"[^>]*>/.exec(text)?.[0];
    expect(tag).toContain('method="post"');
    expect([dump(), links()]).toEqual(before);
    expect(await (await get("/sign-in", cookie)).text()).toContain('href="/account/delete"');
  });

  it("AC-20: confirming deletes every row of that owner, and nothing of another's", async () => {
    const owners = await twoOwners();
    const { get, post, confirm, signedIn, dump, links, others, cookie, second } = owners;
    const otherLinks = links().filter((row) => row["email"] === OTHER);
    const count = links().length;
    expect(await (await get("/")).text()).toContain("Taco Cart");
    const reply = await post("/account/delete", {}, cookie);
    expect([200, 302, 303]).toContain(reply.status);
    expect(reply.headers.get("Set-Cookie")).toMatch(/session=;.*Max-Age=0/i);
    expect(dump()).toEqual(others);
    // Kept, because the sign-in limits count them.
    expect(links()).toHaveLength(count);
    expect(links().filter((row) => row["email"] === OTHER)).toEqual(otherLinks);
    expect(await signedIn(cookie)).toBe(false);
    expect(await signedIn(second)).toBe(false);
    expect((await confirm(owners.unused)).status).toBe(400);
    expect(dump()).toEqual(others);
    const page = await (await get("/")).text();
    expect(page).not.toContain("Taco Cart");
    expect(page).toContain("Waffle Wagon");
  });

  it("AC-20: signed out, or from another origin, nothing is deleted", async () => {
    const { get, post, dump, links, cookie } = await twoOwners();
    const before = [dump(), links()];
    expect((await get("/account/delete")).status).toBe(401);
    expect((await post("/account/delete", {}, "", ORIGIN)).status).toBe(401);
    for (const origin of ["https://evil.example", null])
      expect((await post("/account/delete", {}, cookie, origin)).status).toBe(403);
    expect([dump(), links()]).toEqual(before);
  });

  it("AC-20: an approval sent for a deleted truck gives 404, and a newer truck still waits", async () => {
    const { db, get, post, signIn } = site();
    const [admin, first, second] = [await signIn(ADMIN), await signIn(), await signIn(OTHER)];
    const signUp = async (name: string, cookie: string) => {
      const fields = { name, food: "Food", link: "https://example.com/menu" };
      expect((await post("/my-truck", fields, cookie)).status).toBe(303);
    };
    await signUp("Taco Cart", first);
    const list = await (await get("/approvals", admin)).text();
    const approve = /action="(\/approvals\/\d+\/approve)"/.exec(list)?.[1] ?? "no approve button";
    await post("/account/delete", {}, first);
    await signUp("Waffle Wagon", second);
    const reply = await post(approve, {}, admin);
    const trucks = db.prepare("SELECT name, status FROM trucks").all();
    expect(trucks).toEqual([{ name: "Waffle Wagon", status: "waiting" }]);
    expect(reply.status).toBe(404);
  });

  it("AC-20: ids keep growing, and a deleted highest one is never used again", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now()); // all in one millisecond
    try {
      const { db, client } = site();
      const add = (email: string) => {
        const accounts = addAccount(db, email);
        const truck = { accountId: accounts, name: "Cart", food: "Food", link: "" };
        const trucks = addTruck(db, { ...truck, status: "waiting" });
        const times = { startsAt: client.now, endsAt: client.now + MINUTE, checkedInAt: null };
        const stops = addStop(db, {
          truckId: trucks,
          place: "Lot",
          lat: 40.23,
          lon: -111.66,
          ...times,
        });
        const weekly = { start: "2027-05-19T12:00", end: "2027-05-19T13:00" };
        const typed = { place: "Lot", lat: "40.23", lon: "-111.66", ...weekly };
        expect(saveRepeat(db, trucks, typed, client.now)).toEqual([]);
        const repeat = db.prepare("SELECT id FROM repeats WHERE truck_id = ?").get(trucks);
        return { accounts, trucks, stops, repeats: Number(repeat?.["id"]) };
      };
      const [first, highest] = [add("a@example.com"), add("b@example.com")];
      deleteAccount(db, highest.accounts, client.now);
      const next = add("c@example.com");
      for (const table of ["accounts", "trucks", "stops", "repeats"] as const) {
        expect.soft(highest[table], table).toBeGreaterThan(first[table]);
        expect.soft(next[table], table).toBeGreaterThan(highest[table]);
      }
    } finally {
      clock.mockRestore();
    }
  });

  it('AC-20: /privacy names "Delete my account"', async () => {
    const reply = await site().get("/privacy");
    expect(await reply.text()).toContain("Delete my account");
  });
});
