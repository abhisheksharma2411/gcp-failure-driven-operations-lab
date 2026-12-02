// Runs one scenario through one watcher, minute by minute, and records what
// people would have been told and when.
//
// ALERT_DELAY models everything after the watcher decides: writing the metric,
// Cloud Monitoring's evaluation and ingestion delay, and the notification
// reaching a person. It is an assumption (docs/MODEL.md), not a measurement.

import { LiquidityWatcher, type WatcherOptions } from "./watcher.ts";
import { LEVEL_NAMES, type Delivery, type FeedId, type Level, type Snapshot, type WatchConfig } from "./types.ts";

export const ALERT_DELAY = 120;

export interface Restart {
  at: number; // the watcher's state is lost at this time
  downtime: number; // seconds until the new instance evaluates again
  overlap: number; // the new instance re-reads deliveries that arrived up to this long before `at`
  rebuild: boolean; // rebuild state from the raw table (rows committed before `at`)
}

export interface Notification {
  at: number; // when a person is told
  kind: "LEVEL_UP" | "LEVEL_DOWN" | "STALE";
  level: (typeof LEVEL_NAMES)[number];
  feeds?: FeedId[];
}

export interface RunResult {
  snapshots: Snapshot[];
  notifications: Notification[];
  duplicatesDropped: number;
  conflicts: number;
}

export function run(
  cfg: WatchConfig,
  deliveries: Delivery[],
  opts: WatcherOptions,
  restart?: Restart,
): RunResult {
  let w = new LiquidityWatcher(cfg, opts);
  const snapshots: Snapshot[] = [];
  const notifications: Notification[] = [];
  let i = 0;
  let lastLevel: Level = 0;
  let lastStale = "";
  let dropped = 0;
  let conflicts = 0;
  let restarted = false;
  const end = cfg.close + 1800;
  for (let tick = cfg.open + cfg.tickSeconds; tick <= end; tick += cfg.tickSeconds) {
    if (restart && !restarted && tick >= restart.at) {
      dropped += w.duplicatesDropped;
      conflicts += w.conflicts;
      w = new LiquidityWatcher(cfg, opts);
      if (restart.rebuild) {
        // The raw table: every row committed before the failure, duplicates included.
        // A row read from the table is "seen" at its commit time, not its later arrival.
        for (const d of deliveries) if (d.commitTime < restart.at && isRawRow(d)) w.ingest({ ...d, arrivalTime: d.commitTime });
      }
      // Resume the subscription a little before the failure; dedup absorbs the overlap.
      i = 0;
      while (i < deliveries.length && deliveries[i].arrivalTime <= restart.at - restart.overlap) i++;
      restarted = true;
    }
    if (restart && restarted && tick < restart.at + restart.downtime) continue;
    while (i < deliveries.length && deliveries[i].arrivalTime <= tick) w.ingest(deliveries[i++]);
    const s = w.evaluate(tick);
    snapshots.push(s);
    if (s.level !== lastLevel) {
      notifications.push({ at: tick + ALERT_DELAY, kind: s.level > lastLevel ? "LEVEL_UP" : "LEVEL_DOWN", level: LEVEL_NAMES[s.level] });
      lastLevel = s.level;
    }
    const staleKey = s.stale.join(",");
    if (staleKey !== lastStale) {
      if (s.stale.length > 0) notifications.push({ at: tick + ALERT_DELAY, kind: "STALE", level: LEVEL_NAMES[s.level], feeds: s.stale });
      lastStale = staleKey;
    }
  }
  return { snapshots, notifications, duplicatesDropped: dropped + w.duplicatesDropped, conflicts: conflicts + w.conflicts };
}

/** Rows of the raw BigQuery table: originals and the duplicates written before the continuous query. */
export function isRawRow(d: Delivery): boolean {
  return d.cause === "original" || d.cause === "subscription-duplicate" || d.cause === "publish-retry";
}

/** First time a person is told the level is at least `level`, or null. */
export function firstNotified(r: RunResult, level: Level): number | null {
  const n = r.notifications.find((x) => x.kind === "LEVEL_UP" && LEVEL_NAMES.indexOf(x.level) >= level);
  return n ? n.at : null;
}
