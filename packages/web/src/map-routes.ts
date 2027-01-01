// The map's files, all served from this site: the script, the libraries, the style and the tiles.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Hono, MiddlewareHandler } from "hono";
import { mapStyle } from "./map-style.ts";

const inPackage = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

// Named files only, never a folder.
const FILES = {
  "/map.js": "public/map.js",
  "/vendor/maplibre-gl.mjs": "node_modules/maplibre-gl/dist/maplibre-gl.mjs",
  "/vendor/maplibre-gl-worker.mjs": "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs",
  "/vendor/maplibre-gl.css": "node_modules/maplibre-gl/dist/maplibre-gl.css",
  "/vendor/pmtiles.js": "node_modules/pmtiles/dist/pmtiles.js",
};

/** The `MAP_FILE` setting, or the file kept in the package's `map/` folder. */
export function mapFilePath(): string {
  return process.env["MAP_FILE"] || inPackage("map/map.pmtiles");
}

export function addMapRoutes(app: Hono, limit: MiddlewareHandler, mapFile: string): void {
  for (const [route, file] of Object.entries(FILES)) {
    app.get(route, limit, serveStatic({ path: inPackage(file) }));
  }
  // The same for everyone, so built once: building it is most of a request's work.
  const style = JSON.stringify(mapStyle());
  app.get("/map/style.json", limit, (c) =>
    existsSync(mapFile) ? c.body(style, 200, { "Content-Type": "application/json" }) : c.notFound(),
  );
  // Answers range requests, which is how the map reads parts of the file.
  app.get("/map/tiles.pmtiles", limit, serveStatic({ path: mapFile }));
}
