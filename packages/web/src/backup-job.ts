// The hourly backup: copy, upload, check, ping. No message holds a setting's value.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backUp } from "./backup.ts";

const LIMIT = 2_000_000_000;
let step = "reading the settings";

function setting(name: string): string {
  const value = process.env[name];
  if (value) return value;
  step = `${name} is not set`;
  throw new Error(step);
}

// rclone's messages are dropped: they can repeat the bucket's name or the keys.
const rclone = (seconds: number, ...args: string[]) =>
  execFileSync("rclone", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: seconds * 1000,
  });
const bytesAt = (path: string): number => JSON.parse(rclone(60, "size", "--json", path)).bytes;

let folder: string | undefined;
try {
  const from = setting("DATABASE_PATH");
  const bucket = `r2:${setting("BACKUP_BUCKET")}`;
  const ping = setting("BACKUP_PING_URL");
  step = "copying the database";
  folder = mkdtempSync(join(tmpdir(), "backup-"));
  const copy = join(folder, "copy.db");
  await backUp(from, copy);
  const { size } = statSync(copy);
  step = "measuring the bucket";
  const used = bytesAt(bucket);
  step = "keeping the bucket within 2,000,000,000 bytes";
  if (!(used + size <= LIMIT)) throw new Error(step);
  step = "uploading";
  const time = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  const file = `${bucket}/food-truck-map-${time}Z.db`;
  rclone(300, "copyto", copy, file);
  step = "checking the stored size";
  if (bytesAt(file) !== size) throw new Error(step);
  step = "pinging";
  const reply = await fetch(ping, { signal: AbortSignal.timeout(30_000) });
  await reply.arrayBuffer();
  if (!reply.ok) throw new Error(step);
} catch (error) {
  const { status } = error as { status?: number };
  console.error(`backup failed: ${step}${status ? ` (rclone exit code ${status})` : ""}`);
  process.exitCode = 1;
} finally {
  if (folder) rmSync(folder, { recursive: true, force: true });
}
