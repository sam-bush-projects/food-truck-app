import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { addAccount, addStop, addTruck, openDatabase } from "../src/db.ts";

/** A time on Wednesday, May 12 in Denver (UTC-6), as epoch ms. */
const at = (time: string) => Date.parse(`2027-05-12T${time}-06:00`);

describe("live-map", () => {
  it("public page: lists open and planned stops apart, in Denver time, with names escaped", async () => {
    const db = openDatabase(":memory:");
    const truckId = addTruck(db, {
      accountId: addAccount(db, "owner@example.com"),
      name: "<script>Tacos</script>",
      food: "Tacos",
      link: "https://example.com/truck",
      status: "approved",
    });
    const stop = (place: string, start: string, end: string, checkedInAt: number | null) =>
      addStop(db, {
        ...{ truckId, place, lat: 40.23, lon: -111.66, checkedInAt },
        ...{ startsAt: at(start), endsAt: at(end) },
      });
    stop("Open Lot", "11:30", "14:00", at("11:25"));
    stop("Late Lot", "11:00", "15:00", null);
    stop("Evening Lot", "17:00", "20:00", null); // already Wednesday night in UTC

    const page = await (await createApp({ db, now: () => at("12:00") }).request("/")).text();
    const [open = "", later = ""] = page.split("<main>")[1]?.split("Coming later") ?? [];

    expect(open).toContain("Open now");
    expect(open).toContain("Open Lot");
    expect(open).toContain("Wed 11:30 AM to 2:00 PM");
    expect(open).not.toMatch(/Late Lot|Evening Lot|Not here yet/);
    expect(later).not.toContain("Open Lot");
    const [late = "", evening = ""] = later.split("</li>");
    expect(late).toContain("Late Lot");
    expect(late).toContain("Not here yet");
    expect(evening).toContain("Evening Lot");
    expect(evening).toContain("Wed 5:00 PM to 8:00 PM");
    expect(evening).not.toContain("Not here yet");
    expect(page).toContain("&lt;script&gt;Tacos&lt;/script&gt;");
    expect(page).not.toContain("<script>");
  });

  it("AC-6: pages and 404s allow scripts, map data, fonts and images only from the site", async () => {
    const app = createApp({ db: openDatabase(":memory:"), now: () => at("12:00") });
    const page = await app.request("/");
    const missing = await app.request("/nothing-here");
    expect(missing.status).toBe(404);
    for (const { headers } of [page, missing]) {
      const policy = (headers.get("Content-Security-Policy") ?? "").split(";").filter(Boolean);
      const directives = policy.map((part) => part.trim().split(/\s+/));
      expect(
        Object.fromEntries(directives.map(([name, ...from]) => [name, from.sort().join(" ")])),
      ).toEqual({
        "default-src": "'none'",
        "script-src": "'self'",
        "connect-src": "'self'",
        "worker-src": "'self'",
        "font-src": "'self'",
        "img-src": "'self' blob: data:",
        "style-src": "'self' 'unsafe-inline'",
        "base-uri": "'self'",
        "form-action": "'self'",
        "frame-ancestors": "'none'",
      });
      expect(headers.get("Strict-Transport-Security")).toBeNull();
    }
  });

  it("directions: each stop's card has its own id and a Directions link", async () => {
    const db = openDatabase(":memory:");
    const accountId = addAccount(db, "owner@example.com");
    const link = "https://example.com/truck";
    const truck = { accountId, name: "Tacos", food: "Tacos", link, status: "approved" } as const;
    const id = addStop(db, {
      ...{ truckId: addTruck(db, truck), place: "A lot", lat: 40.23, lon: -111.66 },
      ...{ startsAt: at("17:00"), endsAt: at("20:00"), checkedInAt: null },
    });

    const page = await (await createApp({ db, now: () => at("12:00") }).request("/")).text();
    const card = page.split(`id="stop-${id}"`)[1]?.split("</li>")[0] ?? "";

    expect(card.replaceAll("&amp;", "&")).toContain(
      'href="https://www.google.com/maps/dir/?api=1&destination=40.23,-111.66"',
    );
    expect(card).toContain("Directions");
  });
});
