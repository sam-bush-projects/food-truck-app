import { execFile } from "node:child_process";
import * as fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cleanEnv } from "@ai-bootstrap/test-utils";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { repoRoot } from "../src/repo.js";

const job = join(repoRoot, "packages/web/src/backup-job.ts");
const dir = fs.mkdtempSync(join(tmpdir(), "backup-job-"));
const [bin, temp] = [join(dir, "bin"), join(dir, "temp")];
const [log, stored] = [join(dir, "rclone.log"), join(dir, "stored.db")];
const LIMIT = 2_000_000_000;
// On failure it repeats its arguments, as rclone may: the job must not pass them on.
const FAKE_RCLONE = `#!${process.execPath}
const fs = require("node:fs");
const { FAKE_LOG, FAKE_STORED, FAKE_FAIL, FAKE_BUCKET_BYTES = "0" } = process.env;
const args = process.argv.slice(2);
fs.appendFileSync(FAKE_LOG, JSON.stringify(args) + "\\n");
const [verb, first, second] = args.filter((arg) => !arg.startsWith("-"));
const whole = verb === "size" && !first.includes("/");
if (FAKE_FAIL === (whole ? "list" : verb)) { console.error(args.join(" ")); process.exit(1); }
if (verb === "copyto") fs.copyFileSync(first, FAKE_STORED);
else {
  const extra = FAKE_FAIL === "short" ? -1 : 0;
  const bytes = whole ? Number(FAKE_BUCKET_BYTES) : fs.statSync(FAKE_STORED).size + extra;
  console.log(JSON.stringify({ count: 1, bytes }));
}`;

let pings = 0;
const server = createServer((request, reply) => {
  pings++;
  reply.writeHead(request.url === "/refused" ? 500 : 200).end();
});
let settings: Record<string, string>;
let base: string;

