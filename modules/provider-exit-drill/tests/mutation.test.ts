// Mutations: switch each of the twelve checks off in turn. Each must turn an
// exact, named set of must-refuse scenarios green and leave the must-pass
// scenarios green. A check whose removal changes nothing is not tested by
// anything - one of the twelve is in that position, and the test says so.

import { test } from "node:test";
import assert from "node:assert/strict";
import { runAll, runMutations } from "../src/analysis.ts";
import { evaluate } from "../src/gate.ts";
import { scenario } from "../src/scenarios.ts";
import type { Check } from "../src/types.ts";
import { CHECKS } from "../src/types.ts";

const runs = runAll();
const muts = runMutations(runs);

const TURNS_GREEN: Record<Check, string[]> = {
  NO_PLAN: [],
  NO_DRILL: ["P1", "S3"],
  DRILL_STALE: ["P2"],
  ESTATE_CHANGED: ["E1"],
  RESOURCE_NOT_EXERCISED: ["P3"],
  DRILL_UNDERSCALED: ["P4"],
  DRILL_INCOMPLETE: ["P7"],
  INTEGRITY_MISMATCH: ["P6"],
  OVER_BUDGET: ["P5"],
  STRESSED_USED_PROVIDER: ["S1"],
  KEY_HELD_BY_PROVIDER: ["S2"],
  REGISTER_GAP: ["R1"],
};

for (const check of CHECKS) {
  test(`mutation: ${check} off turns exactly ${TURNS_GREEN[check].join(", ") || "nothing"} green`, () => {
    const m = muts.find((x) => x.check === check);
    assert.deepEqual(m?.turnsGreen, TURNS_GREEN[check]);
    assert.equal(m?.cleanStillPass, true);
  });
}

test("mutation guard: every check but NO_PLAN is load-bearing on its own", () => {
  const idle = muts.filter((m) => m.turnsGreen.length === 0).map((m) => m.check);
  assert.deepEqual(idle, ["NO_PLAN"]);
});

test("mutation guard: NO_PLAN off still changes P0 - NO_DRILL takes over, so the check is redundant, not dead", () => {
  const p0 = scenario("P0");
  assert.ok(p0);
  const off = evaluate(p0, undefined, new Set<Check>(["NO_PLAN"])).findings.map((f) => f.check);
  assert.deepEqual(off, ["NO_DRILL", "NO_DRILL"]);
});

test("mutation guard: with nothing switched off, every scenario gets its expected verdict", () => {
  for (const r of runs) assert.equal(r.gate.verdict, r.scenario.mustRefuse ? "FAIL" : "PASS", r.scenario.id);
});

test("mutation guard: switching ALL checks off passes everything (the harness can see a dead gate)", () => {
  const all = new Set<Check>(CHECKS);
  for (const r of runs) assert.equal(evaluate(r.scenario, undefined, all).verdict, "PASS", r.scenario.id);
});
