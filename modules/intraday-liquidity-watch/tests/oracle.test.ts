// The oracle must have teeth: it must catch a watcher that is wrong by one
// dollar, and it must not share the watcher's arithmetic.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { known, oracleLevel, truth } from "../src/oracle.ts";
import { built } from "../src/scenarios.ts";
import { run } from "../src/sim.ts";
import { DESIGN, LiquidityWatcher } from "../src/watcher.ts";

const here = dirname(fileURLToPath(import.meta.url));

test("the oracle imports nothing from the watcher, the simulator or the baselines", () => {
  const src = readFileSync(join(here, "..", "src", "oracle.ts"), "utf8");
  for (const f of ["watcher", "sim", "baselines", "verdict", "world"]) {
    assert.ok(!new RegExp(`from "\\./${f}\\.ts"`).test(src), f);
  }
});

test("one extra $1 duplicate with a new event id makes the exactness check fail", () => {
  const b = built("C0");
  const kn = known(b.events, b.deliveries, b.config);
  const first = b.deliveries[0];
  const extra = { ...first, eventId: "FAKE-1", amount: 1, messageId: "fake" };
  const r = run(b.config, [extra, ...b.deliveries].sort((x, y) => x.arrivalTime - y.arrivalTime), DESIGN);
  const differs = r.snapshots.some((s, i) => s.cumOut + s.cumIn !== kn[i].cumOut + kn[i].cumIn);
  assert.ok(differs);
});

test("known() lags truth() only by delivery: at end of day they agree", () => {
  const b = built("L1");
  const tr = truth(b.events, b.config).at(-1);
  const kn = known(b.events, b.deliveries, b.config).at(-1);
  assert.ok(tr && kn);
  assert.equal(kn.cumOut, tr.cumOut);
  assert.equal(kn.cumIn, tr.cumIn);
});

test("known() is behind truth() while the wire file has not landed", () => {
  const b = built("L1");
  const t = 11 * 3600 + 15 * 60;
  const tr = truth(b.events, b.config).find((m) => m.tick === t);
  const kn = known(b.events, b.deliveries, b.config).find((m) => m.tick === t);
  assert.ok(tr && kn && kn.out60 < tr.out60);
});

test("the oracle's level rule agrees with the watcher's on single hand-made states", () => {
  const cfg = built("C0").config;
  const a = cfg.available;
  const cases = [
    { out60: 0.03 * a, position: 0.9 * a, top10Share60: 0.2, runwayMinutes: null, expect: 0 },
    { out60: 0.05 * a, position: 0.9 * a, top10Share60: 0.2, runwayMinutes: null, expect: 1 },
    { out60: 0.06 * a, position: 0.9 * a, top10Share60: 0.6, runwayMinutes: null, expect: 2 },
    { out60: 0.02 * a, position: 0.6 * a, top10Share60: 0.2, runwayMinutes: null, expect: 2 },
    { out60: 0.02 * a, position: 0.9 * a, top10Share60: 0.2, runwayMinutes: 100, expect: 3 },
  ];
  for (const c of cases) {
    const m = { tick: 0, out15: 0, in15: 0, cumOut: 0, cumIn: 0, ...c };
    assert.equal(oracleLevel(m, cfg.thresholds, a), c.expect, JSON.stringify(c));
  }
  // The watcher reaches the same level for the concentration case, from real deliveries.
  const w = new LiquidityWatcher({ ...cfg, staleAfter: { wire: 1e9, instant: 1e9, book: 1e9 } }, DESIGN);
  w.ingest({ eventId: "x", account: "A", direction: "OUT", amount: 0.06 * a, eventTime: 36000, feed: "wire", commitTime: 36005, arrivalTime: 36010, messageId: "m", cause: "original" });
  assert.equal(w.evaluate(36060).level, 2);
});
