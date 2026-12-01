// Mutation tests. The scenarios all passed on the first run, which proves little
// when one author writes the gate and its expectations. So each check is broken
// in turn, and SPECIFIC named scenarios must go red. A check whose removal
// reddens nothing is a check no scenario depends on.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MUTATIONS, evaluate, signature, type Mutation } from "../src/gate.ts";
import { SCENARIOS, type ScenarioId } from "../src/scenarios.ts";

function reddened(m: Mutation): ScenarioId[] {
  return SCENARIOS.filter((s) => {
    const input = s.build();
    const base = evaluate(input);
    const mut = evaluate(input, m);
    return mut.verdict !== s.truth.expectedVerdict || JSON.stringify(signature(mut)) !== JSON.stringify(signature(base));
  }).map((s) => s.id);
}

const EXPECTED: Record<Mutation, ScenarioId[]> = {
  "no-site-check": ["T1", "T2", "T4"],
  "declared-scope": ["T4"],
  "no-share-check": ["T3"],
  "no-cross-site-check": ["T1", "T2", "T3", "T4", "T5"],
  "no-digest-check": ["F1"],
  "no-age-check": ["F2"],
  "trust-intent": ["P1"],
  "no-participant-check": ["P2"],
  "ignore-caveats": ["K1"],
  "no-recon-compare": ["D1"],
  "no-waivers": ["T2", "R2"],
  "missing-is-met": ["R1", "R2", "M1"],
};

for (const m of MUTATIONS) {
  test(`mutation ${m}: reddens exactly ${EXPECTED[m].join(", ")}`, () => {
    assert.deepEqual(reddened(m), EXPECTED[m]);
  });
}

test("mutation guard: no mutation reddens the clean pack", () => {
  for (const m of MUTATIONS) assert.ok(!reddened(m).includes("C0"), m);
});

test("mutation guard: every mutation is targeted - it reddens something, and fewer than half the scenarios", () => {
  for (const m of MUTATIONS) {
    const n = reddened(m).length;
    assert.ok(n > 0 && n < SCENARIOS.length / 2, `${m} reddened ${n}`);
  }
});

test("mutation guard: every scenario except the clean pack is reddened by at least one mutation", () => {
  const covered = new Set(Object.values(EXPECTED).flat());
  for (const s of SCENARIOS.filter((x) => x.id !== "C0")) assert.ok(covered.has(s.id), s.id);
});
