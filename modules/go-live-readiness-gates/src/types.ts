// Shared types. Synthetic world only: no real bank, supplier, customer or system
// appears in this module. Times are milliseconds since the epoch and are always
// passed in; nothing here reads the clock.

export type SiteId = "A" | "B";
export const SITES: readonly SiteId[] = ["A", "B"] as const;

/** Instant in milliseconds since the epoch. Always a parameter, never Date.now(). */
export type Instant = number;

/**
 * The part of the platform's configuration the model cares about. A session
 * token issued at one site is accepted at the other only when
 * `sessionReplication` is "cross-site". The planted defect is "none": every
 * request that lands on a site other than the login site fails.
 */
export interface PlatformConfig {
  version: string;
  sessionReplication: "cross-site" | "none";
  globalRoutingRules: string;
}

/** What a traffic run actually measured, read from its own request log. */
export interface Measured {
  sessions: number;
  requests: number;
  requestsBySite: Record<SiteId, number>;
  /** Sessions with at least one request served by a site other than the login site. */
  crossSiteSessions: number;
  failedSessions: number;
}

export type CriterionId =
  | "DATA_RECONCILED"
  | "PERF_PROD_TOPOLOGY"
  | "FAILOVER_DRILL"
  | "FALLBACK"
  | "SUPPLIER_EVIDENCE"
  | "INCIDENT_DRILL";

export const CRITERIA: readonly CriterionId[] = [
  "DATA_RECONCILED",
  "PERF_PROD_TOPOLOGY",
  "FAILOVER_DRILL",
  "FALLBACK",
  "SUPPLIER_EVIDENCE",
  "INCIDENT_DRILL",
] as const;

export type FindingCode =
  | "NO_EVIDENCE" // nothing recorded for the criterion
  | "RECON_MISMATCH" // source and target counts or control totals differ
  | "TEST_FAILED" // the measurement itself is outside its threshold
  | "SITE_NOT_TESTED" // a production site served no test traffic
  | "SITE_UNDERWEIGHT" // a production site served a token share of test traffic
  | "NO_CROSS_SITE_SESSIONS" // too few sessions ever moved between sites
  | "CONFIG_CHANGED" // the tested configuration is not the one going live
  | "EVIDENCE_TOO_OLD" // older than the plan allows
  | "NOT_A_STATEMENT_OF_FACT" // supplier evidence is intent, or has open items
  | "SUPPLIER_MISSING" // a critical supplier gave no evidence at all
  | "PARTICIPANT_MISSING" // a critical supplier was not in the incident drill
  | "CAVEAT_UNACKNOWLEDGED"; // evidence carries a caveat nobody accepted

interface EvidenceBase {
  id: string;
  producedAt: Instant;
  producedBy: string;
  /** Free-text limits the producer wrote down. They must reach the decision. */
  caveats: string[];
}

export interface ReconTable {
  name: string;
  sourceRows: number;
  targetRows: number;
  sourceTotalMinor: number;
  targetTotalMinor: number;
}

export interface DataReconEvidence extends EvidenceBase {
  kind: "DATA_RECON";
  tables: ReconTable[];
  /** The producer's own verdict. The gate recomputes it and does not read this. */
  passed: boolean;
}

export interface PerfTestEvidence extends EvidenceBase {
  kind: "PERF_TEST";
  /** What the test report says it covered. The gate does not read this. */
  declaredSites: SiteId[];
  measured: Measured;
  configDigest: string;
  passed: boolean;
}

export interface FailoverDrillEvidence extends EvidenceBase {
  kind: "FAILOVER_DRILL";
  siteFailed: SiteId;
  measured: Measured;
  configDigest: string;
  passed: boolean;
}

export interface FallbackRehearsalEvidence extends EvidenceBase {
  kind: "FALLBACK_REHEARSAL";
  minutesToSwitchBack: number;
  dataReconciledAfter: boolean;
  passed: boolean;
}

export interface SupplierStatementEvidence extends EvidenceBase {
  kind: "SUPPLIER_STATEMENT";
  supplier: string;
  /** "result": reports tests already run, with ids. "intent": says what will be done. */
  statementType: "result" | "intent";
  testRunIds: string[];
  openItems: string[];
  ready: boolean;
}

export interface IncidentDrillEvidence extends EvidenceBase {
  kind: "INCIDENT_DRILL";
  participants: string[];
  /** What the drill report claims about who took part. The gate does not read this. */
  declaredParticipants: "all-critical" | string[];
  passed: boolean;
}

export type Evidence =
  | DataReconEvidence
  | PerfTestEvidence
  | FailoverDrillEvidence
  | FallbackRehearsalEvidence
  | SupplierStatementEvidence
  | IncidentDrillEvidence;

/** A named person accepting a named finding, recorded before the decision. */
export interface Waiver {
  id: string;
  criterion: CriterionId;
  finding: FindingCode;
  approver: string;
  reason: string;
  expiresAt: Instant;
}

export interface CaveatAcceptance {
  evidenceId: string;
  caveat: string;
  approver: string;
}

/** The written plan the evidence is judged against. */
export interface ReadinessPlan {
  productionSites: SiteId[];
  /** The configuration that will be live at cutover, read from the platform itself. */
  goLiveConfig: PlatformConfig;
  decisionAt: Instant;
  maxEvidenceAgeDays: number;
  minSessions: number;
  minSiteShare: number;
  minCrossSiteSessions: number;
  maxFailedSessionRate: number;
  fallbackMaxMinutes: number;
  reconTables: string[];
  criticalSuppliers: string[];
  /** People allowed to accept a risk. Anyone else's waiver is ignored. */
  riskApprovers: string[];
}

export interface GateInput {
  plan: ReadinessPlan;
  evidence: Evidence[];
  waivers: Waiver[];
  caveatAcceptances: CaveatAcceptance[];
}
