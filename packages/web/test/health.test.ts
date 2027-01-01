import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { openDatabase } from "../src/db.ts";

describe("deploy", () => {
  const setUp = () => {
    const db = openDatabase(":memory:");
    const app = createApp({ db, now: () => 0, clientAddress: () => "192.0.2.1" });
    return { db, app };
  };

  it("AC-2: /healthz returns 200 with an open database and 503 with a closed one", async () => {
    const { db, app } = setUp();
    expect((await app.request("/healthz")).status).toBe(200);
    db.close();
    expect((await app.request("/healthz")).status).toBe(503);
  });

  it("AC-2: the 301st health check in a minute returns 200 and uses up no requests", async () => {
    const { app } = setUp();
    const statuses = new Set<number>();
    for (let i = 0; i < 301; i++) statuses.add((await app.request("/healthz")).status);
    expect([...statuses]).toEqual([200]);
    expect((await app.request("/")).status).toBe(200);
  });
});
