import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app.ts";
import { deleteExpired } from "./auth/sign-in.ts";
import { databasePath, openDatabase } from "./db.ts";
import { clientAddressFrom } from "./client-address.ts";
import { hourly } from "./hourly.ts";
import { printMail, smtpMailer } from "./mailer.ts";
import { deleteReportsHourly } from "./not-here.ts";
import { topUp } from "./repeat.ts";
import { readSettings } from "./settings.ts";

// Before the database opens, so that a refused start leaves none behind.
const { hostname, port, publicUrl, clientIpHeader, smtp, adminEmail, contactEmail, hashKey } =
  readSettings(process.env);

const db = openDatabase(databasePath());
deleteReportsHourly(db, Date.now);
hourly("delete old sign-in links and sessions", () => deleteExpired(db, Date.now()));
// So that customers see a weekly stop even if its owner never opens the schedule.
hourly("add the weekly stops", () => topUp(db, Date.now()));

const app = createApp({
  db,
  now: Date.now,
  clientAddress: clientAddressFrom(clientIpHeader, (c) => getConnInfo(c).remote.address),
  publicUrl,
  ...(adminEmail ? { adminEmail } : {}),
  ...(contactEmail ? { contactEmail } : {}),
  sendMail: smtp ? smtpMailer(smtp.url, smtp.from) : printMail,
  ...(hashKey ? { hashKey } : {}),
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
