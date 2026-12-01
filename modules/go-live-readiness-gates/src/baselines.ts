// Negative controls: two gates a team might reasonably already run, and the
// memo that usually sits on top of them. They are not straw men. Each is what a
// careful person builds from test reports whose own headline says PASS.
//
//   checklist     - every criterion has evidence whose producer marked it passed
//   declared      - the checklist, plus the scope and age the reports DECLARE
//   memo          - a short status memo with one line per criterion
//
// None of them reads measured scope, config digests, statement type or caveats.

import { CRITERIA, type CriterionId, type Evidence, type GateInput } from "./types.ts";

export type BaselineId = "checklist" | "declared";
export const BASELINES: readonly BaselineId[] = ["checklist", "declared"] as const;

const DAY = 86_400_000;

function passedFlag(e: Evidence): boolean {
  if (e.kind === "SUPPLIER_STATEMENT") return e.ready;
  return e.passed;
}

const KIND_FOR: Record<CriterionId, Evidence["kind"]> = {
  DATA_RECONCILED: "DATA_RECON",
  PERF_PROD_TOPOLOGY: "PERF_TEST",
  FAILOVER_DRILL: "FAILOVER_DRILL",
  FALLBACK: "FALLBACK_REHEARSAL",
  SUPPLIER_EVIDENCE: "SUPPLIER_STATEMENT",
  INCIDENT_DRILL: "INCIDENT_DRILL",
};

function headline(input: GateInput, c: CriterionId): "PASS" | "FAIL" | "NOT RUN" {
  const items = input.evidence.filter((e) => e.kind === KIND_FOR[c]);
  if (items.length === 0) return "NOT RUN";
  return items.every(passedFlag) ? "PASS" : "FAIL";
}

function declaredOk(input: GateInput, c: CriterionId): boolean {
  const { plan } = input;
  const items = input.evidence.filter((e) => e.kind === KIND_FOR[c]);
  for (const e of items) {
    if ((plan.decisionAt - e.producedAt) / DAY > plan.maxEvidenceAgeDays) return false;
    if (e.kind === "PERF_TEST" && !plan.productionSites.every((s) => e.declaredSites.includes(s))) return false;
    if (e.kind === "INCIDENT_DRILL" && e.declaredParticipants !== "all-critical") {
      const listed = e.declaredParticipants;
      if (!plan.criticalSuppliers.every((s) => listed.includes(s))) return false;
    }
  }
  return true;
}

export function baselineVerdict(id: BaselineId, input: GateInput): "GO" | "NO_GO" {
  for (const c of CRITERIA) {
    if (headline(input, c) !== "PASS") return "NO_GO";
    if (id === "declared" && !declaredOk(input, c)) return "NO_GO";
  }
  return "GO";
}

/** The status memo: one line per criterion, as a busy reader would want it. */
export function renderMemo(input: GateInput): string {
  const lines = ["# Go-live status memo", ""];
  for (const c of CRITERIA) lines.push(`- ${c}: ${headline(input, c)}`);
  return lines.join("\n") + "\n";
}
