import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { cleanEnv } from "@ai-bootstrap/test-utils";
import { afterAll, describe, expect, it } from "vitest";

const repoDir = fileURLToPath(new URL("../../..", import.meta.url));
const run = promisify(execFile);

/** Runs `docker` from the repository root and returns its output. Fails without Docker. */
async function docker(...args: string[]): Promise<string> {
  const options = { cwd: repoDir, env: cleanEnv(), maxBuffer: 64 * 1024 * 1024 };
  return (await run("docker", args, options)).stdout.trim();
}

describe("deploy", () => {
  // Also the name of the container and of its volume.
  const name = `food-truck-map-test-${process.pid}`;

  afterAll(async () => {
    await docker("rm", "--force", name).catch(() => {});
    await docker("volume", "rm", "--force", name).catch(() => {});
  });

  it("AC-1: the image starts on an empty data folder, not as root, and serves the site and map", async () => {
    // IMAGE names an image that is already built.
    const image = process.env["IMAGE"] || "food-truck-app:test";
    if (!process.env["IMAGE"]) {
      await docker("build", "--file", "packages/web/Dockerfile", "--tag", image, ".");
    }
    await docker("volume", "create", name);
    const flags = ["--detach", "--name", name, "--volume", `${name}:/data`];
    await docker("run", ...flags, "--publish", "127.0.0.1::3000", image);

    expect(await docker("exec", name, "id", "-u")).not.toBe("0");
    expect(await docker("exec", name, "rclone", "version")).toContain("rclone v");
    const url = `http://${await docker("port", name, "3000/tcp")}`;
    await expect
      .poll(async () => (await fetch(`${url}/healthz`)).status, { timeout: 30_000 })
      .toBe(200);
    expect((await fetch(`${url}/`)).status).toBe(200);
    const tiles = await fetch(`${url}/map/tiles.pmtiles`, { headers: { Range: "bytes=0-6" } });
    expect(tiles.status).toBe(206);
    expect(await tiles.text()).toBe("PMTiles");

    await docker("stop", name);
    expect(await docker("inspect", "--format", "{{.State.ExitCode}}", name)).toBe("0");
  }, 660_000);
});
