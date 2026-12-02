// The small worked example in the article: four payments, eight copies, three
// ways of counting. Built from Delivery records and run through the real
// watcher, so the numbers in the article come from code that is tested.

import { BASELINE_OPTIONS } from "./baselines.ts";
import { DESIGN, LiquidityWatcher, type WatcherOptions } from "./watcher.ts";
import type { CopyCause, Delivery, WatchConfig } from "./types.ts";

const M = 1_000_000;
const T = 10 * 3600 + 120; // 10:02:00

export const EXAMPLE_PAYMENTS = [
  { eventId: "P-1", amount: 2 * M },
  { eventId: "P-2", amount: M / 2 },
  { eventId: "P-3", amount: (3 * M) / 2 },
  { eventId: "P-4", amount: 3 * M },
] as const;

type Copy = { eventId: string; messageId: string; cause: CopyCause; commitOffset: number };

export const EXAMPLE_COPIES: Copy[] = [
  { eventId: "P-1", messageId: "m1", cause: "original", commitOffset: 4 },
  { eventId: "P-2", messageId: "m2", cause: "original", commitOffset: 5 },
  { eventId: "P-3", messageId: "m3", cause: "original", commitOffset: 6 },
  { eventId: "P-4", messageId: "m4", cause: "original", commitOffset: 7 },
  { eventId: "P-2", messageId: "m2", cause: "pull-redelivery", commitOffset: 5 },
  { eventId: "P-3", messageId: "m5", cause: "publish-retry", commitOffset: 9 },
  { eventId: "P-1", messageId: "m6", cause: "cq-reprocess", commitOffset: 4 },
  { eventId: "P-4", messageId: "m7", cause: "cq-reprocess", commitOffset: 7 },
];

export const EXAMPLE_CONFIG: WatchConfig = {
  available: 8_000 * M,
  open: 7 * 3600,
  close: 18 * 3600,
  tickSeconds: 60,
  thresholds: {
    watchOut60: 0.04,
    alertOut60: 0.08,
    escalateOut60: 0.15,
    watchPosition: 0.8,
    alertPosition: 0.65,
    escalatePosition: 0.5,
    concentrationShare: 0.5,
    concentrationMinOut60: 0.05,
    escalateRunwayMinutes: 180,
    downAfterTicks: 15,
  },
  staleAfter: { wire: 300, instant: 300, book: 300 },
};

export function exampleDeliveries(): Delivery[] {
  return EXAMPLE_COPIES.map((c, i) => {
    const p = EXAMPLE_PAYMENTS.find((x) => x.eventId === c.eventId);
    if (!p) throw new Error(c.eventId);
    return {
      eventId: c.eventId,
      account: `ACCT-${c.eventId}`,
      direction: "OUT",
      amount: p.amount,
      eventTime: T,
      feed: "wire",
      commitTime: T + c.commitOffset,
      arrivalTime: T + 20 + i,
      messageId: c.messageId,
      cause: c.cause,
    };
  });
}

/** Total outflow each way of counting reports after all eight copies arrive. */
export function exampleTotals(): { truth: number; B1: number; B2: number; design: number } {
  const count = (o: WatcherOptions): number => {
    const w = new LiquidityWatcher(EXAMPLE_CONFIG, o);
    for (const d of exampleDeliveries()) w.ingest(d);
    return w.evaluate(T + 600).cumOut;
  };
  return {
    truth: EXAMPLE_PAYMENTS.reduce((s, p) => s + p.amount, 0),
    B1: count(BASELINE_OPTIONS.B1),
    B2: count(BASELINE_OPTIONS.B2),
    design: count(DESIGN),
  };
}