beforeAll(async () => {
  fs.mkdirSync(bin);
  fs.writeFileSync(join(bin, "rclone"), FAKE_RCLONE, { mode: 0o755 });
  const db = new DatabaseSync(join(dir, "private-data.db"));
  db.exec(`CREATE TABLE accounts (email TEXT); INSERT INTO accounts VALUES ('owner@example.com');
    CREATE TABLE sessions (token_hash TEXT); INSERT INTO sessions VALUES ('session');
    CREATE TABLE sign_in_links (token_hash TEXT); CREATE TABLE not_here_reports (stop_id INTEGER)`);
  db.close();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  settings = {
    DATABASE_PATH: join(dir, "private-data.db"),
    BACKUP_BUCKET: "bucket-3f9c",
    BACKUP_PING_URL: `${base}/ping-7d1e`,
  };
});
beforeEach(() => {
  pings = 0;
  for (const path of [log, stored, temp]) fs.rmSync(path, { recursive: true, force: true });
  fs.mkdirSync(temp);
});
afterAll(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Runs the job, and checks that it cleaned up and printed no setting's value. */
async function run(extra: Record<string, string> = {}) {
  expect(fs.existsSync(job), "packages/web/src/backup-job.ts is missing").toBe(true);
  const env = {
    ...cleanEnv(),
    ...settings,
    PATH: `${bin}${delimiter}${process.env["PATH"]}`,
    TMPDIR: temp,
    FAKE_LOG: log,
    FAKE_STORED: stored,
    ...extra,
  };
  const result = await new Promise<{ code: unknown; output: string }>((done) => {
    execFile(process.execPath, [job], { env, timeout: 20_000 }, (error, stdout, stderr) =>
      done({ code: error ? error.code : 0, output: stdout + stderr }),
    );
  });
  for (const value of Object.values(settings)) expect(result.output).not.toContain(value);
  expect(fs.readdirSync(temp)).toEqual([]);
  const text = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : [];
  const calls = text.map((line) => JSON.parse(line) as string[]);
  return { ...result, uploads: calls.filter(([verb]) => verb === "copyto") };
}

describe("deploy", () => {
  it("AC-13: a good copy is uploaded once under its UTC time and pinged once", async () => {
    const before = Math.floor(Date.now() / 1000) * 1000;
    const { code, output, uploads } = await run();
    expect([code, uploads.length, pings], output).toEqual([0, 1, 1]);
    const name = /^r2:bucket-3f9c\/food-truck-map-(\d{4}-\d\d-\d\dT)(\d\d)-(\d\d)-(\d\d)Z\.db$/;
    const [, day, h, m, s] = uploads[0]!.map((arg) => name.exec(arg)).find(Boolean) ?? [];
    const time = Date.parse(`${day}${h}:${m}:${s}Z`);
    expect(time).toBeGreaterThanOrEqual(before);
    expect(time).toBeLessThanOrEqual(Date.now());
    const copy = new DatabaseSync(stored, { readOnly: true });
    expect(copy.prepare("SELECT * FROM accounts").all()).toHaveLength(1);
    expect(copy.prepare("SELECT * FROM sessions").all()).toEqual([]);
    copy.close();
  });

  it("AC-13: a bucket may reach 2,000,000,000 bytes, and not one more", async () => {
    await run();
    const size = fs.statSync(stored).size;
    const full = await run({ FAKE_BUCKET_BYTES: String(LIMIT - size) });
    expect(full.code, full.output).toBe(0);
    fs.rmSync(log);
    pings = 0;
    const over = await run({ FAKE_BUCKET_BYTES: String(LIMIT - size + 1) });
    expect([over.code, over.uploads.length, pings], over.output).toEqual([1, 0, 0]);
  });

  it.each([
    ["the copy fails", { DATABASE_PATH: "/nowhere/missing.db" }, 0, 0],
    ["the bucket can't be measured", { FAKE_FAIL: "list" }, 0, 0],
    ["the upload fails", { FAKE_FAIL: "copyto" }, 1, 0],
    ["the stored file can't be measured", { FAKE_FAIL: "size" }, 1, 0],
    ["the stored size differs", { FAKE_FAIL: "short" }, 1, 0],
    ["the ping is refused", { BACKUP_PING_URL: "refused" }, 1, 1],
    ["the database is unset", { DATABASE_PATH: "" }, 0, 0],
    ["the bucket is unset", { BACKUP_BUCKET: "" }, 0, 0],
    ["the ping is unset", { BACKUP_PING_URL: "" }, 0, 0],
  ])("AC-13: when %s, the job exits 1", async (_, extra: Record<string, string>, ...counts) => {
    if (extra["BACKUP_PING_URL"]) extra = { BACKUP_PING_URL: new URL("/refused", base).href };
    const { code, output, uploads } = await run(extra);
    expect([code, uploads.length, pings], output).toEqual([1, ...counts]);
    expect(output.trim()).not.toBe("");
    for (const [name, value] of Object.entries(extra)) if (!value) expect(output).toContain(name);
  });

  it("AC-13: the cluster runs the job hourly, closed off, with its own Secret", () => {
    const load = (file: string) =>
      parseAllDocuments(fs.readFileSync(join(repoRoot, "deploy/k8s", file), "utf8")).map(
        (document) => document.toJS(),
      );
    const of = (docs: ReturnType<typeof load>, kind: string) =>
      docs.find((doc) => doc.kind === kind && doc.metadata.name !== "default-deny").spec;
    const kustomization = fs.readFileSync(join(repoRoot, "deploy/k8s/kustomization.yaml"), "utf8");
    expect(parse(kustomization).resources).toContain("backup.yaml");
    const backup = load("backup.yaml");
    const cron = of(backup, "CronJob");
    const template = cron.jobTemplate.spec.template;
    const [pod, sitePod] = [template.spec, of(load("site.yaml"), "Deployment").template.spec];
    const [container, site] = [pod.containers[0], sitePod.containers[0]];

    expect(cron.schedule).toMatch(/^(@hourly|\d{1,2} \* \* \* \*)$/);
    expect(cron.concurrencyPolicy).toBe("Forbid");
    expect([...(container.command ?? []), ...(container.args ?? [])]).toContain(
      "src/backup-job.ts",
    );
    expect(container.image).toBe(site.image);
    expect(pod.securityContext).toEqual(sitePod.securityContext);
    expect(container.securityContext).toEqual(site.securityContext);
    expect(container.resources.limits.memory).toBeTruthy();
    for (const key of [
      "RCLONE_CONFIG_R2_ACCESS_KEY_ID",
      "RCLONE_CONFIG_R2_SECRET_ACCESS_KEY",
      "BACKUP_PING_URL",
    ]) {
      const entry = container.env.find((env: { name: string }) => env.name === key);
      const secretKeyRef = { name: "food-truck-map-backup", key };
      expect(entry).toEqual({ name: key, valueFrom: { secretKeyRef } });
    }

    const policy = of(backup, "NetworkPolicy");
    expect(template.metadata.labels["app.kubernetes.io/component"]).toBe("backup");
    expect(policy.podSelector.matchLabels["app.kubernetes.io/component"]).toBe("backup");
    expect(template.metadata.labels).toMatchObject(policy.podSelector.matchLabels);
    expect([...policy.policyTypes].sort()).toEqual(["Egress", "Ingress"]);
    expect(policy.ingress ?? []).toEqual([]);
    const [dns, mail] = of(load("network-policies.yaml"), "NetworkPolicy").egress;
    expect(policy.egress).toEqual([dns, { to: mail.to, ports: [{ protocol: "TCP", port: 443 }] }]);
  });
});
