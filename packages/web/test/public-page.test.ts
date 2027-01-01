import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

    // What `map.js` refreshes, and its line for when it can't.
    expect(open).toMatch(/id="stale"[^>]*hidden[\s\S]*id="stops"[\s\S]*Open now/);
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

    const html = await page.text();
    const styles = (html.match(/<link\b[^>]*>/gi) ?? []).filter((tag) =>
      tag.includes("stylesheet"),
    );
    const loaded = [
      ...html.matchAll(/\ssrc="([^"]*)"/gi),
      ...styles.flatMap((tag) => [...tag.matchAll(/\shref="([^"]*)"/gi)]),
    ].map((match) => match[1] ?? "");
    expect(loaded).toContain("/vendor/maplibre-gl.css");
    expect(loaded).toContain("/map.js");
    // The map script loads the first itself, and that file loads the second.
    const libraries = ["/vendor/maplibre-gl.mjs", "/vendor/maplibre-gl-worker.mjs"];
    for (const path of [...loaded, ...libraries]) {
      expect(path).toMatch(/^\/(?!\/)/);
      expect((await app.request(path)).status, path).toBe(200);
    }
  });

  it("AC-6: the map style takes its map data from the site, with no outside fonts or images", async () => {
    const dir = mkdtempSync(join(tmpdir(), "live-map-"));
    try {
      const mapFile = join(dir, "map.pmtiles");
      writeFileSync(mapFile, "map");
      const db = openDatabase(":memory:");
      const app = createApp({ db, now: () => at("12:00"), mapFile });
      const response = await app.request("/map/style.json");
      expect(response.status).toBe(200);
      const style = (await response.json()) as Record<string, unknown>;
      expect(style).not.toHaveProperty("glyphs");
      expect(style).not.toHaveProperty("sprite");
      expect(Object.values(style["sources"] as object)).toEqual([
        expect.objectContaining({ url: "pmtiles:///map/tiles.pmtiles" }),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("map: each stop's card can be linked to from its pin and has a Directions link", async () => {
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

describe("deploy", () => {
  it("AC-5: pages carry Strict-Transport-Security for this host alone with https, none with http", async () => {
    const hsts = async (publicUrl: string) => {
      const db = openDatabase(":memory:");
      const app = createApp({ db, now: () => at("12:00"), publicUrl });
      const values = [];
      for (const path of ["/", "/sign-in", "/nothing-here"]) {
        values.push((await app.request(path)).headers.get("Strict-Transport-Security"));
      }
      return values;
    };
    // The whole value: neither `includeSubDomains` nor `preload`.
    const year = "max-age=31536000";
    expect(await hsts("https://trucks.example")).toEqual([year, year, year]);
    expect(await hsts("http://trucks.example")).toEqual([null, null, null]);
  });
});
