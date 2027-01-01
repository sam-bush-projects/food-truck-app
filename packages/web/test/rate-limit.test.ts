import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { openDatabase } from "../src/db.ts";

/** An app on a clock the test moves, and `get`, which asks for the stops from an address. */
function setup() {
  const clock = { now: Date.parse("2027-05-12T12:00:00-06:00") };
  const app = createApp({
    db: openDatabase(":memory:"),
    now: () => clock.now,
    clientAddress: (c) => c.req.header("x-test-address"),
  });
  const get = (address?: string) =>
    app.request("/api/stops", address ? { headers: { "x-test-address": address } } : {});
  /** Uses up an address's 300 requests for this minute, then checks that the next is refused. */
  const useUp = async (address?: string) => {
    for (let i = 1; i <= 300; i++) expect((await get(address)).status, `request ${i}`).toBe(200);
    const refused = await get(address);
    expect(refused.status, "request 301").toBe(429);
    return refused;
  };
  return { app, clock, get, useUp };
}

describe("live-map", () => {
  it("rate limit: the 301st request in a minute gets 429, for that address only, until the minute ends", async () => {
    const { clock, get, useUp } = setup();
    const refused = await useUp("203.0.113.7");
    expect(await refused.json()).toEqual({ error: expect.any(String) });
    const wait = refused.headers.get("Retry-After");
    expect(wait).toMatch(/^\d+$/);
    expect(Number(wait)).toBeGreaterThanOrEqual(1);
    expect(Number(wait)).toBeLessThanOrEqual(60);
    expect((await get("203.0.113.8")).status).toBe(200);

    clock.now += 59_000;
    expect((await get("203.0.113.7")).headers.get("Retry-After")).toBe("1");
    clock.now += 1_000;
    expect((await get("203.0.113.7")).status).toBe(200);
  });

  it("rate limit: IPv6 addresses in one /64 share a count, however they are written", async () => {
    const { get, useUp } = setup();
    await useUp("2001:db8::1");
    expect((await get("2001:0DB8:0000:0000:ffff:ffff:ffff:ffff")).status).toBe(429);
    expect((await get("2001:db8:0:0:9::")).status).toBe(429);
    expect((await get("2001:db8:0:1::1")).status).toBe(200);
  });

  it("rate limit: an IPv4-mapped address counts with its IPv4 form, not with other mapped ones", async () => {
    const { get, useUp } = setup();
    await useUp("::ffff:203.0.113.7");
    expect((await get("203.0.113.7")).status).toBe(429);
    expect((await get("::ffff:203.0.113.8")).status).toBe(200);
  });

  it("rate limit: the page and the API share one count per address", async () => {
    const { app, useUp } = setup();
    await useUp("203.0.113.7");
    const page = await app.request("/", { headers: { "x-test-address": "203.0.113.7" } });
    expect(page.status).toBe(429);
  });

  it("rate limit: the map's files have their own count, of 3,000 a minute", async () => {
    const { app, useUp } = setup();
    const headers = { "x-test-address": "203.0.113.7" };
    await useUp("203.0.113.7");
    for (let i = 1; i <= 3000; i++) {
      const { status } = await app.request("/map/style.json", { headers });
      expect(status, `request ${i}`).not.toBe(429);
    }
    expect((await app.request("/map.js", { headers })).status).toBe(429);
    const other = { headers: { "x-test-address": "203.0.113.8" } };
    expect((await app.request("/map.js", other)).status).toBe(200);
  });

  it("rate limit: requests with no address share one count", async () => {
    const { useUp } = setup();
    await useUp();
  });
});
