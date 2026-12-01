// Every scenario's verdict and its exact findings, plus the three rules the gate
// stands on: coverage from the inventory, time from the step log, and nothing
// from the provider in a stressed path.

import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../src/gate.ts";
import { scenario } from "../src/scenarios.ts";
import type { Scenario } from "../src/types.ts";
import { DEFAULT_POLICY } from "../src/types.ts";

const must = (id: string): Scenario => {
  const s = scenario(id);
  assert.ok(s, `scenario ${id} exists`);
  return s;
};
const codes = (id: string): string[] =>
  evaluate(must(id)).findings.map((f) => `${f.check} ${f.functionId}${f.mode ? "/" + f.mode : ""}`).sort();

const EXPECTED: Record<string, string[]> = {
  C0: [],
  N1: [],
  D1: [],
  P0: ["NO_PLAN AUTH"],
  P1: ["NO_DRILL AML/orderly", "NO_DRILL AML/stressed"],
  P2: ["DRILL_STALE AUTH/orderly", "DRILL_STALE AUTH/stressed"],
  P3: ["RESOURCE_NOT_EXERCISED PAY/orderly", "RESOURCE_NOT_EXERCISED PAY/stressed"],
  P4: [
    "DRILL_UNDERSCALED AML/orderly", "DRILL_UNDERSCALED AML/orderly",
    "DRILL_UNDERSCALED AML/stressed", "DRILL_UNDERSCALED AML/stressed",
  ],
  P5: ["OVER_BUDGET PAY/orderly", "OVER_BUDGET PAY/stressed"],
  P6: ["INTEGRITY_MISMATCH AML/orderly", "INTEGRITY_MISMATCH AML/stressed"],
  P7: ["DRILL_INCOMPLETE AUTH/orderly", "DRILL_INCOMPLETE AUTH/stressed"],
  E1: ["ESTATE_CHANGED PAY/orderly", "ESTATE_CHANGED PAY/stressed"],
  S1: ["STRESSED_USED_PROVIDER PAY/stressed"],
  S2: ["KEY_HELD_BY_PROVIDER AML/stressed"],
  S3: ["NO_DRILL AML/stressed"],
  R1: ["REGISTER_GAP PAY"],
};

for (const [id, want] of Object.entries(EXPECTED)) {
  test(`gate: ${id} has exactly the expected findings`, () => {
    assert.deepEqual(codes(id), [...want].sort());
    assert.equal(evaluate(must(id)).verdict, want.length === 0 ? "PASS" : "FAIL");
  });
}

test("gate: coverage comes from the inventory, not the plan's own list (P3)", () => {
  const sc = must("P3");
  // Both drills cover everything the plan names...
  for (const d of sc.drills.filter((x) => x.functionId === "PAY")) {
    const plan = sc.plans.find((p) => p.functionId === "PAY");
    assert.ok(plan?.resources.every((r) => r in d.movedGiB));
  }
  // ...and the gate still refuses, because the inventory has one more.
  assert.equal(evaluate(sc).verdict, "FAIL");
});

test("gate: elapsed time comes from the step log, not the drill report (P5 with an edited report)", () => {
  const sc = structuredClone(must("P5"));
  for (const d of sc.drills) d.reportedElapsedDays = 10;
  assert.ok(evaluate(sc).findings.some((f) => f.check === "OVER_BUDGET"));
});

test("gate: an edited report does not hide an incomplete drill either (P7)", () => {
  const sc = structuredClone(must("P7"));
  for (const d of sc.drills) d.reportSays = "PASS";
  assert.ok(evaluate(sc).findings.some((f) => f.check === "DRILL_INCOMPLETE"));
});

test("gate: with only the orderly mode required, the three stressed plants pass", () => {
  // This is what the stressed requirement buys: drop it and S1-S3 look fine.
  const orderlyOnly = { ...DEFAULT_POLICY, modes: ["orderly" as const] };
  for (const id of ["S1", "S2", "S3"]) assert.equal(evaluate(must(id), orderlyOnly).verdict, "PASS", id);
});

test("gate: non-critical functions are not required to have a tested exit (N1)", () => {
  const sc = must("N1");
  assert.ok(!sc.plans.some((p) => p.functionId === "MKT"));
  assert.equal(evaluate(sc).verdict, "PASS");
});

test("gate: a drill exactly at the review limit counts; one day older does not", () => {
  const sc = structuredClone(must("C0"));
  for (const d of sc.drills) d.day = sc.today - DEFAULT_POLICY.reviewPeriodDays;
  assert.equal(evaluate(sc).verdict, "PASS");
  for (const d of sc.drills) d.day -= 1;
  assert.ok(evaluate(sc).findings.every((f) => f.check === "DRILL_STALE"));
});

test("gate: the newest drill per mode is the one judged", () => {
  const sc = structuredClone(must("P2"));
  const fresh = structuredClone(must("C0")).drills.filter((d) => d.functionId === "AUTH");
  sc.drills.push(...fresh);
  assert.equal(evaluate(sc).verdict, "PASS");
});

test("gate: every critical function has a status for both modes", () => {
  const r = evaluate(must("C0"));
  assert.equal(r.paths.length, 6);
  assert.ok(r.paths.every((p) => p.status === "TESTED"));
});
