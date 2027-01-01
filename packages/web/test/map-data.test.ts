import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { addAccount, addStop, addTruck, openDatabase } from "../src/db.ts";
import { publicStops } from "../src/public-stops.ts";

/** A time on Wednesday, May 12 in Denver (UTC-6), as epoch ms. */
const at = (time: string) => Date.parse(`2027-05-12T${time}-06:00`);

describe("live-map", () => {
  it("AC-5: each visible stop is one point with truck, label and state, and ended stops are missing", async () => {
    // Imported here so that a missing module fails this test by name.
    const { mapData } = await import("../src/map-data.ts");
    const db = openDatabase(":memory:");
    const truckId = addTruck(db, {
      accountId: addAccount(db, "owner@example.com"),
      name: "Dough Patrol",
      food: "Pizza",
      link: "https://example.com/truck",
      status: "approved",
    });
    const stop = (start: string, end: string, lat: number, checkedInAt: number | null) =>
      addStop(db, {
        ...{ truckId, place: "A lot", lat, lon: -111.66, checkedInAt },
        ...{ startsAt: at(start), endsAt: at(end) },
      });
    stop("07:00", "09:00", 40.2, at("07:00")); // ended
    const late = stop("11:00", "15:00", 40.21, null);
    const open = stop("11:30", "14:00", 40.22, at("11:25"));
    const planned = stop("17:00", "20:00", 40.23, null);

    const point = (id: number, lat: number, state: string, label: string) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [-111.66, lat] },
      properties: { id, truck: "Dough Patrol", state, label },
    });
    const expected = {
      type: "FeatureCollection",
      features: [
        point(late, 40.21, "planned", "Not here yet"),
        point(open, 40.22, "open", "Until 2:00 PM"),
        point(planned, 40.23, "planned", "Wed 5:00 PM"),
      ],
    };
    const now = at("12:00");
    expect(mapData(publicStops(db, now), now)).toEqual(expected);

    const response = await createApp({ db, now: () => now }).request("/api/map");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expected);
  });
});
