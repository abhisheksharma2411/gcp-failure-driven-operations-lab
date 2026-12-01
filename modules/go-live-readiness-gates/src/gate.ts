// The readiness gate. This is the article's mechanism.
//
// Each criterion is a check over evidence records, not a signature. For every
// criterion the gate asks five questions of the latest evidence:
//
//   1. Is there any?                                  NO_EVIDENCE
//   2. Does the measurement itself pass?              TEST_FAILED, RECON_MISMATCH
//   3. Did it cover what production will run?        SITE_NOT_TESTED, SITE_UNDERWEIGHT,
//                                                     NO_CROSS_SITE_SESSIONS, PARTICIPANT_MISSING
//   4. Is it fresh - same config, recent enough?      CONFIG_CHANGED, EVIDENCE_TOO_OLD
//   5. Is it a statement of fact with no open caveat? NOT_A_STATEMENT_OF_FACT, CAVEAT_UNACKNOWLEDGED
//
// Scope is read from what the test MEASURED (requests served per site, sessions
// that moved between sites), never from what the report DECLARES.
//
// A finding blocks go-live unless a named approver on the plan's list accepted it
// in a waiver that has not expired. Some findings cannot be waived: a failed
// measurement, a mismatch, a changed config or stale evidence means "run it
// again", not "accept it".

import { digest } from "./digest.ts";
import {
  CRITERIA,
  SITES,
  type CriterionId,
  type Evidence,
  type FindingCode,
  type GateInput,
  type Waiver,
} from "./types.ts";

/** Deliberately broken variants, for the mutation tests only. Production callers pass none. */
export type Mutation =
  | "no-site-check"
  | "declared-scope"
  | "no-share-check"
  | "no-cross-site-check"
  | "no-digest-check"
  | "no-age-check"
  | "trust-intent"
  | "no-participant-check"
  | "ignore-caveats"
  | "no-recon-compare"
  | "no-waivers"
  | "missing-is-met";

export const MUTATIONS: readonly Mutation[] = [
  "no-site-check",
  "declared-scope",
  "no-share-check",
  "no-cross-site-check",
  "no-digest-check",
  "no-age-check",
  "trust-intent",
  "no-participant-check",
  "ignore-caveats",
  "no-recon-compare",
  "no-waivers",
  "missing-is-met",
] as const;

export const NON_WAIVABLE: ReadonlySet<FindingCode> = new Set<FindingCode>([
  "TEST_FAILED",
  "RECON_MISMATCH",
  "CONFIG_CHANGED",
  "EVIDENCE_TOO_OLD",
]);

export interface Finding {
  code: FindingCode;
  detail: string;
  evidenceId?: string;
  waivedBy?: Waiver;
}

export type CriterionStatus = "MET" | "ACCEPTED" | "BLOCKED";
export type Verdict = "GO" | "GO_WITH_ACCEPTED_RISKS" | "NO_GO";

export interface CriterionResult {
  criterion: CriterionId;
  status: CriterionStatus;
  findings: Finding[];
  evidenceIds: string[];
  /** Age in whole days of the newest evidence used, if any. */
  ageDays: number | null;
}

export interface CaveatLine {
  criterion: CriterionId;
  evidenceId: string;
  text: string;
  acceptedBy: string | null;
}

export interface Decision {
  verdict: Verdict;
  decisionAt: number;
  criteria: CriterionResult[];
  caveats: CaveatLine[];
  evidenceCount: number;
}

const DAY = 86_400_000;

function latest<T extends Evidence>(items: T[]): T | undefined {
  let best: T | undefined;
  for (const e of items) if (!best || e.producedAt > best.producedAt) best = e;
  return best;
}

function ofKind<K extends Evidence["kind"]>(evidence: Evidence[], kind: K): Extract<Evidence, { kind: K }>[] {
  return evidence.filter((e): e is Extract<Evidence, { kind: K }> => e.kind === kind);
}

interface Ctx {
  input: GateInput;
  mutate?: Mutation;
  goLiveDigest: string;
}

function freshness(ctx: Ctx, e: Evidence, configDigest: string | null, out: Finding[]): void {
  const { plan } = ctx.input;
  if (configDigest !== null && ctx.mutate !== "no-digest-check" && configDigest !== ctx.goLiveDigest) {
    out.push({ code: "CONFIG_CHANGED", detail: `tested config ${configDigest}, go-live config ${ctx.goLiveDigest}`, evidenceId: e.id });
  }
  const age = (plan.decisionAt - e.producedAt) / DAY;
  if (ctx.mutate !== "no-age-check" && age > plan.maxEvidenceAgeDays) {
    out.push({ code: "EVIDENCE_TOO_OLD", detail: `${Math.floor(age)} days old, limit ${plan.maxEvidenceAgeDays}`, evidenceId: e.id });
  }
}

