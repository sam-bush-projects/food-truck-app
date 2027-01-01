// "Not here" reports. They never remove a pin: 2 visitors' reports only ask the owner.
import type { DatabaseSync } from "node:sqlite";
import { transaction } from "./db.ts";
import { publicStops } from "./public-stops.ts";
import { isReportable } from "./stop-state.ts";

const KEPT = 23 * 3_600_000; // with an hourly run, gone within a day of the stop's end

/** The stop, if the public sees it and it can be reported. */
export const reportable = (db: DatabaseSync, id: number, now: number) =>
  publicStops(db, now).find((stop) => stop.id === id && isReportable(stop.state));

/** Counts only a cookie and a network address that are both new for the stop. */
export function addReport(
  db: DatabaseSync,
  report: { stopId: number; visitor: string; network: string; now: number },
): void {
  const { stopId, visitor, network, now } = report;
  transaction(db, () => {
    db.prepare(
      `INSERT INTO not_here_reports (stop_id, visitor_hash, network_hash, created_at)
       VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    ).run(stopId, visitor, network, now);
    // Asked once: later reports don't start the owner's time again.
    db.prepare(
      `UPDATE stops SET asked_at = ? WHERE id = ? AND asked_at IS NULL
       AND (SELECT count(*) FROM not_here_reports WHERE stop_id = stops.id) >= 2`,
    ).run(now, stopId);
  });
}

/** The owner has answered. */
export function clearReports(db: DatabaseSync, stopId: number): void {
  db.prepare("DELETE FROM not_here_reports WHERE stop_id = ?").run(stopId);
  db.prepare("UPDATE stops SET asked_at = NULL WHERE id = ?").run(stopId);
}

export function deleteOldReports(db: DatabaseSync, now: number): void {
  db.prepare("DELETE FROM not_here_reports WHERE created_at <= ?").run(now - KEPT);
}

/** Now and each hour. A failure is logged and tried again the next hour. */
export function deleteReportsHourly(db: DatabaseSync, now: () => number): void {
  const run = () => {
    try {
      deleteOldReports(db, now());
    } catch (error) {
      console.error("could not delete old reports", error);
    }
  };
  run();
  setInterval(run, 3_600_000);
}
