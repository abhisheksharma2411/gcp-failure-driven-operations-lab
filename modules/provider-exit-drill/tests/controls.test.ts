// Negative controls: the two simpler gates must refuse exactly what they can see,
// and pass the clean pack. If a baseline suddenly refused everything, the
// comparison in the article would be meaningless.

import { test } from "node:test";
import assert from "node:assert/strict";
import { detection, runAll } from "../src/analysis.ts";
import { registerYes, selfReported } from "../src/baselines.ts";
import { buildScenarios } from "../src/scenarios.ts";

const all = buildScenarios();
const refusedBy = (f: (s: (typeof all)[number]) => { verdict: string }) =>
  all.filter((s) => f(s).verdict === "FAIL").map((s) => s.id).sort();

test("control: the register's Yes/No refuses only the function with no plan", () => {
  assert.deepEqual(refusedBy(registerYes), ["P0"]);
});

test("control: a self-reported drill refuses exactly five", () => {
  assert.deepEqual(refusedBy((s) => selfReported(s)), ["P0", "P1", "P2", "P5", "P7"]);
});

test("control: both baselines pass all three must-pass scenarios", () => {
  for (const s of all.filter((x) => !x.mustRefuse)) {
    assert.equal(registerYes(s).verdict, "PASS", s.id);
    assert.equal(selfReported(s).verdict, "PASS", s.id);
  }
});

test("control: P6's drill report says PASS (row counts match) although the values are wrong", () => {
  const p6 = all.find((s) => s.id === "P6");
  assert.ok(p6?.drills.filter((d) => d.functionId === "AML").every((d) => d.reportSays === "PASS"));
});

test("control: detection table - 1, 5 and 13 of 13", () => {
  const d = detection(runAll());
  assert.deepEqual(d.map((x) => [x.gate, x.refused, x.ofMustRefuse, x.passedMustPass]), [
    ["Register says Yes", 1, 13, 3],
    ["Self-reported drill", 5, 13, 3],
    ["Evidence gate", 13, 13, 3],
  ]);
  assert.deepEqual(d[0]?.passedWhileOracleFails, ["P3", "P4", "P5", "P6", "P7", "S1", "S2", "S3"]);
  assert.deepEqual(d[1]?.passedWhileOracleFails, ["P3", "P4", "P6", "S1", "S2", "S3"]);
  assert.deepEqual(d[2]?.passedWhileOracleFails, []);
});