function checkRecon(ctx: Ctx, out: Finding[]): Evidence[] {
  const e = latest(ofKind(ctx.input.evidence, "DATA_RECON"));
  if (!e) return missing(ctx, out, "no reconciliation of migrated data");
  for (const name of ctx.input.plan.reconTables) {
    const t = e.tables.find((x) => x.name === name);
    if (!t) {
      out.push({ code: "RECON_MISMATCH", detail: `table ${name} not reconciled`, evidenceId: e.id });
      continue;
    }
    if (ctx.mutate === "no-recon-compare") continue;
    if (t.sourceRows !== t.targetRows || t.sourceTotalMinor !== t.targetTotalMinor) {
      out.push({
        code: "RECON_MISMATCH",
        detail: `${name}: rows ${t.sourceRows} -> ${t.targetRows}, control total ${t.sourceTotalMinor} -> ${t.targetTotalMinor}`,
        evidenceId: e.id,
      });
    }
  }
  freshness(ctx, e, null, out);
  return [e];
}

function checkPerf(ctx: Ctx, out: Finding[]): Evidence[] {
  const { plan } = ctx.input;
  const e = latest(ofKind(ctx.input.evidence, "PERF_TEST"));
  if (!e) return missing(ctx, out, "no load test");
  const m = e.measured;
  if (m.sessions < plan.minSessions) {
    out.push({ code: "TEST_FAILED", detail: `${m.sessions} sessions, plan needs ${plan.minSessions}`, evidenceId: e.id });
  }
  if (m.failedSessions / m.sessions > plan.maxFailedSessionRate) {
    out.push({ code: "TEST_FAILED", detail: `${m.failedSessions} of ${m.sessions} sessions failed`, evidenceId: e.id });
  }
  for (const site of plan.productionSites) {
    const served = m.requestsBySite[site];
    const share = served / m.requests;
    const testedPerReport = ctx.mutate === "declared-scope" ? e.declaredSites.includes(site) : served > 0;
    if (ctx.mutate !== "no-site-check" && !testedPerReport) {
      out.push({ code: "SITE_NOT_TESTED", detail: `site ${site} served ${served} of ${m.requests} test requests`, evidenceId: e.id });
    } else if (ctx.mutate !== "no-share-check" && served > 0 && share < plan.minSiteShare) {
      out.push({
        code: "SITE_UNDERWEIGHT",
        detail: `site ${site} served ${served} of ${m.requests} test requests (${(100 * share).toFixed(2)}%), plan needs ${100 * plan.minSiteShare}%`,
        evidenceId: e.id,
      });
    }
  }
  if (ctx.mutate !== "no-cross-site-check" && m.crossSiteSessions < plan.minCrossSiteSessions) {
    out.push({
      code: "NO_CROSS_SITE_SESSIONS",
      detail: `${m.crossSiteSessions} sessions moved between sites, plan needs ${plan.minCrossSiteSessions}`,
      evidenceId: e.id,
    });
  }
  freshness(ctx, e, e.configDigest, out);
  return [e];
}

function checkFailover(ctx: Ctx, out: Finding[]): Evidence[] {
  const { plan } = ctx.input;
  const e = latest(ofKind(ctx.input.evidence, "FAILOVER_DRILL"));
  if (!e) return missing(ctx, out, "no failover drill");
  const m = e.measured;
  const survivor = SITES.find((s) => s !== e.siteFailed) as (typeof SITES)[number];
  if (m.requestsBySite[e.siteFailed] > 0) {
    out.push({ code: "TEST_FAILED", detail: `site ${e.siteFailed} still served traffic during its own failure`, evidenceId: e.id });
  }
  if (m.sessions < plan.minSessions || m.failedSessions / m.sessions > plan.maxFailedSessionRate) {
    out.push({ code: "TEST_FAILED", detail: `site ${survivor} alone: ${m.failedSessions} of ${m.sessions} sessions failed`, evidenceId: e.id });
  }
  freshness(ctx, e, e.configDigest, out);
  return [e];
}

function checkFallback(ctx: Ctx, out: Finding[]): Evidence[] {
  const e = latest(ofKind(ctx.input.evidence, "FALLBACK_REHEARSAL"));
  if (!e) return missing(ctx, out, "no rehearsed way back to the old platform");
  if (e.minutesToSwitchBack > ctx.input.plan.fallbackMaxMinutes || !e.dataReconciledAfter) {
    out.push({ code: "TEST_FAILED", detail: `switch-back took ${e.minutesToSwitchBack} min, reconciled after: ${e.dataReconciledAfter}`, evidenceId: e.id });
  }
  freshness(ctx, e, null, out);
  return [e];
}

function checkSuppliers(ctx: Ctx, out: Finding[]): Evidence[] {
  const used: Evidence[] = [];
  const all = ofKind(ctx.input.evidence, "SUPPLIER_STATEMENT");
  for (const supplier of ctx.input.plan.criticalSuppliers) {
    const e = latest(all.filter((x) => x.supplier === supplier));
    if (!e) {
      if (ctx.mutate !== "missing-is-met") out.push({ code: "SUPPLIER_MISSING", detail: `no evidence from ${supplier}` });
      continue;
    }
    used.push(e);
    const isFact = e.statementType === "result" && e.testRunIds.length > 0 && e.openItems.length === 0;
    if (ctx.mutate !== "trust-intent" && !isFact) {
      const why = e.statementType === "intent" ? "states intent, not results" : "reports results";
      out.push({
        code: "NOT_A_STATEMENT_OF_FACT",
        detail: `${supplier} ${why}; ${e.testRunIds.length} test run ids; open items: ${e.openItems.length === 0 ? "none" : e.openItems.join("; ")}`,
        evidenceId: e.id,
      });
    }
    freshness(ctx, e, null, out);
  }
  return used;
}

