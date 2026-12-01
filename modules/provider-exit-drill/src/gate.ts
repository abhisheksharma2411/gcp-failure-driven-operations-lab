// The exit gate. For every critical function and every required exit mode, it
// asks whether there is a TESTED path out, reading only evidence: the inventory
// (what exists), the plan, the drill logs, and the hand-kept register.
//
// Three rules carry the weight:
//   1. Coverage is read from the inventory, never from the plan's own list.
//   2. Elapsed time is read from the drill's step log, never from its report.
//   3. A stressed path may use nothing that lives on the provider: no step that
//      ran there, no copy whose key only the provider holds.
//
// `off` switches individual checks off. It exists only for the mutation tests,
// which prove each check is load-bearing.

import { estateDigest } from "./digest.ts";
import { generateRegister, registerGaps } from "./register.ts";
import type { Check, DrillRecord, Finding, Mode, Policy, Scenario } from "./types.ts";
import { DEFAULT_POLICY } from "./types.ts";

export type Verdict = "PASS" | "FAIL";

export interface PathStatus {
  functionId: string;
  mode: Mode;
  status: "TESTED" | "NOT_TESTED";
  drillId: string | null;
  measuredElapsedDays: number | null;
}

export interface GateResult {
  scenario: string;
  verdict: Verdict;
  findings: Finding[];
  paths: PathStatus[];
}

function newest(drills: DrillRecord[], functionId: string, mode: Mode): DrillRecord | undefined {
  return drills
    .filter((d) => d.functionId === functionId && d.mode === mode)
    .sort((a, b) => b.day - a.day)[0];
}

/** Elapsed time from the step log: first start to last end. */
function measuredElapsed(d: DrillRecord): number {
  if (d.steps.length === 0) return 0;
  const start = Math.min(...d.steps.map((s) => s.startDay));
  const end = Math.max(...d.steps.map((s) => s.endDay));
  return end - start;
}

export function evaluate(
  sc: Scenario,
  policy: Policy = DEFAULT_POLICY,
  off: ReadonlySet<Check> = new Set(),
): GateResult {
  const findings: Finding[] = [];
  const paths: PathStatus[] = [];
  const add = (check: Check, functionId: string, mode: Mode | null, detail: string): void => {
    if (!off.has(check)) findings.push({ check, functionId, mode, detail });
  };

  for (const fn of sc.world.functions.filter((f) => f.critical)) {
    const plan = sc.plans.find((p) => p.functionId === fn.id);
    if (!plan) {
      add("NO_PLAN", fn.id, null, `${fn.name} supports a critical function and has no exit plan`);
      if (!off.has("NO_PLAN")) {
        for (const mode of policy.modes) {
          paths.push({ functionId: fn.id, mode, status: "NOT_TESTED", drillId: null, measuredElapsedDays: null });
        }
        continue;
      }
    }
    const inventory = sc.world.resources.filter((x) => x.functionId === fn.id);
    const current = estateDigest(sc.world, plan, fn.id);

    for (const mode of policy.modes) {
      const before = findings.length;
      const d = newest(sc.drills, fn.id, mode);
      if (!d) {
        add("NO_DRILL", fn.id, mode, `no ${mode} exit drill on record`);
        paths.push({ functionId: fn.id, mode, status: findings.length > before ? "NOT_TESTED" : "TESTED", drillId: null, measuredElapsedDays: null });
        continue;
      }
      const age = sc.today - d.day;
      if (age > policy.reviewPeriodDays) {
        add("DRILL_STALE", fn.id, mode, `newest ${mode} drill is ${age} days old (limit ${policy.reviewPeriodDays})`);
      }
      if (d.estateDigest !== current) {
        add("ESTATE_CHANGED", fn.id, mode, `drill ran on ${d.estateDigest}; the estate is now ${current}`);
      }
      for (const res of inventory) {
        const moved = d.movedGiB[res.id];
        if (moved === undefined) {
          add("RESOURCE_NOT_EXERCISED", fn.id, mode, `${res.id} (${res.kind}) exists in the inventory and the drill never touched it`);
        } else if (res.sizeGiB > 0 && moved / res.sizeGiB < policy.minVolumeRatio) {
          const pct = Math.round((100 * moved) / res.sizeGiB);
          add("DRILL_UNDERSCALED", fn.id, mode, `${res.id}: drill moved ${moved} GiB of ${res.sizeGiB} GiB (${pct}%)`);
        }
      }
      if (!d.completed) {
        add("DRILL_INCOMPLETE", fn.id, mode, `drill ${d.id} stopped before cutover`);
      }
      for (const [rid, i] of Object.entries(d.integrity)) {
        if (i.sourceRows !== i.targetRows || i.sourceChecksum !== i.targetChecksum) {
          add("INTEGRITY_MISMATCH", fn.id, mode, `${rid}: rows ${i.sourceRows}->${i.targetRows}, checksum ${i.sourceChecksum}->${i.targetChecksum}`);
        }
      }
      const elapsed = measuredElapsed(d);
      if (elapsed > fn.budgetDays) {
        add("OVER_BUDGET", fn.id, mode, `measured ${elapsed} days against a ${fn.budgetDays}-day transition period`);
      }
      if (mode === "stressed") {
        const onProvider = d.steps.filter((s) => s.ranOn === "source-provider");
        if (onProvider.length > 0) {
          const what = [...new Set(onProvider.map((s) => `${s.action} ${s.resourceId}`))].join(", ");
          add("STRESSED_USED_PROVIDER", fn.id, mode, `stressed drill depended on the provider: ${what}`);
        }
        for (const [rid, held] of Object.entries(d.copyKeyOffProvider)) {
          if (!held) add("KEY_HELD_BY_PROVIDER", fn.id, mode, `${rid}: the off-provider copy can only be decrypted with a key the provider holds`);
        }
      }
      paths.push({
        functionId: fn.id,
        mode,
        status: findings.length > before ? "NOT_TESTED" : "TESTED",
        drillId: d.id,
        measuredElapsedDays: elapsed,
      });
    }
  }

  const generated = generateRegister(sc.world, sc.plans, sc.drills);
  for (const g of registerGaps(sc.handRegister, generated)) {
    add("REGISTER_GAP", g.functionId, null, `hand-kept register has no row for ${g.kind} supporting ${g.functionId}`);
  }

  return { scenario: sc.id, verdict: findings.length === 0 ? "PASS" : "FAIL", findings, paths };
}
