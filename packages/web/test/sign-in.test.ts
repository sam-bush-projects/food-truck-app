import { describe, expect, it, vi } from "vitest";
import { addAccount } from "../src/db.ts";
import { cookieOf, EMAIL, MINUTE, site } from "./helpers/owner.ts";

describe("live-map", () => {
  it("AC-9: the reply is the same with or without an account, and one email is sent", async () => {
    const known = site();
    addAccount(known.db, EMAIL);
    const replies = [];
    for (const { ask, mails } of [known, site()]) {
      const reply = await ask();
      replies.push([reply.status, await reply.text()]);
      expect(mails.map((mail) => mail.to)).toEqual([EMAIL]);
    }
    expect(replies[0]?.[0]).toBe(200);
    expect(replies[0]).toEqual(replies[1]);

    const token = await known.link("  Owner@Example.COM ");
    expect(known.mails.at(-1)?.to).toBe(EMAIL);
    expect(await known.signedIn(cookieOf(await known.confirm(token)))).toBe(true);
    expect(known.db.prepare("SELECT email FROM accounts").all()).toEqual([{ email: EMAIL }]);
  });

  it.each([
    ...["", "not-an-address", `${EMAIL},other@example.com`],
    ...[`${EMAIL}\nother@example.com`, `${EMAIL}\r\nBcc: other@example.com`],
  ])("AC-9: %j gives 400 and no email", async (email) => {
    const { ask, mails } = site();
    expect((await ask(email)).status).toBe(400);
    expect(mails).toEqual([]);
  });

  it("AC-9: when the email can't be sent, the reply says so and the log holds no address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ask } = site(Object.assign(new Error(`refused ${EMAIL}`), { code: "EENVELOPE" }));
    expect((await ask()).status).toBe(503);
    expect(log.mock.calls).toEqual([["sign-in mail failed: EENVELOPE"]]);
    log.mockRestore();
  });

  it("AC-10: a link works once, and opening it does not use it up", async () => {
    const { client, get, link, confirm, signedIn } = site();
    const token = await link();
    client.now += 15 * MINUTE;
    for (let opened = 0; opened < 2; opened++) {
      const page = await get(`/sign-in/confirm?token=${token}`);
      expect(page.status).toBe(200);
      expect(await page.text()).toMatch(/<form[^>]*method="post"/i);
    }
    const reply = await confirm(token);
    expect([reply.status, reply.headers.get("Location")]).toEqual([303, "/sign-in"]);
    expect(await signedIn(cookieOf(reply))).toBe(true);
    for (const again of [await confirm(token), await get(`/sign-in/confirm?token=${token}`)]) {
      expect([again.status, cookieOf(again)]).toEqual([400, ""]);
    }
  });

  it("AC-10: an expired or made-up link gives 400 and no cookie", async () => {
    const { client, get, link, confirm } = site();
    const expired = await link();
    client.now += 15 * MINUTE + 1;
    for (const token of [expired, "made-up", ""]) {
      for (const reply of [await get(`/sign-in/confirm?token=${token}`), await confirm(token)]) {
        expect([reply.status, cookieOf(reply)], token).toEqual([400, ""]);
      }
    }
  });

  it("AC-11: the 6th link for one address within any hour gives 429 and no email", async () => {
    const { client, mails, ask } = site();
    const start = client.now; // 12:50, so the hour below crosses a clock hour
    for (let n = 0; n < 5; n++) expect((await ask()).status).toBe(200);
    client.now = start + 15 * MINUTE;
    // Refused asks don't count, and another spelling is the same address.
    for (const email of [EMAIL, EMAIL, EMAIL, EMAIL, " OWNER@example.com "]) {
      expect((await ask(email)).status).toBe(429);
    }
    expect(mails).toHaveLength(5);
    expect((await ask("other@example.com")).status).toBe(200);
    client.now = start + 60 * MINUTE + 1;
    expect((await ask()).status).toBe(200);
    expect(mails).toHaveLength(7);
  });

  it("AC-11: the 21st link from one network address gives 429 and no email", async () => {
    const { client, mails, ask } = site();
    for (let n = 1; n <= 20; n++) expect((await ask(`owner${n}@example.com`)).status).toBe(200);
    expect((await ask("owner21@example.com")).status).toBe(429);
    expect(mails).toHaveLength(20);
    client.ip = "198.51.100.4";
    expect((await ask("owner21@example.com")).status).toBe(200);
    expect(mails).toHaveLength(21);
  });
});
