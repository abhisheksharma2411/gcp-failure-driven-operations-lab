// Two simpler gates, used as negative controls. Neither is a straw man: each is
// a reasonable reading of "we have a tested exit plan" that a busy team could
// adopt.
//
//   registerYes  - every critical function's register rows say an exit plan exists.
//   selfReported - registerYes, plus at least one drill of the function in the
//                  review period whose own report says PASS, inside the budget
//                  it reports.

import type { Policy, Scenario } from "./types.ts";
import { DEFAULT_POLICY } from "./types.ts";

export interface BaselineResult {
  verdict: "PASS" | "FAIL";
  reasons: string[];
}

export function registerYes(sc: Scenario): BaselineResult {
  const reasons: string[] = [];
  for (const fn of sc.world.functions.filter((f) => f.critical)) {
    const rows = sc.handRegister.filter((r) => r.functionId === fn.id);
    if (rows.length === 0) reasons.push(`${fn.id}: not in the register`);
    else if (rows.some((r) => r.exitPlan !== "Yes")) reasons.push(`${fn.id}: register says no exit plan`);
  }
  return { verdict: reasons.length ? "FAIL" : "PASS", reasons };
}

export function selfReported(sc: Scenario, policy: Policy = DEFAULT_POLICY): BaselineResult {
  const reasons = [...registerYes(sc).reasons];
  for (const fn of sc.world.functions.filter((f) => f.critical)) {
    const ok = sc.drills.some(
      (d) =>
        d.functionId === fn.id &&
        sc.today - d.day <= policy.reviewPeriodDays &&
        d.reportSays === "PASS" &&
        d.reportedElapsedDays <= fn.budgetDays,
    );
    if (!ok) reasons.push(`${fn.id}: no recent drill report that says PASS within budget`);
  }
  return { verdict: reasons.length ? "FAIL" : "PASS", reasons };
}
