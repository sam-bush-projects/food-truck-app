import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { addStop, addTruck, openDatabase } from "../src/db.ts";
import { readSettings } from "../src/settings.ts";
import { ADMIN, MINUTE, site } from "./helpers/owner.ts";

const HOUR = 60 * MINUTE;

describe("deploy", () => {
  it("AC-14: /privacy says what is kept, for how long and where", async () => {
    const contactEmail = "help@example.com";
    const app = createApp({ db: openDatabase(":memory:"), now: () => 0, contactEmail });
    const reply = await app.request("/privacy");
    expect(reply.status).toBe(200);
    const text = (await reply.text()).replaceAll("Food Truck Map", "");
    for (const words of [/email/i, /truck/i, /hashed/i, /cookie/i, /30 days/, /28 days/])
      expect(text).toMatch(words);
    for (const word of ["Cloudflare", "Resend", contactEmail]) expect(text).toContain(word);
  });

  it("AC-14: every public and owner page links to /privacy", async () => {
    const { db, client, get, signIn } = site();
    const cookie = await signIn(ADMIN);
    const accountId = Number(db.prepare("SELECT id FROM accounts").get()?.["id"]);
    const truck = { accountId, name: "Taco Cart", food: "Tacos", link: "" };
    const truckId = addTruck(db, { ...truck, status: "approved" });
    const stopId = addStop(db, {
      ...{ truckId, place: "Lot", lat: 40.23, lon: -111.66 },
      ...{ startsAt: client.now, endsAt: client.now + HOUR, checkedInAt: client.now },
    });
    const pages = ["/", "/sign-in", "/my-truck", "/schedule", "/approvals", "/privacy"];
    for (const path of [...pages, `/stops/${stopId}/not-here`]) {
      const reply = await get(path, cookie);
      expect(reply.status, path).toBe(200);
      expect(await reply.text(), path).toContain('href="/privacy"');
    }
  });

  it("AC-14: old sign-in links and ended sessions are deleted, and the rest kept", async () => {
    const { deleteExpired } = (await import("../src/auth/sign-in.ts")) as unknown as {
      deleteExpired: (db: ReturnType<typeof openDatabase>, now: number) => void;
    };
    const db = openDatabase(":memory:");
    const now = 10 * HOUR;
    db.exec(`INSERT INTO accounts VALUES (1, 'owner@example.com');
      INSERT INTO sign_in_links VALUES ('old', 'a@example.com', 'n', ${now - HOUR - 1}, NULL);
      INSERT INTO sign_in_links VALUES ('new', 'a@example.com', 'n', ${now - HOUR}, NULL);
      INSERT INTO sessions VALUES ('ended', 1, ${now});
      INSERT INTO sessions VALUES ('live', 1, ${now + 1})`);
    deleteExpired(db, now);
    const left = (table: string) => db.prepare(`SELECT token_hash FROM ${table}`).all();
    expect(left("sign_in_links")).toEqual([{ token_hash: "new" }]);
    expect(left("sessions")).toEqual([{ token_hash: "live" }]);
    expect(db.prepare("SELECT * FROM accounts").all()).toHaveLength(1);
  });

  it("AC-14: CONTACT_EMAIL is read, and refused without being shown unless one address", () => {
    const read = (CONTACT_EMAIL: string) => () => readSettings({ CONTACT_EMAIL });
    expect(read("help@example.com")()).toMatchObject({ contactEmail: "help@example.com" });
    for (const value of ["not-an-address", "a@example.com, b@example.com"]) {
      expect(read(value)).toThrow("CONTACT_EMAIL");
      expect(read(value)).not.toThrow(value);
    }
  });
});
