// Fifteen scenarios: one clean readiness pack and fourteen with something planted.
//
// Every scenario returns two things kept apart on purpose:
//   input - what the gate is allowed to see (plan, evidence, waivers)
//   truth - what was planted, written by hand here; the gate never reads it
//
// Evidence about traffic is produced by running the simulator, so a "load test
// on one site" is a real run in which site B served nothing, not a label.

import { digest } from "./digest.ts";
import { LIVE_TRAFFIC, failedRate, runTraffic, type TrafficPlan } from "./sim.ts";
import type { Evidence, GateInput, PlatformConfig, ReadinessPlan, Waiver } from "./types.ts";
import type { Verdict } from "./gate.ts";

const DAY = 86_400_000;
export const DECISION_AT = Date.UTC(2027, 3, 16, 9, 0); // 2027-04-16 09:00 UTC, synthetic
const daysBefore = (d: number): number => DECISION_AT - d * DAY;

export const GOOD: PlatformConfig = { version: "r42", sessionReplication: "cross-site", globalRoutingRules: "affinity=generated-cookie" };
/** The planted latent defect: a token issued at one site is refused at the other. */
export const LATENT: PlatformConfig = { version: "r42", sessionReplication: "none", globalRoutingRules: "affinity=generated-cookie" };
/** A routing change made after the load test, which also brings the defect in. */
export const CHANGED: PlatformConfig = { version: "r43", sessionReplication: "none", globalRoutingRules: "affinity=client-ip" };

export const SUPPLIERS = ["platform-operator", "card-processor", "network-provider"] as const;
export const DECISION_OWNER = "decision-owner";

export type ScenarioId =
  | "C0" | "T1" | "T2" | "T3" | "T4" | "T5" | "F1" | "F2" | "P1" | "P2" | "R1" | "R2" | "K1" | "D1" | "M1";

export type Group = "clean" | "topology" | "freshness" | "supplier" | "fallback" | "caveat" | "control";

export interface Truth {
  planted: string;
  expectedVerdict: Verdict;
  /** True when the planted defect would show on a simulated go-live day. */
  latentSessionDefect: boolean;
}

export interface Scenario {
  id: ScenarioId;
  title: string;
  group: Group;
  truth: Truth;
  build: () => GateInput;
}

const PERF_SEED = 101;
const FAILOVER_SEED = 202;
const ONE_SITE: TrafficPlan = { ...LIVE_TRAFFIC, weights: { A: 1, B: 0 } };

function plan(goLive: PlatformConfig): ReadinessPlan {
  return {
    productionSites: ["A", "B"],
    goLiveConfig: goLive,
    decisionAt: DECISION_AT,
    maxEvidenceAgeDays: 14,
    minSessions: 20_000,
    minSiteShare: 0.3,
    minCrossSiteSessions: 1_000,
    maxFailedSessionRate: 0.01,
    fallbackMaxMinutes: 120,
    reconTables: ["customers", "accounts", "balances", "standing_orders"],
    criticalSuppliers: [...SUPPLIERS],
    riskApprovers: [DECISION_OWNER],
  };
}

function perf(config: PlatformConfig, traffic: TrafficPlan, declared: ("A" | "B")[], at: number, caveats: string[] = []): Evidence {
  const measured = runTraffic(config, traffic, PERF_SEED);
  return {
    kind: "PERF_TEST",
    id: "perf-01",
    producedAt: at,
    producedBy: "test-team",
    caveats,
    declaredSites: declared,
    measured,
    configDigest: digest(config),
    passed: failedRate(measured) <= 0.01,
  };
}

