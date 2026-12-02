// Shared shapes. Times are whole seconds since midnight of one synthetic
// business day. Amounts are whole US dollars. Nothing here is real.

export type Direction = "OUT" | "IN";
export type FeedId = "wire" | "instant" | "book";
export const FEEDS: readonly FeedId[] = ["wire", "instant", "book"] as const;

/** One payment as it really happened. The generator's ground truth. */
export interface TrueEvent {
  eventId: string; // assigned by the source system; stable across every retry
  account: string;
  direction: Direction;
  amount: number;
  eventTime: number; // when the payment happened at the source
  feed: FeedId;
}

/** Why a copy of an event exists. Only "original" is not a duplicate. */
export type CopyCause =
  | "original"
  | "subscription-duplicate" // Pub/Sub BigQuery subscription wrote the row twice (at-least-once)
  | "publish-retry" // the publisher retried; Pub/Sub saw two publishes, two message ids
  | "cq-reprocess" // continuous query reprocessed a range and exported rows again
  | "pull-redelivery"; // the watcher's pull subscription redelivered the same message

/** One copy of an event as it reaches the watcher. */
export interface Delivery {
  eventId: string;
  account: string;
  direction: Direction;
  amount: number;
  eventTime: number;
  feed: FeedId;
  commitTime: number; // row committed to the raw BigQuery table (_CHANGE_TIMESTAMP)
  arrivalTime: number; // message pulled by the watcher
  messageId: string; // id of the message on the watcher's topic
  cause: CopyCause;
}

/** Levels. Up is immediate; down is slow (see watcher.ts). */
export type Level = 0 | 1 | 2 | 3;
export const LEVEL_NAMES = ["NORMAL", "WATCH", "ALERT", "ESCALATE"] as const;
export type LevelName = (typeof LEVEL_NAMES)[number];

/**
 * Thresholds, as fractions of the liquidity available at the start of the day.
 * Each number is a judgement, not a standard. They belong in a reviewed config.
 */
export interface Thresholds {
  watchOut60: number;
  alertOut60: number;
  escalateOut60: number;
  watchPosition: number; // position at or below this fraction of opening liquidity
  alertPosition: number;
  escalatePosition: number;
  concentrationShare: number; // top-10 accounts' share of 60-minute outflow
  concentrationMinOut60: number; // ...only when 60-minute outflow is at least this
  escalateRunwayMinutes: number; // position / net outflow per minute over 15 minutes
  downAfterTicks: number; // consecutive ticks below the current level before stepping down
}

export interface WatchConfig {
  available: number; // liquidity available at the start of the day, in dollars
  open: number;
  close: number;
  tickSeconds: number;
  thresholds: Thresholds;
  staleAfter: Record<FeedId, number>; // a feed silent longer than this (seconds) is stale
}

/** What the watcher (or a baseline) reports at one tick. */
export interface Snapshot {
  tick: number;
  out60: number;
  out15: number;
  in15: number;
  cumOut: number;
  cumIn: number;
  position: number;
  top10Share60: number; // 0..1, rounded to 4 places
  runwayMinutes: number | null;
  rawLevel: Level;
  level: Level;
  stale: FeedId[];
  reasons: string[];
}
