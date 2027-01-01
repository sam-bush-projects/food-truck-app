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
});
