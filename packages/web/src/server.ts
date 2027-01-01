import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app.ts";
import { databasePath, openDatabase } from "./db.ts";

const hostname = process.env["HOST"] || "127.0.0.1";
const port = Number(process.env["PORT"] || 3000);
const app = createApp({
  db: openDatabase(databasePath()),
  now: Date.now,
  clientAddress: (c) => getConnInfo(c).remote.address,
});

serve({ fetch: app.fetch, hostname, port }, (address) => {
  console.log(`listening on http://${hostname}:${address.port}`);
});
