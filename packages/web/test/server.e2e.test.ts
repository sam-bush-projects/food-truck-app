import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanEnv } from "@ai-bootstrap/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { addAccount, addStop, addTruck, openDatabase } from "../src/db.ts";

const packageDir = fileURLToPath(new URL("..", import.meta.url));

const dirs: string[] = [];
const servers: ChildProcess[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) await stop(server);
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Stops a server and waits until its process is gone. */
async function stop(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, "exit");
  server.kill("SIGTERM");
  // So that a server that ignores SIGTERM can't hang the cleanup.
  const timer = setTimeout(() => server.kill("SIGKILL"), 5_000);
  await exited;
  clearTimeout(timer);
}

/** Starts the server on a free port and returns its address once it is listening. */
async function start(env: NodeJS.ProcessEnv): Promise<{ server: ChildProcess; url: string }> {
  const server = spawn(process.execPath, ["src/server.ts"], {
    cwd: packageDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  servers.push(server);
  let output = "";
  let errors = "";
  const url = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`server did not start in 10 s:\n${output}${errors}`)),
      10_000,
    );
    server.stderr.on("data", (chunk) => (errors += String(chunk)));
    server.stdout.on("data", (chunk) => {
      output += String(chunk);
      const match = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(output);
      if (match?.[1]) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    server.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited with ${code} before listening:\n${errors}`));
    });
  });
  return { server, url };
}

describe("live-map", () => {
  /** Checks the page and returns the public stops. */
  async function visit(url: string): Promise<unknown[]> {
    const page = await fetch(`${url}/`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Open now");
    expect(html).toContain("Coming later");

    const api = await fetch(`${url}/api/stops`);
    expect(api.status).toBe(200);
    return ((await api.json()) as { stops: unknown[] }).stops;
  }

  it("AC-4: after the sample command, the page and the same stops survive a restart", async () => {
    const dir = mkdtempSync(join(tmpdir(), "live-map-"));
    dirs.push(dir);
    const env = {
      ...cleanEnv(),
      DATABASE_PATH: join(dir, "food-truck-map.db"),
      HOST: "127.0.0.1",
      PORT: "0",
    };
    const sample = spawnSync(process.execPath, ["src/sample.ts"], {
      cwd: packageDir,
      env,
      encoding: "utf8",
      timeout: 10_000,
    });
    expect(sample.status, sample.stderr).toBe(0);

    const first = await start(env);
    const before = await visit(first.url);
    expect(before.length).toBeGreaterThan(0);
    await stop(first.server);

    const second = await start(env);
    expect(await visit(second.url)).toEqual(before);
  });

  it("AC-29: starting the server deletes reports that are a day old", async () => {
    const dir = mkdtempSync(join(tmpdir(), "live-map-"));
    dirs.push(dir);
    const path = join(dir, "food-truck-map.db");
    const db = openDatabase(path);
    db.exec("PRAGMA foreign_keys = OFF"); // the reports need no real stop here
    const rows = "(1, 'old', 'old', ?), (1, 'new', 'new', ?)"; // 24 hours old, and fresh
    db.prepare(
      `INSERT INTO not_here_reports (stop_id, visitor_hash, network_hash, created_at) VALUES ${rows}`,
    ).run(...[Date.now() - 24 * 3_600_000, Date.now()]);
    await start({ ...cleanEnv(), DATABASE_PATH: path, HOST: "127.0.0.1", PORT: "0" });
    const left = db.prepare("SELECT visitor_hash FROM not_here_reports");
    await expect.poll(() => left.all().map((row) => row["visitor_hash"])).toEqual(["new"]);
  });

  it("AC-20: starting the server adds a weekly stop's coming dates", async () => {
    const dir = mkdtempSync(join(tmpdir(), "live-map-"));
    dirs.push(dir);
    const path = join(dir, "food-truck-map.db");
    const db = openDatabase(path);
    db.exec(`INSERT INTO accounts VALUES (1, 'a@sample.invalid');
      INSERT INTO trucks VALUES (1, 1, 'A', 'B', '', 'approved');
      INSERT INTO repeats VALUES (1, 1, 'C', 40.23, -111.66, '2027-01-06T17:00', '2027-01-06T20:00', NULL)`);
    await start({ ...cleanEnv(), DATABASE_PATH: path, HOST: "127.0.0.1", PORT: "0" });
    await expect.poll(() => db.prepare("SELECT id FROM stops").all()).toHaveLength(4);
  });
});

describe("deploy", () => {
  it("AC-3: SIGTERM exits with code 0 within 5 seconds, and a saved stop survives", async () => {
    const dir = mkdtempSync(join(tmpdir(), "deploy-"));
    dirs.push(dir);
    const path = join(dir, "food-truck-map.db");
    const env = { ...cleanEnv(), DATABASE_PATH: path, HOST: "127.0.0.1", PORT: "0" };
    const first = await start(env);

    const db = openDatabase(path);
    const accountId = addAccount(db, "owner@sample.invalid");
    const truck = { accountId, name: "A", food: "B", link: "", status: "approved" as const };
    const times = { startsAt: Date.now() + 3_600_000, endsAt: Date.now() + 7_200_000 };
    const place = { truckId: addTruck(db, truck), place: "Saved corner", lat: 40.23, lon: -111.66 };
    addStop(db, { ...place, ...times, checkedInAt: null });
    db.close();

    // A request that never finishes must not hold the server open.
    const socket = connect(Number(new URL(first.url).port), "127.0.0.1");
    socket.on("error", () => {}); // the server may reset it
    await once(socket, "connect");
    socket.write("GET / HTTP/1.1\r\nHost: localhost\r\n");
    await (await fetch(`${first.url}/api/stops`)).text(); // the server has had time to read it

    const exited = once(first.server, "exit", { signal: AbortSignal.timeout(5_000) });
    first.server.kill("SIGTERM");
    expect(await exited).toEqual([0, null]); // [exit code, signal]
    socket.destroy();

    const second = await start(env);
    const api = await fetch(`${second.url}/api/stops`);
    expect(await api.text()).toContain("Saved corner");
  });
});
