import { describe, expect, it } from "vitest";
import { addStop, addTruck } from "../src/db.ts";
import { site } from "./helpers/owner.ts";

describe("live-map", () => {
  it("AC-25: only an open stop has a post to copy, with its place and end time", async () => {
    const { db, client, get, signIn, accountId } = site();
    const cookie = await signIn();
    const truck = {
      accountId: accountId(),
      name: "Taco Cart",
      food: "Tacos",
      link: "https://example.com/",
    };
    const truckId = addTruck(db, { ...truck, status: "approved" });
    const spot = { truckId, place: '5th & "Main" <Lot>', lat: 40.23, lon: -111.66 };
    const id = addStop(db, { ...spot, startsAt: 0, endsAt: 0, checkedInAt: null });
    for (const [end, checkedInAt, until] of [
      ["2027-05-12T14:00", client.now, "2:00 PM"],
      ["2027-05-13T02:00", client.now, "Thu 2:00 AM"],
      ["2027-05-12T14:00", null, ""],
    ] as const) {
      const sql = "UPDATE stops SET ends_at = ?, checked_in_at = ? WHERE id = ?";
      db.prepare(sql).run(Date.parse(`${end}:00-06:00`), checkedInAt, id);
      const html = await (await get("/schedule", cookie)).text();
      const post = /<(?:textarea|input)\b[^>]*\sreadonly\b[^>]*>[^<]*/.exec(html)?.[0] ?? "";
      const text = `open at 5th &amp; &quot;Main&quot; &lt;Lot&gt; until ${until}.`;
      expect(post).toContain(until && text);
      expect(/<button\b[^>]*\shidden\b[^>]*>\s*Copy\s*</.test(html)).toBe(Boolean(until));
      expect(/We(?:'|&#39;)re open at/.test(post)).toBe(Boolean(until));
    }
  });
});
