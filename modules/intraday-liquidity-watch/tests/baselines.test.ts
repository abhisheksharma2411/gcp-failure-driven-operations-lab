// Negative controls: the two baselines must fail where the article says they
// fail. If they passed, the comparison would prove nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { BASELINE_OPTIONS } from "../src/baselines.ts";
import { built } from "../src/scenarios.ts";
import { run } from "../src/sim.ts";
import { truthOf } from "../src/verdict.ts";

const maxLevel = (id: "D1" | "S3" | "C0", b: "B1" | "B2"): number => {
  const x = built(id);
  return Math.max(...run(x.config, x.deliveries, BASELINE_OPTIONS[b]).snapshots.map((s) => s.level));
};

test("B1 and B2 both page ALERT on the calm day with heavy duplicates (D1)", () => {
  assert.equal(maxLevel("D1", "B1"), 2);
  assert.equal(maxLevel("D1", "B2"), 2);
});

test("B1 and B2 stay NORMAL on the calm day with light duplicates (C0): the baselines are not alarm machines", () => {
  assert.equal(maxLevel("C0", "B1"), 0);
  assert.equal(maxLevel("C0", "B2"), 0);
});

test("on S3, summing rows reports a peak 60-minute outflow far above the truth", () => {
  const x = built("S3");
  const truePeak = Math.max(...truthOf("S3").map((m) => m.out60));
  const b1Peak = Math.max(...run(x.config, x.deliveries, BASELINE_OPTIONS.B1).snapshots.map((s) => s.out60));
  assert.ok(b1Peak > truePeak * 1.5, `${b1Peak} vs ${truePeak}`);
});

test("exactly-once on the last hop removes only pull redeliveries: B2 still over-counts in every scenario with duplicates", () => {
  for (const id of ["C0", "D1", "S3"] as const) {
    const x = built(id);
    const r = run(x.config, x.deliveries, BASELINE_OPTIONS.B2);
    const last = r.snapshots.at(-1);
    const truthLast = truthOf(id).at(-1);
    assert.ok(last && truthLast && last.cumOut > truthLast.cumOut, id);
    const pull = x.deliveries.filter((d) => d.cause === "pull-redelivery").length;
    assert.equal(r.duplicatesDropped, pull, id);
  }
});
