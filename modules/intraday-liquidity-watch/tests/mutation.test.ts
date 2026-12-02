// Mutation tests. Each rule of the design is removed in turn, and SPECIFIC
// named scenarios must go red on SPECIFIC checks. A rule whose removal reddens
// nothing is a rule no scenario depends on.

import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENARIOS, type ScenarioId } from "../src/scenarios.ts";
import { MUTATIONS, verdict, type CheckName, type Mutation } from "../src/verdict.ts";

function reddened(m: Mutation): string[] {
  return SCENARIOS.flatMap((s) => {
    const v = verdict(s.id, m);
    return v.pass ? [] : [`${s.id}:${v.checks.filter((c) => !c.pass).map((c) => c.name).join("+")}`];
  });
}

const ALL: ScenarioId[] = SCENARIOS.map((s) => s.id);
const each = (ids: ScenarioId[], checks: CheckName[], extra: Partial<Record<ScenarioId, CheckName[]>> = {}): string[] =>
  ids.map((id) => `${id}:${[...checks, ...(extra[id] ?? [])].join("+")}`);

const EXPECTED: Record<Mutation, string[]> = {
  // Any duplicate changes the totals, so removing dedup reddens everything; on D1 it also pages.
  "no-dedup": each(ALL, ["exactTotals", "exactWindows"], { D1: ["maxLevel"] }),
  // Dedup on message id misses publish retries and reprocessing.
  "message-id-dedup": each(ALL, ["exactTotals", "exactWindows"], { D1: ["maxLevel"] }),
  // Commit-time windows measure a different quantity whenever there is any delay.
  "commit-time": each(ALL, ["exactWindows"]),
  "no-concentration": each(["S1", "S2", "S3", "R1"], ["detect"]),
  "no-position": each(["S4"], ["detect"]),
  "no-stale": each(["F1"], ["stale"]),
  "no-hysteresis": each(["O1"], ["levelChanges"]),
  "no-rebuild": each(["R1"], ["exactTotals", "exactWindows"]),
};

for (const m of MUTATIONS) {
  test(`mutation ${m}: reddens exactly ${EXPECTED[m].join(", ")}`, () => {
    assert.deepEqual(reddened(m), EXPECTED[m]);
  });
}

test("mutation guard: the unmutated design passes every scenario", () => {
  for (const s of SCENARIOS) assert.ok(verdict(s.id).pass, s.id);
});

test("mutation guard: every mutation reddens at least one scenario", () => {
  for (const m of MUTATIONS) assert.ok(EXPECTED[m].length > 0, m);
});

test("mutation guard: every behavioural rule has a scenario that only it protects", () => {
  for (const m of ["no-concentration", "no-position", "no-stale", "no-hysteresis", "no-rebuild"] as const) {
    assert.ok(EXPECTED[m].length < SCENARIOS.length / 2, m);
  }
});
