// The synthetic estate and its physics: how fast each kind of data moves.
//
// Every rate below is an ASSUMPTION chosen to make a readable example, not a
// measured or published Google Cloud throughput. Change them and every figure in
// results/ changes with them. docs/MODEL.md says what each one stands for.

import type { BusinessFunction, Kind, Portability, Resource, World } from "./types.ts";

/** GiB per day for each step, by kind. 0 means the step does not apply. */
export interface Rates {
  export: number;
  transfer: number;
  import: number;
  validate: number;
}

export const RATES: Record<Kind, Rates> = {
  spanner: { export: 2048, transfer: 4096, import: 1024, validate: 8192 },
  bigquery: { export: 8192, transfer: 4096, import: 4096, validate: 8192 },
  "cloud-sql": { export: 400, transfer: 4096, import: 400, validate: 8192 },
  "cloud-storage": { export: 16384, transfer: 4096, import: 8192, validate: 8192 },
  "cloud-run": { export: 1000, transfer: 4096, import: 1000, validate: 8192 },
  pubsub: { export: 0, transfer: 0, import: 0, validate: 0 },
  iam: { export: 0, transfer: 0, import: 0, validate: 0 },
  "cloud-kms": { export: 0, transfer: 0, import: 0, validate: 0 },
};

/** Kinds that hold rows; the integrity check counts and checksums these. */
export const TABLE_KINDS: readonly Kind[] = ["spanner", "bigquery", "cloud-sql"];

/** Days the final switch of traffic takes, once everything is validated. */
export const CUTOVER_DAYS = 2;

/** What survives the move, by kind (sources in docs/MODEL.md). */
export const PORTABILITY: Record<Kind, Portability> = {
  spanner: "open-format", // Avro export via Dataflow; schema and queries are rebuilt
  bigquery: "open-format", // CSV, JSON, Avro, Parquet; SQL and jobs are rebuilt
  "cloud-sql": "open-format", // SQL dump or CSV
  "cloud-storage": "open-format", // objects are files
  "cloud-run": "open-format", // OCI / Docker images; service config is rebuilt
  pubsub: "rebuild", // not a data store: consumed, not exported
  iam: "rebuild", // policies can be listed, their meaning does not port
  "cloud-kms": "rebuild", // raw key material cannot be exported
};

export const PROVIDER = "Google Cloud (synthetic contract)";

export const FUNCTIONS: BusinessFunction[] = [
  { id: "PAY", name: "Payment initiation", critical: true, budgetDays: 60 },
  { id: "AML", name: "Transaction monitoring", critical: true, budgetDays: 60 },
  { id: "AUTH", name: "Customer login", critical: true, budgetDays: 45 },
  { id: "MKT", name: "Marketing analytics", critical: false, budgetDays: 120 },
];

const r = (
  id: string,
  kind: Kind,
  functionId: string,
  sizeGiB: number,
  rebuildDays: number,
  keyId: string | null = null,
): Resource => ({
  id,
  kind,
  functionId,
  region: "europe-west1",
  sizeGiB,
  rebuildDays,
  keyId,
  labels: { owner: `team-${functionId.toLowerCase()}` },
});

export function baseResources(): Resource[] {
  return [
    r("pay-api", "cloud-run", "PAY", 2, 10),
    r("pay-ledger", "spanner", "PAY", 6144, 40, "k-ledger-1"),
    r("pay-events", "pubsub", "PAY", 0, 15),
    r("pay-keys", "cloud-kms", "PAY", 0, 3),
    r("aml-warehouse", "bigquery", "AML", 40960, 30, "k-aml-1"),
    r("aml-scoring", "cloud-run", "AML", 2, 10),
    r("auth-db", "cloud-sql", "AUTH", 200, 5),
    r("auth-iam", "iam", "AUTH", 0, 20),
    r("auth-api", "cloud-run", "AUTH", 1, 8),
    r("mkt-lake", "cloud-storage", "MKT", 12288, 5),
    r("mkt-bi", "bigquery", "MKT", 2048, 10),
  ];
}

/** A clean world: every data resource has an off-provider copy under a key held outside. */
export function baseWorld(): World {
  const resources = baseResources();
  return {
    functions: FUNCTIONS.map((f) => ({ ...f })),
    resources,
    copies: resources
      .filter((x) => x.sizeGiB > 0)
      .map((x) => ({ resourceId: x.id, keyHeldOffProvider: true })),
    lossyLoaderFor: [],
    exportBlockedDays: {},
  };
}

export function resourcesOf(world: World, functionId: string): Resource[] {
  return world.resources.filter((x) => x.functionId === functionId);
}

export function cloneWorld(w: World): World {
  return JSON.parse(JSON.stringify(w)) as World;
}
