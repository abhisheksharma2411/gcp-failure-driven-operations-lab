// Two baselines. Neither is a straw man; each is a design a team could ship.
//
//   B1 "sum the rows": add every row by its commit minute. This is what a
//      continuous query's TUMBLE window over the raw table computes. TUMBLE only
//      accepts _CHANGE_TIMESTAMP (commit time), and DISTINCT is not supported
//      inside a windowed aggregation, so the query cannot drop a duplicate row.
//   B2 "exactly-once on the last hop": dedup on the Pub/Sub message id the
//      watcher receives, which is what exactly-once delivery and Dataflow's
//      Pub/Sub source dedup key on. Event time, otherwise like the design.
//
// Neither has the staleness check; both keep the design's thresholds and
// hysteresis, so the comparison isolates counting.

import { DESIGN, type WatcherOptions } from "./watcher.ts";

export const BASELINES = ["B1", "B2"] as const;
export type BaselineId = (typeof BASELINES)[number];

export const BASELINE_OPTIONS: Record<BaselineId, WatcherOptions> = {
  B1: { ...DESIGN, dedupKey: "none", timeBase: "commit", staleCheck: false },
  B2: { ...DESIGN, dedupKey: "message-id", timeBase: "event", staleCheck: false },
};

export const BASELINE_NAMES: Record<BaselineId, string> = {
  B1: "sum the rows (commit-time window, no dedup)",
  B2: "exactly-once on the last hop (dedup on message id)",
};
