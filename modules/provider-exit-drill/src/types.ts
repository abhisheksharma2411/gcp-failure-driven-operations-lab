// Shared types. Synthetic estate only: no real firm, provider account, contract
// or system appears anywhere in this module.

/** How the exit happens. */
// orderly  - the provider still runs: its export tools and control plane work,
//            and the firm moves out during a transition period.
// stressed - the provider is gone from day 0: nothing on it can be read or run.
//            Only what already sits outside the provider can be used.
export type Mode = "orderly" | "stressed";
export const MODES: readonly Mode[] = ["orderly", "stressed"];

/** The kinds of managed service in the synthetic estate. */
export type Kind =
  | "spanner"
  | "bigquery"
  | "cloud-sql"
  | "cloud-storage"
  | "cloud-run"
  | "pubsub"
  | "iam"
  | "cloud-kms";

/** What survives the move. See docs/MODEL.md for the source of each class. */
// open-format - the data leaves in a documented open format (Avro, Parquet,
//               SQL dump, objects, container images).
// rebuild     - nothing at rest to move, or nothing that works elsewhere:
//               the target is built again from scratch.
export type Portability = "open-format" | "rebuild";

export interface Resource {
  id: string;
  kind: Kind;
  functionId: string;
  region: string;
  /** Data at rest that must move, GiB. 0 for rebuild-only services. */
  sizeGiB: number;
  /** Days of engineering to make the target able to take this resource. */
  rebuildDays: number;
  /** Customer-managed key protecting it on the provider, if any. */
  keyId: string | null;
  /** Free-form labels. Deliberately excluded from the estate digest. */
  labels: Record<string, string>;
}

export interface BusinessFunction {
  id: string;
  name: string;
  /** Supports a critical or important function. The exit policy applies only to these. */
  critical: boolean;
  /** The transition period the plan must fit inside, days. A contract choice, not a rule. */
  budgetDays: number;
}

/** A copy kept outside the provider, for the stressed exit. */
export interface OffProviderCopy {
  resourceId: string;
  /** True when the key that decrypts the copy is held outside the provider. */
  keyHeldOffProvider: boolean;
}

/** The world as it really is. The drill measures part of it; the oracle reads all of it. */
export interface World {
  functions: BusinessFunction[];
  resources: Resource[];
  copies: OffProviderCopy[];
  /** Functions whose target loader parses 64-bit integers through a double (loses precision). */
  lossyLoaderFor: string[];
  /** Days an orderly export of a resource is blocked before someone fixes access. */
  exportBlockedDays: Record<string, number>;
}

/** The exit plan document for one function. */
export interface ExitPlan {
  functionId: string;
  /** Resources the plan names. The gate never trusts this list for coverage. */
  resources: string[];
  target: "alternative-provider" | "in-house";
}

export type Action = "export" | "transfer" | "rebuild" | "import" | "validate" | "cutover";
export type Place = "source-provider" | "off-provider";

export interface DrillStep {
  resourceId: string; // "*" for the function-wide cutover
  action: Action;
  ranOn: Place;
  startDay: number;
  endDay: number;
}

export interface Integrity {
  sourceRows: number;
  targetRows: number;
  sourceChecksum: string;
  targetChecksum: string;
}

/** One timed exit drill, as its logs record it. */
export interface DrillRecord {
  id: string;
  functionId: string;
  mode: Mode;
  /** Day the drill ran (integer day number; "today" is a parameter). */
  day: number;
  /** Digest of the plan plus the function's inventory slice at drill time. */
  estateDigest: string;
  /** GiB actually moved per resource. A resource absent here was not exercised. */
  movedGiB: Record<string, number>;
  steps: DrillStep[];
  completed: boolean;
  integrity: Record<string, Integrity>;
  /** Stressed drills only: whether each copy's key is held outside the provider. */
  copyKeyOffProvider: Record<string, boolean>;
  /** What the drill report says about itself. Only the baselines read these two. */
  reportedElapsedDays: number;
  reportSays: "PASS" | "FAIL";
}

/** One row of a register of information, reduced to the fields this lab uses. */
export interface RegisterRow {
  functionId: string;
  kind: Kind;
  provider: string;
  critical: boolean;
  location: string;
  /** The register template's field is a plain Yes/No on the existence of an exit plan. */
  exitPlan: "Yes" | "No";
  /** Not part of the official template: the evidence beside the Yes. */
  lastTestedOrderly: number | null;
  lastTestedStressed: number | null;
}

export interface Scenario {
  id: string;
  title: string;
  /** What is planted, in one line. */
  planted: string;
  mustRefuse: boolean;
  world: World;
  plans: ExitPlan[];
  drills: DrillRecord[];
  handRegister: RegisterRow[];
  today: number;
}

export type Check =
  | "NO_PLAN"
  | "NO_DRILL"
  | "DRILL_STALE"
  | "ESTATE_CHANGED"
  | "RESOURCE_NOT_EXERCISED"
  | "DRILL_UNDERSCALED"
  | "DRILL_INCOMPLETE"
  | "INTEGRITY_MISMATCH"
  | "OVER_BUDGET"
  | "STRESSED_USED_PROVIDER"
  | "KEY_HELD_BY_PROVIDER"
  | "REGISTER_GAP";

export const CHECKS: readonly Check[] = [
  "NO_PLAN",
  "NO_DRILL",
  "DRILL_STALE",
  "ESTATE_CHANGED",
  "RESOURCE_NOT_EXERCISED",
  "DRILL_UNDERSCALED",
  "DRILL_INCOMPLETE",
  "INTEGRITY_MISMATCH",
  "OVER_BUDGET",
  "STRESSED_USED_PROVIDER",
  "KEY_HELD_BY_PROVIDER",
  "REGISTER_GAP",
];

export interface Finding {
  check: Check;
  functionId: string;
  mode: Mode | null;
  detail: string;
}

export interface Policy {
  modes: readonly Mode[];
  /** "reviewed periodically": the oldest drill that still counts, days. */
  reviewPeriodDays: number;
  /** A drill must move at least this share of each resource's current data. */
  minVolumeRatio: number;
}

export const DEFAULT_POLICY: Policy = {
  modes: MODES,
  reviewPeriodDays: 365,
  minVolumeRatio: 0.9,
};
