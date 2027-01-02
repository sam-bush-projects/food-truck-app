// Sign-in by email link. A link works once, for 15 minutes.
import type { DatabaseSync } from "node:sqlite";
import { newId, transaction } from "../db.ts";
import { hashToken, newToken, startSession } from "./session.ts";

const LINK_MS = 15 * 60_000;
const HOUR_MS = 60 * 60_000;
const PER_EMAIL = 5;
const PER_NETWORK = 20;

// One plain address: nothing that a mail program could read as a list, a name or a header.
const ADDRESS = /^[^\s\p{C},;:"`()[\]{}<>@\\]+@[^\s\p{C},;:"`()[\]{}<>@\\]+$/u;

/** The address in its one stored spelling, or `undefined` if it isn't one. */
export function normalEmail(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && ADDRESS.test(email) ? email : undefined;
}

/** Deletes sign-in links older than an hour, which no limit counts, and ended sessions. */
export function deleteExpired(db: DatabaseSync, now: number): void {
  db.prepare("DELETE FROM sign_in_links WHERE created_at < ?").run(now - HOUR_MS);
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
}

/** A link's token, or `undefined` after too many asks. Never looks at accounts, so can't tell. */
export function requestLink(db: DatabaseSync, email: string, networkHash: string, now: number) {
  return transaction(db, () => {
    deleteExpired(db, now);
    const asked = db
      .prepare(
        `SELECT count(*) FILTER (WHERE email = ?) AS one,
                count(*) FILTER (WHERE network_hash = ?) AS net FROM sign_in_links`,
      )
      .get(email, networkHash);
    if (Number(asked?.["one"]) >= PER_EMAIL || Number(asked?.["net"]) >= PER_NETWORK) return;
    const token = newToken();
    db.prepare(
      "INSERT INTO sign_in_links (token_hash, email, network_hash, created_at) VALUES (?, ?, ?, ?)",
    ).run(hashToken(token), email, networkHash, now);
    return token;
  });
}

const USABLE = "token_hash = ? AND used_at IS NULL AND created_at >= ?";

/** Whom a link would sign in. Reading never uses it up: mail scanners open links. */
export function linkEmail(db: DatabaseSync, token: string, now: number): string | undefined {
  const row = db
    .prepare(`SELECT email FROM sign_in_links WHERE ${USABLE}`)
    .get(hashToken(token), now - LINK_MS);
  return row?.["email"] as string | undefined;
}

/** Uses the link up and returns a new session's token, or `undefined` if it can't be used. */
export function confirmLink(db: DatabaseSync, token: string, now: number): string | undefined {
  return transaction(db, () => {
    const used = db
      .prepare(`UPDATE sign_in_links SET used_at = ? WHERE ${USABLE} RETURNING email`)
      .get(now, hashToken(token), now - LINK_MS);
    if (!used) return undefined;
    const email = String(used["email"]);
    db.prepare("INSERT INTO accounts (id, email) VALUES (?, ?) ON CONFLICT (email) DO NOTHING").run(
      newId(),
      email,
    );
    const account = db.prepare("SELECT id FROM accounts WHERE email = ?").get(email);
    return startSession(db, Number(account?.["id"]), now);
  });
}
