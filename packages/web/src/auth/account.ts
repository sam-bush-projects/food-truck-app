// Deleting an owner's account, with everything that is theirs.
import type { DatabaseSync } from "node:sqlite";
import { transaction } from "../db.ts";

const TRUCK = "SELECT id FROM trucks WHERE account_id = ?";

/** Rows that point at other rows go first. Reports go with their stop, by cascade. */
export function deleteAccount(db: DatabaseSync, accountId: number, now: number): void {
  transaction(db, () => {
    // Marked used, not deleted: the sign-in limits still count them.
    db.prepare(
      `UPDATE sign_in_links SET used_at = ?
       WHERE used_at IS NULL AND email = (SELECT email FROM accounts WHERE id = ?)`,
    ).run(now, accountId);
    for (const sql of [
      `DELETE FROM stops WHERE truck_id IN (${TRUCK})`,
      `DELETE FROM repeats WHERE truck_id IN (${TRUCK})`,
      "DELETE FROM trucks WHERE account_id = ?",
      "DELETE FROM sessions WHERE account_id = ?",
      "DELETE FROM accounts WHERE id = ?",
    ])
      db.prepare(sql).run(accountId);
  });
}
