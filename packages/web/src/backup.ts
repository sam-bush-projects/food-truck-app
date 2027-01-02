// A copy of the database for the backup, without what is private or short-lived.
import { DatabaseSync } from "node:sqlite";

/** `to` must not exist yet. The server may keep writing to `from`. */
export async function backUp(from: string, to: string): Promise<void> {
  const live = new DatabaseSync(from, { readOnly: true });
  try {
    live.exec("PRAGMA busy_timeout = 5000");
    live.prepare("VACUUM INTO ?").run(to);
  } finally {
    live.close();
  }
  const copy = new DatabaseSync(to);
  try {
    // The last VACUUM rewrites the file, so the deleted rows' bytes are gone too.
    copy.exec("DELETE FROM sessions; DELETE FROM sign_in_links; DELETE FROM not_here_reports");
    copy.exec("VACUUM");
    const check = copy.prepare("PRAGMA integrity_check").get()?.["integrity_check"];
    if (check !== "ok") throw new Error("the copy failed integrity_check");
  } finally {
    copy.close();
  }
}