function baseEvidence(config: PlatformConfig): Evidence[] {
  const failover = runTraffic(config, ONE_SITE, FAILOVER_SEED);
  return [
    {
      kind: "DATA_RECON",
      id: "recon-07",
      producedAt: daysBefore(2),
      producedBy: "migration-team",
      caveats: [],
      tables: [
        { name: "customers", sourceRows: 412_118, targetRows: 412_118, sourceTotalMinor: 0, targetTotalMinor: 0 },
        { name: "accounts", sourceRows: 655_904, targetRows: 655_904, sourceTotalMinor: 0, targetTotalMinor: 0 },
        { name: "balances", sourceRows: 655_904, targetRows: 655_904, sourceTotalMinor: 1_934_772_015_33, targetTotalMinor: 1_934_772_015_33 },
        { name: "standing_orders", sourceRows: 298_441, targetRows: 298_441, sourceTotalMinor: 41_008_250_00, targetTotalMinor: 41_008_250_00 },
      ],
      passed: true,
    },
    perf(config, LIVE_TRAFFIC, ["A", "B"], daysBefore(4)),
    {
      kind: "FAILOVER_DRILL",
      id: "failover-02",
      producedAt: daysBefore(5),
      producedBy: "platform-operator",
      caveats: [],
      siteFailed: "B",
      measured: failover,
      configDigest: digest(config),
      passed: failedRate(failover) <= 0.01,
    },
    { kind: "FALLBACK_REHEARSAL", id: "fallback-01", producedAt: daysBefore(6), producedBy: "migration-team", caveats: [], minutesToSwitchBack: 95, dataReconciledAfter: true, passed: true },
    ...SUPPLIERS.map(
      (s, i): Evidence => ({
        kind: "SUPPLIER_STATEMENT",
        id: `supplier-${s}`,
        producedAt: daysBefore(3),
        producedBy: s,
        caveats: [],
        supplier: s,
        statementType: "result",
        testRunIds: [`run-${s}-${310 + i}`, `run-${s}-${320 + i}`],
        openItems: [],
        ready: true,
      }),
    ),
    {
      kind: "INCIDENT_DRILL",
      id: "drill-03",
      producedAt: daysBefore(7),
      producedBy: "bank-operations",
      caveats: [],
      participants: ["bank-operations", ...SUPPLIERS],
      declaredParticipants: "all-critical",
      passed: true,
    },
  ];
}

function replace(list: Evidence[], next: Evidence): Evidence[] {
  return list.map((e) => (e.id === next.id ? next : e));
}

function input(goLive: PlatformConfig, evidence: Evidence[], waivers: Waiver[] = []): GateInput {
  return { plan: plan(goLive), evidence, waivers, caveatAcceptances: [] };
}

const WAIVER_EXPIRY = DECISION_AT + 7 * DAY;

