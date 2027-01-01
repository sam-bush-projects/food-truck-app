import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { addAccount, addStop, addTruck, openDatabase } from "../src/db.ts";

const ORIGIN = "https://trucks.example";
const HEADER = "CF-Connecting-IP";
/** What every request's socket shows: behind a tunnel, one address for all visitors. */
const INGRESS = "192.0.2.1";
const A = "203.0.113.7";
const B = "203.0.113.8";
const MISSING = undefined;
const INVALID = ["", "not-an-address", "999.0.0.1", `${A}:443`, `${A}, ${B}`, `${A},${B}`] as const;

/** The site with `CLIENT_IP_HEADER` set to `setting`, one open stop and a fixed clock. */
async function site(setting: string | undefined) {
  // Imported here, so that each test fails by its own name while the module is missing.
  const { clientAddressFrom } = await import("../src/client-address.ts");
  const now = Date.parse("2027-05-12T12:00:00-06:00");
  const db = openDatabase(":memory:");
  const socket = { ip: INGRESS };
  let mails = 0;
  const app = createApp({
    db,
    now: () => now,
    publicUrl: ORIGIN,
    hashKey: "test-key",
    clientAddress: clientAddressFrom(setting, () => socket.ip),
    sendMail: async () => {
      mails++;
    },
  });
  const accountId = addAccount(db, "owner@example.com");
  const truck = { accountId, name: "Taco Cart", food: "Tacos", link: "" };
  const truckId = addTruck(db, { ...truck, status: "approved" });
  const stopId = addStop(db, {
    ...{ truckId, place: "Library Lot", lat: 40.23, lon: -111.66 },
    ...{ startsAt: now, endsAt: now + 3_600_000, checkedInAt: now },
  });

  const from = (value: string | undefined): Record<string, string> =>
    value === undefined ? {} : { [HEADER]: value };
  const page = async (value?: string) => (await app.request("/", { headers: from(value) })).status;
  const post = (path: string, fields: Record<string, string>, value?: string) =>
    app.request(path, {
      method: "POST",
      headers: { Origin: ORIGIN, ...from(value) },
      body: new URLSearchParams(fields),
    });
  let asked = 0;
  /** Asks for a sign-in link for a new email each time, so only the network's count matters. */
  const ask = async (value?: string) =>
    (await post("/sign-in", { email: `visitor${++asked}@example.com` }, value)).status;
  /** A report from a browser with no cookie yet, so only the network's count matters. */
  const report = async (value?: string) =>
    expect((await post(`/stops/${stopId}/not-here`, {}, value)).status).toBe(200);
  const reports = () => db.prepare("SELECT * FROM not_here_reports").all().length;

  /** Makes `count` page requests, the header's value taken in turn from `values`. */
  const pages = async (count: number, ...values: (string | undefined)[]) => {
    for (let i = 0; i < count; i++) {
      expect(await page(values[i % values.length]), `request ${i + 1}`).toBe(200);
    }
  };
  return { socket, page, pages, ask, report, reports, mails: () => mails };
}

describe("deploy", () => {
  it("AC-4: each address in the header has its own 300 page requests a minute", async () => {
    const { page, pages } = await site(HEADER);
    await pages(300, A);
    expect(await page(A)).toBe(429);
    expect(await page(B)).toBe(200);
  });

  it("AC-4: each address in the header has its own 20 sign-in links an hour", async () => {
    const { ask, mails } = await site(HEADER);
    for (let n = 1; n <= 20; n++) expect(await ask(A), `link ${n}`).toBe(200);
    expect(await ask(A)).toBe(429);
    expect(await ask(B)).toBe(200);
    expect(mails()).toBe(21);
  });

  it('AC-4: each address in the header counts once for "Not here"', async () => {
    const { report, reports } = await site(HEADER);
    await report(A);
    await report(A);
    expect(reports()).toBe(1);
    await report(B);
    expect(reports()).toBe(2);
  });

  it("AC-4: a missing or invalid header shares one count of page requests", async () => {
    const { socket, page, pages } = await site(HEADER);
    await pages(300, MISSING, ...INVALID);
    for (const value of [MISSING, ...INVALID]) {
      expect(await page(value), JSON.stringify(value)).toBe(429);
    }
    // The socket's address doesn't split the shared count.
    socket.ip = "192.0.2.2";
    expect(await page(MISSING)).toBe(429);
    // Nor is the shared count the socket's own, or a listed address's.
    expect(await page(INGRESS)).toBe(200);
    expect(await page(A)).toBe(200);
    expect(await page(B)).toBe(200);
  });

  it("AC-4: a missing or invalid header shares one count of sign-in links", async () => {
    const { socket, ask, mails } = await site(HEADER);
    const values = [MISSING, ...INVALID];
    for (let n = 0; n < 20; n++) {
      expect(await ask(values[n % values.length]), `link ${n + 1}`).toBe(200);
    }
    socket.ip = "192.0.2.2";
    for (const value of values) expect(await ask(value), JSON.stringify(value)).toBe(429);
    expect(await ask(A)).toBe(200);
    expect(mails()).toBe(21);
  });

  it('AC-4: a missing or invalid header counts once for "Not here"', async () => {
    const { socket, report, reports } = await site(HEADER);
    await report(MISSING);
    socket.ip = "192.0.2.2";
    for (const value of [MISSING, ...INVALID]) await report(value);
    expect(reports()).toBe(1);
    await report(A);
    expect(reports()).toBe(2);
  });

  it("AC-4: with CLIENT_IP_HEADER unset, the header is ignored for page requests", async () => {
    const { socket, page, pages } = await site(undefined);
    await pages(300, A, B, MISSING);
    for (const value of [A, B, MISSING]) expect(await page(value)).toBe(429);
    socket.ip = "192.0.2.2";
    expect(await page(A)).toBe(200);
  });

  it("AC-4: with CLIENT_IP_HEADER unset, the header is ignored for sign-in links", async () => {
    const { socket, ask } = await site(undefined);
    for (let n = 0; n < 20; n++) expect(await ask(n % 2 ? A : B), `link ${n + 1}`).toBe(200);
    expect(await ask("203.0.113.9")).toBe(429);
    socket.ip = "192.0.2.2";
    expect(await ask(A)).toBe(200);
  });

  it('AC-4: with CLIENT_IP_HEADER unset, the header is ignored for "Not here"', async () => {
    const { socket, report, reports } = await site(undefined);
    await report(A);
    await report(B);
    expect(reports()).toBe(1);
    socket.ip = "192.0.2.2";
    await report(A);
    expect(reports()).toBe(2);
  });
});
