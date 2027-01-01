import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { addAccount, addStop, addTruck, openDatabase } from "../src/db.ts";

const now = () => Date.parse("2027-05-12T12:00:00-06:00");
const dir = mkdtempSync(join(tmpdir(), "live-map-"));
const UNAVAILABLE = "The map is unavailable. The list shows every stop.";
const NAME = "<img src=x> Tacos";
const POINT = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-111.66, 40.23] },
  properties: { id: 7, truck: NAME, state: "open", label: "Until 2:00 PM" },
};

/** Only what a pin needs. Writing HTML into it throws. */
class FakeElement {
  textContent = "";
  href = "";
  children: FakeElement[] = [];
  tag: string;
  constructor(tag: string) {
    this.tag = tag;
  }
  set innerHTML(_: string) {
    throw new Error("innerHTML");
  }
  append(...children: FakeElement[]) {
    this.children.push(...children);
  }
  appendChild(child: FakeElement) {
    this.append(child);
  }
  setAttribute(name: string, value: string) {
    Object.assign(this, { [name]: value });
  }
  text(): string {
    return [this.textContent, ...this.children.map((child) => child.text())].join(" ");
  }
}
const document = { createElement: (tag: string) => new FakeElement(tag) };

type Failure = "style" | "library" | "constructor" | "error event" | "none";

