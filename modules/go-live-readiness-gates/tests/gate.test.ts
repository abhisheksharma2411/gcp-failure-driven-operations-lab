// The gate against every scenario, plus the rules about waivers. Expected values
// are written by hand in this file and in the scenario table, not computed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, signature } from "../src/gate.ts";
import { DECISION_AT, DECISION_OWNER, SCENARIOS, scenarioById, type ScenarioId } from "../src/scenarios.ts";
import type { GateInput, Waiver } from "../src/types.ts";

const EXPECTED: Record<ScenarioId, string[]> = {
  C0: [],
  T1: ["PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS", "PERF_PROD_TOPOLOGY:SITE_NOT_TESTED"],
  T2: ["PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS(waived)", "PERF_PROD_TOPOLOGY:SITE_NOT_TESTED(waived)"],
  T3: ["PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS", "PERF_PROD_TOPOLOGY:SITE_UNDERWEIGHT"],
  T4: ["PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS", "PERF_PROD_TOPOLOGY:SITE_NOT_TESTED"],
  T5: ["PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS"],
  F1: ["FAILOVER_DRILL:CONFIG_CHANGED", "PERF_PROD_TOPOLOGY:CONFIG_CHANGED"],
  F2: ["DATA_RECONCILED:EVIDENCE_TOO_OLD"],
  P1: ["SUPPLIER_EVIDENCE:NOT_A_STATEMENT_OF_FACT"],
  P2: ["INCIDENT_DRILL:PARTICIPANT_MISSING"],
  R1: ["FALLBACK:NO_EVIDENCE"],
  R2: ["FALLBACK:NO_EVIDENCE(waived)"],
  K1: ["PERF_PROD_TOPOLOGY:CAVEAT_UNACKNOWLEDGED"],
  D1: ["DATA_RECONCILED:RECON_MISMATCH"],
  M1: ["FAILOVER_DRILL:NO_EVIDENCE"],
};

for (const s of SCENARIOS) {
  test(`${s.id} ${s.title}: ${s.truth.expectedVerdict}, findings exactly as planted`, () => {
    const d = evaluate(s.build());
    assert.equal(d.verdict, s.truth.expectedVerdict);
    assert.deepEqual(signature(d), EXPECTED[s.id]);
  });
}

test("the gate sees only plan, evidence, waivers and caveat acceptances - never the planted truth", () => {
  for (const s of SCENARIOS) assert.deepEqual(Object.keys(s.build()).sort(), ["caveatAcceptances", "evidence", "plan", "waivers"]);
});

test("for measured evidence the gate ignores the producer's 'passed' flag and recomputes", () => {
  const input = scenarioById("C0").build();
  for (const e of input.evidence) if (e.kind !== "INCIDENT_DRILL" && "passed" in e) e.passed = false;
  assert.equal(evaluate(input).verdict, "GO");
});

test("the incident drill's outcome is self-reported, and the gate does read it (a disclosed limit)", () => {
  const input = scenarioById("C0").build();
  for (const e of input.evidence) if (e.kind === "INCIDENT_DRILL") e.passed = false;
  assert.equal(evaluate(input).verdict, "NO_GO");
});

test("the gate reads measured scope, not declared scope (T1 and T4 differ only in the declaration)", () => {
  assert.deepEqual(signature(evaluate(scenarioById("T1").build())), signature(evaluate(scenarioById("T4").build())));
});

function withWaivers(id: ScenarioId, edit: (w: Waiver) => Waiver): GateInput {
  const input = scenarioById(id).build();
  return { ...input, waivers: input.waivers.map(edit) };
}

test("a waiver from someone not on the approver list is ignored", () => {
  assert.equal(evaluate(withWaivers("T2", (w) => ({ ...w, approver: "test-team" }))).verdict, "NO_GO");
});

test("an expired waiver is ignored", () => {
  assert.equal(evaluate(withWaivers("T2", (w) => ({ ...w, expiresAt: DECISION_AT - 1 }))).verdict, "NO_GO");
});

test("a waiver with an empty reason is ignored", () => {
  assert.equal(evaluate(withWaivers("R2", (w) => ({ ...w, reason: "  " }))).verdict, "NO_GO");
});

test("stale evidence cannot be waived: it has to be run again", () => {
  const input = scenarioById("F1").build();
  input.waivers = [
    { id: "W-X", criterion: "PERF_PROD_TOPOLOGY", finding: "CONFIG_CHANGED", approver: DECISION_OWNER, reason: "no time to re-run", expiresAt: DECISION_AT + 1e9 },
  ];
  const d = evaluate(input);
  assert.equal(d.verdict, "NO_GO");
  assert.ok(signature(d).includes("PERF_PROD_TOPOLOGY:CONFIG_CHANGED"));
});

test("a reconciliation mismatch cannot be waived", () => {
  const input = scenarioById("D1").build();
  input.waivers = [
    { id: "W-Y", criterion: "DATA_RECONCILED", finding: "RECON_MISMATCH", approver: DECISION_OWNER, reason: "small", expiresAt: DECISION_AT + 1e9 },
  ];
  assert.equal(evaluate(input).verdict, "NO_GO");
});

test("going without a way back is accepted only if the incident drill is complete", () => {
  const input = scenarioById("R2").build();
  const drill = input.evidence.find((e) => e.kind === "INCIDENT_DRILL");
  if (!drill || drill.kind !== "INCIDENT_DRILL") throw new Error("drill missing");
  drill.participants = drill.participants.filter((p) => p !== "card-processor");
  const d = evaluate(input);
  assert.equal(d.verdict, "NO_GO");
  assert.equal(d.criteria.find((c) => c.criterion === "FALLBACK")?.status, "BLOCKED");
});

test("an accepted caveat becomes an accepted risk, not a silent pass", () => {
  const input = scenarioById("K1").build();
  input.caveatAcceptances = [{ evidenceId: "perf-01", caveat: "Load mix excluded overnight batch payment files.", approver: DECISION_OWNER }];
  const d = evaluate(input);
  assert.equal(d.verdict, "GO_WITH_ACCEPTED_RISKS");
  assert.equal(d.caveats[0]?.acceptedBy, DECISION_OWNER);
});

test("a caveat accepted by someone not on the list still blocks", () => {
  const input = scenarioById("K1").build();
  input.caveatAcceptances = [{ evidenceId: "perf-01", caveat: "Load mix excluded overnight batch payment files.", approver: "test-team" }];
  assert.equal(evaluate(input).verdict, "NO_GO");
});
