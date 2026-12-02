// Every scenario through the design, checked against the oracle. The headline
// claims of the article are pinned here as named tests.

import { test } from "node:test";
import assert from "node:assert/strict";
import { DETECT_WITHIN, SCENARIOS } from "../src/scenarios.ts";
import { verdict } from "../src/verdict.ts";

for (const s of SCENARIOS) {
  test(`${s.id} ${s.title}: every expectation holds`, () => {
    const v = verdict(s.id);
    const failed = v.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`);
    assert.deepEqual(failed, []);
  });
}

test("claim: a surge is told to a person within 5 minutes of the true crossing, at every level, with or without duplicates and across a restart", () => {
  for (const id of ["S1", "S3", "R1"] as const) {
    const v = verdict(id);
    for (const l of [1, 2, 3] as const) {
      const lag = v.lags[l];
      assert.ok(lag !== null && lag !== undefined && lag >= 0 && lag <= DETECT_WITHIN, `${id} level ${l}: ${lag}`);
    }
  }
  const s2 = verdict("S2");
  assert.ok((s2.lags[2] ?? Infinity) <= DETECT_WITHIN);
});

test("claim: duplicates do not inflate the totals - over-count is exactly zero at every tick, in every scenario", () => {
  for (const s of SCENARIOS) {
    const v = verdict(s.id);
    const c = v.checks.find((x) => x.name === "exactTotals");
    assert.ok(c?.pass, s.id);
  }
  assert.ok(verdict("S3").run.duplicatesDropped > 5000);
});

test("claim: on a calm day with heavy duplicates the design never leaves NORMAL", () => {
  const v = verdict("D1");
  assert.equal(Math.max(...v.run.snapshots.map((x) => x.level)), 0);
  assert.equal(v.run.notifications.length, 0);
});

test("limit: a feed that lands as a file every 20 minutes delays detection by up to 20 minutes", () => {
  const lag = verdict("L1").lags[1];
  assert.ok(lag !== null && lag !== undefined && lag > DETECT_WITHIN && lag <= 1200 + DETECT_WITHIN, String(lag));
});

test("limit: during an outage the watcher cannot see the run; it says STALE instead of looking calm", () => {
  const v = verdict("F1");
  const stale = v.run.notifications.find((n) => n.kind === "STALE");
  assert.ok(stale && stale.at <= 11 * 3600 + 20 * 60 + 480);
  const lag = v.lags[3];
  assert.ok(lag !== null && lag !== undefined && lag > DETECT_WITHIN);
  // The level is never lowered while the outage lasts.
  const during = v.run.snapshots.filter((x) => x.tick >= 11 * 3600 + 20 * 60 && x.tick < 12 * 3600);
  for (let i = 1; i < during.length; i++) assert.ok(during[i].level >= during[i - 1].level);
});

test("the restart costs two minutes of evaluation and nothing in the numbers", () => {
  const r1 = verdict("R1");
  const s3 = verdict("S3");
  const after = r1.run.snapshots.filter((x) => x.tick >= 11 * 3600 + 52 * 60);
  const same = s3.run.snapshots.filter((x) => x.tick >= 11 * 3600 + 52 * 60);
  assert.equal(after.length, same.length);
  for (let i = 0; i < after.length; i++) {
    assert.equal(after[i].cumOut, same[i].cumOut);
    assert.equal(after[i].out60, same[i].out60);
  }
  assert.equal(s3.run.snapshots.length - r1.run.snapshots.length, 2);
});