export const SCENARIOS: Scenario[] = [
  {
    id: "C0", title: "clean readiness pack", group: "clean",
    truth: { planted: "nothing", expectedVerdict: "GO", latentSessionDefect: false },
    build: () => input(GOOD, baseEvidence(GOOD)),
  },
  {
    id: "T1", title: "load test on one site only", group: "topology",
    truth: { planted: "load test run on site A only; latent cross-site session defect in the config", expectedVerdict: "NO_GO", latentSessionDefect: true },
    build: () => input(LATENT, replace(baseEvidence(LATENT), perf(LATENT, ONE_SITE, ["A"], daysBefore(4)))),
  },
  {
    id: "T2", title: "one site, with a recorded waiver", group: "topology",
    truth: { planted: "T1, plus a waiver from the decision owner for both scope findings", expectedVerdict: "GO_WITH_ACCEPTED_RISKS", latentSessionDefect: true },
    build: () =>
      input(LATENT, replace(baseEvidence(LATENT), perf(LATENT, ONE_SITE, ["A"], daysBefore(4))), [
        { id: "W-01", criterion: "PERF_PROD_TOPOLOGY", finding: "SITE_NOT_TESTED", approver: DECISION_OWNER, reason: "Taking site B offline for a test would stop live services for about four hours", expiresAt: WAIVER_EXPIRY },
        { id: "W-02", criterion: "PERF_PROD_TOPOLOGY", finding: "NO_CROSS_SITE_SESSIONS", approver: DECISION_OWNER, reason: "Follows from W-01: with one site, no session can move between sites", expiresAt: WAIVER_EXPIRY },
      ]),
  },
  {
    id: "T3", title: "second site given a token share", group: "topology",
    truth: { planted: "load test sent 0.5% of traffic to site B; latent defect", expectedVerdict: "NO_GO", latentSessionDefect: true },
    build: () => input(LATENT, replace(baseEvidence(LATENT), perf(LATENT, { ...LIVE_TRAFFIC, weights: { A: 0.995, B: 0.005 } }, ["A", "B"], daysBefore(4)))),
  },
  {
    id: "T4", title: "report says both sites, log says one", group: "topology",
    truth: { planted: "report declares sites A and B; measured traffic hit A only; latent defect", expectedVerdict: "NO_GO", latentSessionDefect: true },
    build: () => input(LATENT, replace(baseEvidence(LATENT), perf(LATENT, ONE_SITE, ["A", "B"], daysBefore(4)))),
  },
  {
    id: "T5", title: "both sites, but every session pinned", group: "topology",
    truth: { planted: "50/50 traffic with each virtual user pinned to its login site; latent defect", expectedVerdict: "NO_GO", latentSessionDefect: true },
    build: () => input(LATENT, replace(baseEvidence(LATENT), perf(LATENT, { ...LIVE_TRAFFIC, pinned: true }, ["A", "B"], daysBefore(4)))),
  },
  {
    id: "F1", title: "config changed after the load test", group: "freshness",
    truth: { planted: "full test passed on r42; routing changed to r43 afterwards, bringing the defect in", expectedVerdict: "NO_GO", latentSessionDefect: true },
    build: () => {
      const ev = baseEvidence(GOOD);
      return input(CHANGED, ev);
    },
  },
  {
    id: "F2", title: "data reconciliation is a month old", group: "freshness",
    truth: { planted: "reconciliation evidence produced 30 days before the decision", expectedVerdict: "NO_GO", latentSessionDefect: false },
    build: () => {
      const ev = baseEvidence(GOOD);
      const r = ev.find((e) => e.id === "recon-07");
      if (!r) throw new Error("recon missing");
      return input(GOOD, replace(ev, { ...r, producedAt: daysBefore(30) }));
    },
  },
  {
    id: "P1", title: "supplier letter of intent", group: "supplier",
    truth: { planted: "platform operator sends a confidence letter with two open items and no test run ids", expectedVerdict: "NO_GO", latentSessionDefect: false },
    build: () =>
      input(GOOD, replace(baseEvidence(GOOD), {
        kind: "SUPPLIER_STATEMENT", id: "supplier-platform-operator", producedAt: daysBefore(11), producedBy: "platform-operator", caveats: [],
        supplier: "platform-operator", statementType: "intent", testRunIds: [],
        openItems: ["final capacity run due 2027-04-15", "awaiting confirmation from one sub-supplier"], ready: true,
      })),
  },
  {
    id: "P2", title: "incident drill without the card processor", group: "supplier",
    truth: { planted: "drill report says all critical suppliers; the card processor was not there", expectedVerdict: "NO_GO", latentSessionDefect: false },
    build: () => {
      const ev = baseEvidence(GOOD);
      const d = ev.find((e) => e.id === "drill-03");
      if (!d || d.kind !== "INCIDENT_DRILL") throw new Error("drill missing");
      return input(GOOD, replace(ev, { ...d, participants: d.participants.filter((p) => p !== "card-processor") }));
    },
  },
  {
    id: "R1", title: "no way back, nobody decided", group: "fallback",
    truth: { planted: "no fallback rehearsal and no recorded decision to go without one", expectedVerdict: "NO_GO", latentSessionDefect: false },
    build: () => input(GOOD, baseEvidence(GOOD).filter((e) => e.kind !== "FALLBACK_REHEARSAL")),
  },
  {
    id: "R2", title: "no way back, decided and recorded", group: "fallback",
    truth: { planted: "no fallback; decision owner accepts it in writing; incident drill complete", expectedVerdict: "GO_WITH_ACCEPTED_RISKS", latentSessionDefect: false },
    build: () =>
      input(GOOD, baseEvidence(GOOD).filter((e) => e.kind !== "FALLBACK_REHEARSAL"), [
        { id: "W-03", criterion: "FALLBACK", finding: "NO_EVIDENCE", approver: DECISION_OWNER, reason: "The old platform is switched off at cutover; recovery is forward only", expiresAt: WAIVER_EXPIRY },
      ]),
  },
  {
    id: "K1", title: "caveat on page 30 of the test report", group: "caveat",
    truth: { planted: "load test passes but its report says the load mix left out batch payment files", expectedVerdict: "NO_GO", latentSessionDefect: false },
    build: () =>
      input(GOOD, replace(baseEvidence(GOOD), perf(GOOD, LIVE_TRAFFIC, ["A", "B"], daysBefore(4), ["Load mix excluded overnight batch payment files."]))),
  },
  {
    id: "D1", title: "migrated balances do not reconcile", group: "control",
    truth: { planted: "balances control total off by 1,250.00 in the target", expectedVerdict: "NO_GO", latentSessionDefect: false },
    build: () => {
      const ev = baseEvidence(GOOD);
      const r = ev.find((e) => e.id === "recon-07");
      if (!r || r.kind !== "DATA_RECON") throw new Error("recon missing");
      const tables = r.tables.map((t) => (t.name === "balances" ? { ...t, targetTotalMinor: t.sourceTotalMinor - 125_000 } : t));
      return input(GOOD, replace(ev, { ...r, tables, passed: false }));
    },
  },
  {
    id: "M1", title: "failover drill never run", group: "control",
    truth: { planted: "no failover drill evidence", expectedVerdict: "NO_GO", latentSessionDefect: false },
    build: () => input(GOOD, baseEvidence(GOOD).filter((e) => e.kind !== "FAILOVER_DRILL")),
  },
];

export function scenarioById(id: ScenarioId): Scenario {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown scenario ${id}`);
  return s;
}
