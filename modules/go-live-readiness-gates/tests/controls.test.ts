// Negative controls. Two gates a team might already run, asserted scenario by
// scenario, so the claim "they miss these" is a test result, not an opinion.

import { test } from "node:test";
import assert from "node:assert/strict";
import { baselineVerdict, renderMemo } from "../src/baselines.ts";
import { evaluate } from "../src/gate.ts";
import { SCENARIOS, scenarioById, type ScenarioId } from "../src/scenarios.ts";

const REFUSE = SCENARIOS.filter((s) => s.truth.expectedVerdict === "NO_GO");

const CHECKLIST_REFUSES: ScenarioId[] = ["R1", "R2", "D1", "M1"];
const DECLARED_REFUSES: ScenarioId[] = ["T1", "T2", "F2", "R1", "R2", "D1", "M1"];

test("checklist gate refuses exactly the scenarios whose own reports say FAIL or NOT RUN", () => {
  assert.deepEqual(SCENARIOS.filter((s) => baselineVerdict("checklist", s.build()) === "NO_GO").map((s) => s.id), CHECKLIST_REFUSES);
});

test("declared-scope gate adds only what the reports admit: one declared site and an old date", () => {
  assert.deepEqual(SCENARIOS.filter((s) => baselineVerdict("declared", s.build()) === "NO_GO").map((s) => s.id), DECLARED_REFUSES);
});

test("of the twelve scenarios that must be refused: checklist 3, declared 5, evidence gate 12", () => {
  assert.equal(REFUSE.length, 12);
  const caught = (f: (id: ScenarioId) => boolean): number => REFUSE.filter((s) => f(s.id)).length;
  assert.equal(caught((id) => baselineVerdict("checklist", scenarioById(id).build()) === "NO_GO"), 3);
  assert.equal(caught((id) => baselineVerdict("declared", scenarioById(id).build()) === "NO_GO"), 5);
  assert.equal(caught((id) => evaluate(scenarioById(id).build()).verdict === "NO_GO"), 12);
});

test("every baseline passes the clean pack, so they are not simply stricter", () => {
  const c0 = scenarioById("C0").build();
  assert.equal(baselineVerdict("checklist", c0), "GO");
  assert.equal(baselineVerdict("declared", c0), "GO");
});

test("T3: the test saw failures, but under the threshold, so every report says PASS", () => {
  const perf = scenarioById("T3").build().evidence.find((e) => e.kind === "PERF_TEST");
  if (!perf || perf.kind !== "PERF_TEST") throw new Error("perf missing");
  assert.ok(perf.measured.failedSessions > 0);
  assert.equal(perf.passed, true);
});

test("the status memo carries no caveat and no accepted risk (K1, T2)", () => {
  assert.ok(!renderMemo(scenarioById("K1").build()).includes("batch payment"));
  assert.ok(!renderMemo(scenarioById("T2").build()).includes("four hours"));
  assert.ok(renderMemo(scenarioById("K1").build()).includes("PERF_PROD_TOPOLOGY: PASS"));
});
