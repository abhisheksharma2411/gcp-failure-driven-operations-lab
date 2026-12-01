// The register of information as generated data.

import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../src/gate.ts";
import { generateRegister, registerGaps, toCsv } from "../src/register.ts";
import { scenario } from "../src/scenarios.ts";
import type { Scenario } from "../src/types.ts";

const must = (id: string): Scenario => {
  const s = scenario(id);
  assert.ok(s, `scenario ${id} exists`);
  return s;
};

test("register: one row per function and ICT service kind in the inventory", () => {
  const c0 = must("C0");
  const rows = generateRegister(c0.world, c0.plans, c0.drills);
  const kinds = new Set(c0.world.resources.map((x) => `${x.functionId}|${x.kind}`));
  assert.equal(rows.length, kinds.size);
  assert.equal(rows.length, 11);
});

test("register: a Yes in the exit-plan field cannot tell a tested plan from a paper one (P1)", () => {
  const p1 = must("P1");
  const aml = p1.handRegister.filter((r) => r.functionId === "AML");
  assert.ok(aml.length > 0 && aml.every((r) => r.exitPlan === "Yes"));
  const paths = evaluate(p1).paths.filter((p) => p.functionId === "AML");
  assert.ok(paths.every((p) => p.status === "NOT_TESTED"));
  // The generated register carries the evidence beside the Yes: no tested date.
  const gen = generateRegister(p1.world, p1.plans, p1.drills).filter((r) => r.functionId === "AML");
  assert.ok(gen.every((r) => r.exitPlan === "Yes" && r.lastTestedOrderly === null && r.lastTestedStressed === null));
});

test("register: the gap in R1 is found by diffing against the generated register", () => {
  const r1 = must("R1");
  const gen = generateRegister(r1.world, r1.plans, r1.drills);
  assert.deepEqual(registerGaps(r1.handRegister, gen), [{ functionId: "PAY", kind: "cloud-kms" }]);
});

test("register: an incomplete drill does not count as the last tested date (P7)", () => {
  const p7 = must("P7");
  const gen = generateRegister(p7.world, p7.plans, p7.drills).filter((r) => r.functionId === "AUTH");
  assert.ok(gen.every((r) => r.lastTestedOrderly === null));
});

test("register: CSV has the header and one line per row", () => {
  const c0 = must("C0");
  const csv = toCsv(generateRegister(c0.world, c0.plans, c0.drills)).trim().split("\n");
  assert.match(csv[0] ?? "", /^function,ict_service,provider,critical_or_important,data_location,exit_plan_exists/);
  assert.equal(csv.length, 12);
});
