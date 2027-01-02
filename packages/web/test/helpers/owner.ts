import { createApp } from "../../src/app.ts";
import { openDatabase } from "../../src/db.ts";

export const ORIGIN = "https://trucks.example";
export const MINUTE = 60_000;
export const EMAIL = "owner@example.com";
export const ADMIN = "admin@example.com";

/** `adminEmail: null` leaves the setting out. */
export function site(mailError?: Error, adminEmail: string | null = ADMIN) {
  const db = openDatabase(":memory:");
  const mails: { to: string; subject: string; text: string }[] = [];
  const client = { now: Date.parse("2027-05-12T12:50:00-06:00"), ip: "203.0.113.77" };
  const app = createApp({
    ...{ db, now: () => client.now, clientAddress: () => client.ip },
    ...{ publicUrl: ORIGIN, hashKey: "test-key" },
    ...(adminEmail === null ? {} : { adminEmail }),
    sendMail: async (mail: (typeof mails)[number]) => {
      if (mailError) throw mailError;
      mails.push(mail);
    },
  });
  const get = (path: string, cookie = "") => app.request(path, { headers: { Cookie: cookie } });
  const post = (path: string, fields = {}, cookie = "", origin: string | null = ORIGIN) =>
    app.request(path, {
      method: "POST",
      headers: { Cookie: cookie, ...(origin === null ? {} : { Origin: origin }) },
      body: new URLSearchParams(fields),
    });
  const ask = (email = EMAIL) => post("/sign-in", { email });
  const link = async (email = EMAIL) => {
    await ask(email);
    const found = /https:\/\/trucks\.example\/sign-in\/confirm\?token=([\w%.~-]+)/;
    const token = found.exec(mails.at(-1)?.text ?? "")?.[1];
    if (!token) throw new Error("no sign-in link was mailed");
    return decodeURIComponent(token);
  };
  const confirm = (token: string) => post("/sign-in/confirm", { token });
  const signIn = async (email = EMAIL) => cookieOf(await confirm(await link(email)));
  const signedIn = async (cookie: string) =>
    (await (await get("/sign-in", cookie)).text()).includes(EMAIL);
  const accountId = (email = EMAIL) =>
    Number(db.prepare("SELECT id FROM accounts WHERE email = ?").get(email)?.["id"]);
  return { db, mails, client, get, post, ask, link, confirm, signIn, signedIn, accountId };
}

export const cookieOf = (reply: Response) => reply.headers.get("Set-Cookie")?.split(";")[0] ?? "";
