// Runs everything once and returns plain data: verdicts, baselines, oracle,
// mutations. The report script and the tests both read this, so the numbers in
// results/ are the numbers the tests assert.

import { registerYes, selfReported } from "./baselines.ts";
import { evaluate } from "./gate.ts";
import type { GateResult } from "./gate.ts";
import { failures, providerLossDay } from "./oracle.ts";
import type { OracleVerdict } from "./oracle.ts";
import { buildScenarios } from "./scenarios.ts";
import type { Check, Scenario } from "./types.ts";
import { CHECKS } from "./types.ts";

export interface ScenarioRun {
  scenario: Scenario;
  gate: GateResult;
  registerYes: "PASS" | "FAIL";
  selfReported: "PASS" | "FAIL";
  oracle: OracleVerdict[];
  oracleFailures: string[];
}

export interface MutationRun {
  check: Check;
  /** Scenarios whose verdict turns PASS with this check switched off. */
  turnsGreen: string[];
  /** Of those, the ones where the provider-loss day fails: the oracle sees the break. */
  caughtByOracle: string[];
  /** The clean pack still passes. */
  cleanStillPass: boolean;
}

export function runAll(scenarios: Scenario[] = buildScenarios()): ScenarioRun[] {
  return scenarios.map((sc) => {
    const oracle = providerLossDay(sc.world, sc.plans);
    return {
      scenario: sc,
      gate: evaluate(sc),
      registerYes: registerYes(sc).verdict,
      selfReported: selfReported(sc).verdict,
      oracle,
      oracleFailures: failures(oracle),
    };
  });
}

export function runMutations(runs: ScenarioRun[]): MutationRun[] {
  return CHECKS.map((check) => {
    const off = new Set<Check>([check]);
    const turnsGreen: string[] = [];
    const caughtByOracle: string[] = [];
    let cleanStillPass = true;
    for (const r of runs) {
      const v = evaluate(r.scenario, undefined, off).verdict;
      if (!r.scenario.mustRefuse && v !== "PASS") cleanStillPass = false;
      if (r.scenario.mustRefuse && v === "PASS") {
        turnsGreen.push(r.scenario.id);
        if (r.oracleFailures.length > 0) caughtByOracle.push(r.scenario.id);
      }
    }
    return { check, turnsGreen, caughtByOracle, cleanStillPass };
  });
}

export interface Detection {
  gate: string;
  refused: number;
  ofMustRefuse: number;
  passedMustPass: number;
  ofMustPass: number;
  /** must-refuse scenarios this gate PASSES although the provider-loss day fails */
  passedWhileOracleFails: string[];
}

export function detection(runs: ScenarioRun[]): Detection[] {
  const must = runs.filter((r) => r.scenario.mustRefuse);
  const ok = runs.filter((r) => !r.scenario.mustRefuse);
  const row = (name: string, pick: (r: ScenarioRun) => "PASS" | "FAIL"): Detection => ({
    gate: name,
    refused: must.filter((r) => pick(r) === "FAIL").length,
    ofMustRefuse: must.length,
    passedMustPass: ok.filter((r) => pick(r) === "PASS").length,
    ofMustPass: ok.length,
    passedWhileOracleFails: must.filter((r) => pick(r) === "PASS" && r.oracleFailures.length > 0).map((r) => r.scenario.id),
  });
  return [
    row("Register says Yes", (r) => r.registerYes),
    row("Self-reported drill", (r) => r.selfReported),
    row("Evidence gate", (r) => r.gate.verdict),
  ];
}
