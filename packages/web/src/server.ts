import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app.ts";
import { databasePath, openDatabase } from "./db.ts";
import { normalEmail } from "./auth/sign-in.ts";
import { hourly } from "./hourly.ts";
import { printMail, smtpMailer } from "./mailer.ts";
import { deleteReportsHourly } from "./not-here.ts";
import { topUp } from "./repeat.ts";

const hostname = process.env["HOST"] || "127.0.0.1";
const port = Number(process.env["PORT"] || 3000);
const publicUrl = process.env["PUBLIC_URL"] || `http://localhost:${port}`;
const smtpUrl = process.env["SMTP_URL"];
const from = process.env["MAIL_FROM"];
const adminEmail = process.env["ADMIN_EMAIL"];

// These messages name a setting and never show its value.
if (adminEmail && !normalEmail(adminEmail)) throw new Error("ADMIN_EMAIL must be one address");
const scheme = (url: string) => (URL.canParse(url) ? new URL(url).protocol : "");
if (!/^https?:$/.test(scheme(publicUrl))) throw new Error("PUBLIC_URL must be http or https");
if (smtpUrl && !/^smtps?:$/.test(scheme(smtpUrl))) throw new Error("SMTP_URL must be smtp(s)");
if (smtpUrl && !from) throw new Error("SMTP_URL is set, so MAIL_FROM is needed too");
if (!smtpUrl && scheme(publicUrl) === "https:") {
  throw new Error("An https PUBLIC_URL needs SMTP_URL, or sign-in links only reach the terminal");
}

const db = openDatabase(databasePath());
deleteReportsHourly(db, Date.now);
// So that customers see a weekly stop even if its owner never opens the schedule.
hourly("add the weekly stops", () => topUp(db, Date.now()));

const app = createApp({
  db,
  now: Date.now,
  clientAddress: (c) => getConnInfo(c).remote.address,
  publicUrl,
  ...(adminEmail ? { adminEmail } : {}),
  sendMail: smtpUrl && from ? smtpMailer(smtpUrl, from) : printMail,
  ...(process.env["HASH_KEY"] ? { hashKey: process.env["HASH_KEY"] } : {}),
});

const server = serve({ fetch: app.fetch, hostname, port }, (address) => {
  console.log(`listening on http://${hostname}:${address.port}`);
});

// Docker and Kubernetes stop the site with SIGTERM: let requests finish, but not for long.
process.once("SIGTERM", () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => "closeAllConnections" in server && server.closeAllConnections(), 3_000);
});