function checkIncidentDrill(ctx: Ctx, out: Finding[]): Evidence[] {
  const e = latest(ofKind(ctx.input.evidence, "INCIDENT_DRILL"));
  if (!e) return missing(ctx, out, "no incident drill");
  if (!e.passed) out.push({ code: "TEST_FAILED", detail: "drill did not meet its own objectives", evidenceId: e.id });
  if (ctx.mutate !== "no-participant-check") {
    for (const s of ctx.input.plan.criticalSuppliers) {
      if (!e.participants.includes(s)) out.push({ code: "PARTICIPANT_MISSING", detail: `${s} did not take part`, evidenceId: e.id });
    }
  }
  freshness(ctx, e, null, out);
  return [e];
}

function missing(ctx: Ctx, out: Finding[], detail: string): Evidence[] {
  if (ctx.mutate !== "missing-is-met") out.push({ code: "NO_EVIDENCE", detail });
  return [];
}

const CHECKS: Record<CriterionId, (ctx: Ctx, out: Finding[]) => Evidence[]> = {
  DATA_RECONCILED: checkRecon,
  PERF_PROD_TOPOLOGY: checkPerf,
  FAILOVER_DRILL: checkFailover,
  FALLBACK: checkFallback,
  SUPPLIER_EVIDENCE: checkSuppliers,
  INCIDENT_DRILL: checkIncidentDrill,
};

function validWaiver(ctx: Ctx, criterion: CriterionId, f: Finding): Waiver | undefined {
  if (ctx.mutate === "no-waivers" || NON_WAIVABLE.has(f.code)) return undefined;
  const { plan, waivers } = ctx.input;
  return waivers.find(
    (w) =>
      w.criterion === criterion &&
      w.finding === f.code &&
      plan.riskApprovers.includes(w.approver) &&
      w.expiresAt > plan.decisionAt &&
      w.reason.trim().length > 0,
  );
}

export function evaluate(input: GateInput, mutate?: Mutation): Decision {
  const ctx: Ctx = { input, mutate, goLiveDigest: digest(input.plan.goLiveConfig) };
  const results: CriterionResult[] = [];
  const caveats: CaveatLine[] = [];

  for (const criterion of CRITERIA) {
    const findings: Finding[] = [];
    const used = CHECKS[criterion](ctx, findings);

    for (const e of used) {
      for (const text of e.caveats) {
        const acc = input.caveatAcceptances.find(
          (a) => a.evidenceId === e.id && a.caveat === text && input.plan.riskApprovers.includes(a.approver),
        );
        caveats.push({ criterion, evidenceId: e.id, text, acceptedBy: acc ? acc.approver : null });
        if (!acc && mutate !== "ignore-caveats") {
          findings.push({ code: "CAVEAT_UNACKNOWLEDGED", detail: text, evidenceId: e.id });
        }
      }
    }

    for (const f of findings) f.waivedBy = validWaiver(ctx, criterion, f);
    const blocked = findings.some((f) => !f.waivedBy);
    const accepted = findings.length > 0 || caveats.some((c) => c.criterion === criterion && c.acceptedBy);
    const newest = used.length ? Math.max(...used.map((e) => e.producedAt)) : null;
    results.push({
      criterion,
      status: blocked ? "BLOCKED" : accepted ? "ACCEPTED" : "MET",
      findings,
      evidenceIds: used.map((e) => e.id),
      ageDays: newest === null ? null : Math.floor((input.plan.decisionAt - newest) / DAY),
    });
  }

  // No way back is acceptable only if the way forward has been rehearsed with
  // everyone it depends on. A waiver of FALLBACK does not count otherwise.
  const fallback = results.find((r) => r.criterion === "FALLBACK");
  const drill = results.find((r) => r.criterion === "INCIDENT_DRILL");
  if (fallback && drill && fallback.status === "ACCEPTED" && drill.status !== "MET") {
    for (const f of fallback.findings) f.waivedBy = undefined;
    fallback.status = "BLOCKED";
  }

  const verdict: Verdict = results.some((r) => r.status === "BLOCKED")
    ? "NO_GO"
    : results.some((r) => r.status === "ACCEPTED")
      ? "GO_WITH_ACCEPTED_RISKS"
      : "GO";
  return { verdict, decisionAt: input.plan.decisionAt, criteria: results, caveats, evidenceCount: input.evidence.length };
}

/** A stable, sorted signature of what the gate found - for tests and the report. */
export function signature(d: Decision): string[] {
  const out: string[] = [];
  for (const r of d.criteria) for (const f of r.findings) out.push(`${r.criterion}:${f.code}${f.waivedBy ? "(waived)" : ""}`);
  return [...new Set(out)].sort();
}
