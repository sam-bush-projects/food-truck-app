import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { addAccount, addStop, addTruck, openDatabase } from "../src/db.ts";

/** A time on one summer day in Denver (UTC-6), as epoch ms. */
const at = (time: string) => Date.parse(`2027-05-12T${time}-06:00`);

describe("live-map", () => {
  it("AC-3: GET /api/stops returns only an approved truck's open and planned stops, with no email", async () => {
    const db = openDatabase(":memory:");
    const truck = (name: string, status: "waiting" | "approved" | "refused") =>
      addTruck(db, {
        accountId: addAccount(db, `${status}-owner@example.com`),
        name,
        food: "Tacos",
        link: "https://example.com/truck",
        status,
      });
    const approved = truck("Approved Truck", "approved");
    const waiting = truck("Waiting Truck", "waiting");
    const refused = truck("Refused Truck", "refused");

    const stop = (truckId: number, start: string, end: string, checkedIn: string | null) =>
      addStop(db, {
        truckId,
        place: `Lot at ${start}`,
        lat: 40.23,
        lon: -111.66,
        startsAt: at(start),
        endsAt: at(end),
        checkedInAt: checkedIn === null ? null : at(checkedIn),
      });
    // Added out of order: the reply is sorted by start time.
    const planned = stop(approved, "17:00", "20:00", null);
    const open = stop(approved, "11:30", "14:00", "11:25");
    stop(approved, "07:00", "09:00", "07:00"); // ended
    stop(waiting, "17:00", "20:00", null);
    stop(refused, "17:00", "20:00", null);

    const app = createApp({ db, now: () => at("12:00") });
    const response = await app.request("/api/stops");

    expect(response.status).toBe(200);
    const body = await response.text();
    const common = { truck: "Approved Truck", food: "Tacos", lat: 40.23, lon: -111.66 };
    expect(JSON.parse(body)).toEqual({
      stops: [
        {
          ...common,
          id: open,
          place: "Lot at 11:30",
          startsAt: at("11:30"),
          endsAt: at("14:00"),
          state: "open",
        },
        {
          ...common,
          id: planned,
          place: "Lot at 17:00",
          startsAt: at("17:00"),
          endsAt: at("20:00"),
          state: "planned",
        },
      ],
    });
    expect(body).not.toContain("@");
  });
});
