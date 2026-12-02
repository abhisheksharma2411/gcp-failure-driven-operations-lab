// Unit tests of the watcher's three rules, on hand-made deliveries.

import { test } from "node:test";
import assert from "node:assert/strict";
import { EXAMPLE_CONFIG, exampleDeliveries, exampleTotals } from "../src/example.ts";
import { DESIGN, LiquidityWatcher } from "../src/watcher.ts";
import type { Delivery } from "../src/types.ts";

const M = 1_000_000;
const cfg = EXAMPLE_CONFIG;

function d(over: Partial<Delivery>): Delivery {
  return {
    eventId: "E1",
    account: "ACCT-1",
    direction: "OUT",
    amount: M,
    eventTime: 9 * 3600,
    feed: "wire",
    commitTime: 9 * 3600 + 5,
    arrivalTime: 9 * 3600 + 15,
    messageId: "m1",
    cause: "original",
    ...over,
  };
}

test("worked example: truth $7m; summing rows $14m; message-id dedup $13.5m; event-id dedup $7m", () => {
  assert.deepEqual(exampleTotals(), { truth: 7 * M, B1: 14 * M, B2: 13.5 * M, design: 7 * M });
  assert.equal(exampleDeliveries().length, 8);
});

test("a copy with the same event id but a new message id is dropped", () => {
  const w = new LiquidityWatcher(cfg, DESIGN);
  assert.equal(w.ingest(d({})), true);
  assert.equal(w.ingest(d({ messageId: "m2", cause: "publish-retry" })), false);
  assert.equal(w.evaluate(10 * 3600).cumOut, M);
  assert.equal(w.duplicatesDropped, 1);
  assert.equal(w.conflicts, 0);
});

test("a copy with the same event id and a different amount is a conflict: counted once, at the first amount, and flagged", () => {
  const w = new LiquidityWatcher(cfg, DESIGN);
  w.ingest(d({}));
  w.ingest(d({ amount: 5 * M, messageId: "m9" }));
  assert.equal(w.evaluate(10 * 3600).cumOut, M);
  assert.equal(w.conflicts, 1);
});

test("a late payment lands in the minute it happened, not the minute it arrived", () => {
  const w = new LiquidityWatcher(cfg, DESIGN);
  // Happened at 09:00, arrived at 09:50.
  w.ingest(d({ commitTime: 9 * 3600 + 3000, arrivalTime: 9 * 3600 + 3010 }));
  const s = w.evaluate(9 * 3600 + 3060); // 09:51
  assert.equal(s.out60, M);
  assert.equal(s.out15, 0);
  const late = new LiquidityWatcher(cfg, { ...DESIGN, timeBase: "commit" });
  late.ingest(d({ commitTime: 9 * 3600 + 3000, arrivalTime: 9 * 3600 + 3010 }));
  assert.equal(late.evaluate(9 * 3600 + 3060).out15, M);
});

test("windows are half-open: [t - 60 min, t)", () => {
  const w = new LiquidityWatcher(cfg, DESIGN);
  w.ingest(d({ eventId: "a", eventTime: 9 * 3600 }));
  w.ingest(d({ eventId: "b", eventTime: 10 * 3600 - 1, commitTime: 10 * 3600 + 1, arrivalTime: 10 * 3600 + 2 }));
  assert.equal(w.evaluate(10 * 3600 + 60).out60, M); // a has left the window; b is in
});

test("a feed silent for longer than its allowance is reported stale, and the level is held while it is", () => {
  const w = new LiquidityWatcher(cfg, DESIGN);
  const t0 = 10 * 3600;
  // A burst big enough for WATCH: 4% of $8bn = $320m.
  w.ingest(d({ amount: 330 * M, eventTime: t0 - 30, commitTime: t0 - 20, arrivalTime: t0 - 10 }));
  // The other two feeds keep talking until the end of the test.
  for (const f of ["instant", "book"] as const) w.ingest(d({ eventId: `x-${f}`, feed: f, amount: 1, arrivalTime: t0 + 3600 }));
  assert.equal(w.evaluate(t0).level, 1);
  // 61 minutes later the burst has left the window; the wire feed has been silent since t0.
  const s = w.evaluate(t0 + 3660);
  assert.deepEqual(s.stale, ["wire"]);
  assert.equal(s.rawLevel, 0);
  assert.equal(s.level, 1, "level held while a feed is stale");
});

test("up is immediate; down takes downAfterTicks consecutive ticks below", () => {
  const w = new LiquidityWatcher({ ...cfg, staleAfter: { wire: 99_999, instant: 99_999, book: 99_999 } }, DESIGN);
  const t0 = 10 * 3600;
  w.ingest(d({ amount: 330 * M, eventTime: t0 - 30, commitTime: t0 - 20, arrivalTime: t0 - 10 }));
  assert.equal(w.evaluate(t0).level, 1);
  let t = t0 + 3600;
  for (let k = 1; k < cfg.thresholds.downAfterTicks; k++) {
    t += 60;
    assert.equal(w.evaluate(t).level, 1, `tick ${k}`);
  }
  assert.equal(w.evaluate(t + 60).level, 0);
});

test("concentration: ALERT when the top ten accounts make at least half of a 60-minute outflow of at least 5%", () => {
  const w = new LiquidityWatcher(cfg, DESIGN);
  const t0 = 10 * 3600;
  w.ingest(d({ eventId: "big", amount: 420 * M, eventTime: t0 - 60, commitTime: t0 - 50, arrivalTime: t0 - 40 }));
  const s = w.evaluate(t0);
  assert.equal(s.top10Share60, 1);
  assert.equal(s.level, 2);
  assert.ok(s.reasons.includes("concentration"));
  const off = new LiquidityWatcher(cfg, { ...DESIGN, concentrationRule: false });
  off.ingest(d({ eventId: "big", amount: 420 * M, eventTime: t0 - 60, commitTime: t0 - 50, arrivalTime: t0 - 40 }));
  assert.equal(off.evaluate(t0).level, 1);
});

test("position and runway: a falling position raises the level even when no hour is large", () => {
  const w = new LiquidityWatcher(cfg, DESIGN);
  // $1.7bn left between 07:00 and 07:59; evaluated at 10:00, outside every window.
  for (let k = 0; k < 17; k++) {
    w.ingest(d({ eventId: `p${k}`, amount: 100 * M, eventTime: 7 * 3600 + k * 200, commitTime: 7 * 3600 + k * 200 + 5, arrivalTime: 7 * 3600 + k * 200 + 9 }));
  }
  const s = w.evaluate(10 * 3600);
  assert.equal(s.out60, 0);
  assert.equal(s.position, 6_300 * M);
  assert.equal(s.level, 1); // 78.75% <= 80%
});
