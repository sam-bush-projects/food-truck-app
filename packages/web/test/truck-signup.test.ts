import { describe, expect, it } from "vitest";
import { site } from "./helpers/owner.ts";

const TRUCK = { name: "Taco Cart", food: "Street tacos", link: "https://instagram.com/tacocart" };
const LONG = "https://example.com/".padEnd(300, "a");

async function owner() {
  const app = site();
  const cookie = await app.signIn();
  const signUp = (fields = {}) => app.post("/my-truck", { ...TRUCK, ...fields }, cookie);
  const page = async (path = "/my-truck") => (await app.get(path, cookie)).text();
  const saved = () => app.db.prepare("SELECT name, food, link, status FROM trucks").all();
  return { ...app, cookie, signUp, page, saved };
}

describe("live-map", () => {
  it("AC-14: a truck with a name, food and https link waits for approval", async () => {
    const { get, cookie, signUp, page, saved } = await owner();
    const form = await get("/my-truck", cookie);
    expect([form.status, form.headers.get("Cache-Control")]).toEqual([200, "no-store"]);
    expect(await form.text()).toMatch(/<form[^>]*action="\/my-truck"/);
    const reply = await signUp({
      name: "  Taco \t  Cart ",
      link: "HTTPS://Instagram.com/tacocart",
    });
    expect([reply.status, reply.headers.get("Location")]).toEqual([303, "/my-truck"]);
    expect(saved()).toEqual([{ ...TRUCK, status: "waiting" }]);
    expect(await page()).toContain("Taco Cart");
    expect(await page()).toContain("Waiting for approval");
    expect(await page("/sign-in")).toContain('href="/my-truck"');
    expect(await (await get("/")).text()).toContain('href="/sign-in"');
  });

  it.each([
    { name: "N".repeat(60), food: "f".repeat(100), link: LONG },
    { name: "Ñ", food: "7", link: "http://example.com/" },
  ])("AC-14: accepts values at the limits (%#)", async (fields) => {
    const { signUp, saved } = await owner();
    expect((await signUp(fields)).status).toBe(303);
    expect(saved()).toEqual([{ ...fields, status: "waiting" }]);
  });

  it.each([
    ...["", "   ", "!!!", "N".repeat(61)].map((name) => ["Name", { name }] as const),
    ...["", "f".repeat(101)].map((food) => ["Food", { food }] as const),
    ...[
      ...["", "instagram.com/tacocart", "javascript:alert(1)", "ftp://example.com/menu"],
      ...["https://instagram.com@evil.example", "https://:secret@example.com", `${LONG}a`],
    ].map((link) => ["Link", { link }] as const),
    ["Name Food Link", { name: "", food: "", link: "" }] as const,
  ])("AC-14: a bad %s gives 400, names the field and saves nothing (%j)", async (names, fields) => {
    const { signUp, saved } = await owner();
    const reply = await signUp(fields);
    expect(reply.status).toBe(400);
    const body = await reply.text();
    expect(body.match(/(Name|Food|Link): /g)).toEqual(names.split(" ").map((name) => `${name}: `));
    if (!("food" in fields)) expect(body).toContain(TRUCK.food); // what was typed stays
    expect(saved()).toEqual([]);
  });

  it("AC-14: HTML in what was typed is escaped, in the form and once saved", async () => {
    const { signUp, page } = await owner();
    const name = '"><script>x</script>';
    const refused = await (await signUp({ name, link: "nope" })).text();
    expect(refused).toContain("&lt;script&gt;");
    expect(refused).not.toContain("<script>");
    expect((await signUp({ name })).status).toBe(303);
    expect(await page()).toContain("&lt;script&gt;");
    expect(await page()).not.toContain("<script>");
  });

  it.each(["Approved", "Not approved"])(
    "AC-14: a truck that is %j can't be replaced",
    async (shown) => {
      const status = shown === "Approved" ? "approved" : "refused";
      const { db, signUp, page, saved } = await owner();
      expect((await signUp()).status).toBe(303);
      db.prepare("UPDATE trucks SET status = ?").run(status);
      expect(await page()).toContain(shown);
      expect((await signUp({ name: "Second Cart" })).status).toBe(400);
      expect(saved()).toEqual([{ ...TRUCK, status }]);
    },
  );

  it("AC-14: signed out, both routes give 401 and nothing is saved", async () => {
    const { db, get, post } = site();
    for (const reply of [await get("/my-truck"), await post("/my-truck", TRUCK)]) {
      expect(reply.status).toBe(401);
      expect(await reply.text()).toContain('href="/sign-in"');
    }
    expect(db.prepare("SELECT * FROM trucks").all()).toEqual([]);
  });
});
