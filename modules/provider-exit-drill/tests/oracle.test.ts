// The provider-loss day. It shares no code with the gate (sim.test.ts checks the
// imports) and reads the whole world, including what no drill saw.

import { test } from "node:test";
import assert from "node:assert/strict";
import { runAll, runMutations } from "../src/analysis.ts";
import { evaluate } from "../src/gate.ts";
import { failures, providerLossDay } from "../src/oracle.ts";
import { scenario } from "../src/scenarios.ts";
import type { Check } from "../src/types.ts";

const runs = runAll();

test("oracle: the gate never says PASS where the provider-loss day fails", () => {
  for (const r of runs) {
    if (r.gate.verdict === "PASS") assert.deepEqual(r.oracleFailures, [], r.scenario.id);
  }
});

const BROKEN: Record<string, string[]> = {
  C0: [], N1: [], D1: [],
  P0: ["AUTH/stressed"],
  P1: [], P2: [],
  P3: ["PAY/orderly", "PAY/stressed"],
  P4: ["AML/orderly", "AML/stressed"],
  P5: ["PAY/orderly", "PAY/stressed"],
  P6: ["AML/orderly", "AML/stressed"],
  P7: ["AUTH/orderly", "AUTH/stressed"],
  E1: [],
  S1: ["PAY/stressed"],
  S2: ["AML/stressed"],
  S3: ["AML/stressed"],
  R1: [],
};

for (const [id, want] of Object.entries(BROKEN)) {
  test(`oracle: ${id} fails exactly ${want.join(", ") || "nothing"}`, () => {
    const r = runs.find((x) => x.scenario.id === id);
    assert.deepEqual(r?.oracleFailures, want);
  });
}

test("oracle: four refusals are unproven, not broken (P1, P2, E1, R1)", () => {
  const over = runs.filter((r) => r.gate.verdict === "FAIL" && r.oracleFailures.length === 0).map((r) => r.scenario.id);
  assert.deepEqual(over, ["P1", "P2", "E1", "R1"]);
});

test("oracle has teeth: with the inventory-coverage check removed, P3 passes the gate and the oracle catches it", () => {
  const p3 = scenario("P3");
  assert.ok(p3);
  assert.equal(evaluate(p3, undefined, new Set<Check>(["RESOURCE_NOT_EXERCISED"])).verdict, "PASS");
  assert.deepEqual(failures(providerLossDay(p3.world, p3.plans)), ["PAY/orderly", "PAY/stressed"]);
});

test("oracle has teeth: it catches 8 of the 12 mutations; 3 are policy checks it cannot see, 1 changes no verdict", () => {
  const m = runMutations(runs);
  const caught = m.filter((x) => x.caughtByOracle.length > 0).map((x) => x.check);
  assert.equal(caught.length, 8);
  const blind = m.filter((x) => x.turnsGreen.length > 0 && x.caughtByOracle.length === 0).map((x) => x.check);
  assert.deepEqual(blind, ["DRILL_STALE", "ESTATE_CHANGED", "REGISTER_GAP"]);
});

test("oracle has teeth: delete every copy outside the provider and every stressed exit fails", () => {
  const c0 = scenario("C0");
  assert.ok(c0);
  const w = structuredClone(c0.world);
  w.copies = [];
  assert.deepEqual(failures(providerLossDay(w, c0.plans)), ["PAY/stressed", "AML/stressed", "AUTH/stressed"]);
});

test("oracle: a resource the plan forgot is found late, and that is what breaks the budget (P3)", () => {
  const p3 = runs.find((x) => x.scenario.id === "P3");
  const v = p3?.oracle.find((o) => o.functionId === "PAY" && o.mode === "orderly");
  assert.equal(v?.elapsedDays, 64);
  assert.equal(v?.budgetDays, 60);
});
