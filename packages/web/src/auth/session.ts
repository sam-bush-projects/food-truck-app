// Sign-in sessions. The browser holds the token; the database holds only its hash.
import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

/** Returns the new session's token. It ends 30 days from now, however often it is used. */
export function startSession(db: DatabaseSync, accountId: number, now: number): string {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  const token = newToken();
  db.prepare("INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)").run(
    hashToken(token),
    accountId,
    now + SESSION_SECONDS * 1000,
  );
  return token;
}

export function sessionAccount(db: DatabaseSync, token: string, now: number) {
  return db
    .prepare(
      `SELECT accounts.id, accounts.email
       FROM sessions JOIN accounts ON accounts.id = sessions.account_id
       WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
    )
    .get(hashToken(token), now) as { id: number; email: string } | undefined;
}

export function endSession(db: DatabaseSync, token: string): void {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}