/** Runs `startMap()` with fakes in which one step fails. */
async function start(failure: Failure) {
  // Imported here so that a missing script fails these tests only.
  const { startMap, createPin } = await import("../public/map.js");
  const box = { hidden: failure === "none", textContent: "" };
  const note = { hidden: false, textContent: "" };
  const maps: FakeMap[] = [];
  const markers: FakeMarker[] = [];
  class FakeMap {
    removed = false;
    handlers: Record<string, (event: unknown) => void> = {};
    options: { container: unknown };
    constructor(options: { container: unknown }) {
      this.options = options;
      if (failure === "constructor") throw new Error("no WebGL");
      maps.push(this);
      const event = failure === "error event" ? "error" : "load";
      setTimeout(() => this.handlers[event]?.({ error: new Error("map") }));
    }
    on(event: string, handler: (event: unknown) => void) {
      this.handlers[event] = handler;
    }
    remove() {
      this.removed = true;
    }
  }
  class FakeMarker {
    at: unknown;
    map: unknown;
    options: { element: FakeElement };
    constructor(options: { element: FakeElement }) {
      this.options = options;
      markers.push(this);
    }
    setLngLat(at: unknown) {
      this.at = at;
      return this;
    }
    addTo(map: unknown) {
      this.map = map;
      return this;
    }
    remove = () => (this.map = undefined);
  }
  const setPins = await startMap({
    box,
    note,
    fetch: async (path: string) => {
      if (path === "/api/map")
        return Response.json({ type: "FeatureCollection", features: [POINT] });
      expect(path).toBe("/map/style.json");
      return Response.json(
        { version: 8, sources: {}, layers: [] },
        { status: failure === "style" ? 404 : 200 },
      );
    },
    loadLibrary: async () => {
      if (failure === "library") throw new Error("import failed");
      return { Map: FakeMap, Marker: FakeMarker };
    },
    createPin: (properties: typeof POINT.properties) => createPin(document, properties),
  });
  return { box, note, maps, markers, setPins };
}

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("live-map", () => {
  it("AC-7: with no map file, the page still lists every stop and says the map is unavailable", async () => {
    const db = openDatabase(":memory:");
    const accountId = addAccount(db, "owner@example.com");
    const link = "https://example.com/truck";
    const truck = { accountId, name: "Tacos", food: "Tacos", link, status: "approved" } as const;
    const truckId = addTruck(db, truck);
    for (const [place, checkedInAt] of [
      ["Open Lot", now()],
      ["Later Lot", null],
    ] as const) {
      const times = { startsAt: now(), endsAt: now() + 3_600_000, checkedInAt };
      addStop(db, { truckId, place, lat: 40.23, lon: -111.66, ...times });
    }
    const app = createApp({ db, now, mapFile: join(dir, "missing.pmtiles") });

    expect((await app.request("/map/style.json")).status).toBe(404);
    const page = await app.request("/");
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Open Lot");
    expect(html).toContain("Later Lot");
    expect(html).toContain("The map is unavailable");
  });

  it.each(["style", "library", "constructor", "error event"] as const)(
    "AC-7: a map that fails to start (%s) is hidden and the page says so",
    async (failure) => {
      const { box, note, maps, markers, setPins } = await start(failure);
      setPins({ features: [POINT] }); // with no map, new pin data does nothing
      expect(box.hidden).toBe(true);
      expect(note).toEqual({ hidden: false, textContent: UNAVAILABLE });
      expect(markers).toEqual([]);
      expect(maps.map((map) => map.removed)).toEqual(failure === "error event" ? [true] : []);
    },
  );

  it("AC-7: a map that loads is shown with a text pin per point, and a later error keeps it", async () => {
    const { box, note, maps, markers, setPins } = await start("none");
    maps[0]?.handlers["error"]?.({ error: new Error("one tile failed") });

    expect([box.hidden, note.hidden, maps[0]?.removed]).toEqual([false, true, false]);
    expect(maps[0]?.options.container).toBe(box);
    expect(markers).toHaveLength(1);
    expect(markers[0]?.at).toEqual([-111.66, 40.23]);
    expect(markers[0]?.map).toBe(maps[0]);
    const pin = markers[0]?.options.element;
    expect([pin?.tag, pin?.href]).toEqual(["a", "#stop-7"]);
    expect(pin?.text()).toContain(NAME);
    expect(pin?.text()).toContain("Until 2:00 PM");
    setPins({ type: "FeatureCollection", features: [POINT] }); // the same data adds no pin, new data replaces them
    setPins({ features: [POINT, POINT] });
    expect(markers.map((marker) => !!marker.map)).toEqual([false, true, true]);
  });

  it.each(["", "/", "/api/map", "/ 500", "/api/map 500"])(
    "refresh: updates the list and pins, unless a request fails (%s)",
    async (broken) => {
      const { refresh } = await import("../public/map.js");
      const [list, stale, pins] = [{ innerHTML: "old" }, { hidden: !!broken }, [] as unknown[]];
      const fetch = async (path: string) => {
        if (path === broken) throw new Error("offline");
        const status = `${path} 500` === broken ? 500 : 200;
        return path === "/" ? new Response("new", { status }) : Response.json([POINT], { status });
      };
      const parse = (innerHTML: string) => ({ innerHTML }); // the new `#stops`
      const setPins = (data: unknown) => pins.push(data);
      await refresh({ fetch, parse, list, stale, setPins });
      const after = broken ? ["old", false, []] : ["new", true, [[POINT], [POINT]]];
      if (!broken) await refresh({ fetch, parse, list: Object.freeze(list), stale, setPins }); // no write
      expect([list.innerHTML, stale.hidden, pins]).toEqual(after);
    },
  );

  it("AC-26: refresh: an open schedule page reads its own path, and no pins", async () => {
    const { refresh } = await import("../public/map.js");
    const [list, stale, paths] = [{ innerHTML: "old" }, { hidden: false }, [] as string[]];
    const fetch = async (path: string) => (paths.push(path), new Response("new"));
    const parse = (innerHTML: string) => ({ innerHTML });
    await refresh({ fetch, parse, list, stale, path: "/schedule" });
    expect([paths, list.innerHTML, stale.hidden]).toEqual([["/schedule"], "new", true]);
  });

  it("AC-7: when the map file is there, a range request gets exactly those bytes", async () => {
    const mapFile = join(dir, "map.pmtiles");
    writeFileSync(mapFile, "0123456789");
    const app = createApp({ db: openDatabase(":memory:"), now, mapFile });

    const response = await app.request("/map/tiles.pmtiles", { headers: { Range: "bytes=2-5" } });

    expect(response.status).toBe(206);
    expect(await response.text()).toBe("2345");
  });
});
