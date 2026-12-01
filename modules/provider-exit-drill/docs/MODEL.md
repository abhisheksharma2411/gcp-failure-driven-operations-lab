# MODEL.md — where this model departs from reality

This module is a model of an exit drill, not an exit. Everything below is a
place where it is simpler, kinder or simply different from leaving a real
cloud provider. Read it before trusting any number in `results/`.

## The estate

- **Synthetic.** Four business functions, eleven resources, one region
  (`europe-west1`). No real firm, account, project or contract.
- **Kinds are labels, not APIs.** `spanner`, `bigquery`, `pubsub` and the rest
  are names with a portability class and four rates. No Google Cloud API is
  called; nothing here proves anything about how a product behaves.
- **The portability classes are a simplification of the documentation**, which
  the article cites: Spanner exports to Avro through Dataflow; BigQuery exports
  CSV, JSON, Avro and Parquet; Cloud SQL exports SQL dumps or CSV; Cloud Run
  accepts Docker and OCI images; Pub/Sub is consumed, not exported; Cloud KMS
  raw key material cannot be exported. "open-format" means the *data* leaves in
  a documented format. It never means the *behaviour* comes with it: schemas,
  queries, IAM, consistency and delivery semantics are all in `rebuildDays`.

## Time

- **Every rate is an assumption** (`src/estate.ts`), chosen so the example is
  readable. None is a published or measured Google Cloud throughput. Change one
  and every figure changes.
- **Rebuild days are inputs.** In a real drill they are the hardest number to
  know and the most likely to be wrong. Here they are given.
- **Each resource has its own pipe.** No shared bandwidth, no quota, no
  contention between transfers. A real exit shares network, people and
  target-side capacity; elapsed times here are optimistic.
- **Days are integers** and every step takes at least one day.
- **The target exists on day 0.** No procurement, no contract with the new
  provider, no account set-up, no security review of the target.
- **No notice periods or programme clocks.** The free data transfer programme's
  windows, contractual notice periods and regulator notifications are not in
  the schedule. The article discusses them; the model does not.
- **A resource the plan forgets is discovered when the planned work is done**
  (oracle only). That is a modelling choice; it could be found earlier or later.

## Data

- **Integrity is a 2,000-row sample** of 64-bit identifiers per table resource,
  not the table. The checksum is an order-independent sum of FNV-1a hashes: a
  change detector, not a security control.
- **One corruption class**: a target loader that parses 64-bit integers through
  an IEEE double. Real migrations corrupt data in many other ways (character
  sets, time zones, decimal precision, nulls, nested fields).
- **Off-provider copies are assumed current.** The model does not track how old a
  copy is, so it cannot show data lost between the last copy and the failure
  (the recovery point). A stressed exit from a week-old copy loses a week.
- **Keys are a boolean**: held outside the provider or not. Key rotation,
  escrow, HSM ceremonies and Cloud EKM's internal key material are not modelled.

## The gate

- **Thresholds are judgement**: 365 days, 90% of volume, both modes. Each is a
  policy number that belongs in a reviewed plan, not a regulatory figure.
- **The estate digest is strict.** Any change to a resource's identity, kind,
  region or key, or to the plan, makes old drills count for nothing. Labels and
  size do not count (size is checked separately by volume ratio).
- **The gate trusts the step log.** A drill log can be forged; the gate checks
  its content, not its provenance.
- **Non-critical functions are ignored entirely**, by design (the obligation the
  article discusses covers ICT services supporting critical or important
  functions).
- **NO_PLAN is redundant with NO_DRILL** in this model, because a drill needs a
  plan. The mutation table records this rather than hiding it.

## The oracle

- **It shares the world's parameters with the drill** (rates, sizes, rebuild
  days, cutover time). It does not share code: its schedule is a memoised
  longest path, the drill's is a forward pass, and it imports neither the gate,
  the drill, the digest, the rows nor the register. If a *rate* is wrong, both
  agree on the wrong number; if the *scheduling* is wrong, they disagree, and
  `sim.test.ts` checks they agree on the clean pack.
- **It knows the truth**, which no real firm does. That is what makes it an
  oracle and also why it is not a design: you cannot run it on your estate.
- **It cannot see policy.** Freshness, estate change and the register are
  obligations, not physics. Three mutations are therefore invisible to it, and
  four refusals (P1, P2, E1, R1) are cases it says would have worked.

## The register

- **A reduced illustration**, not the template in Commission Implementing
  Regulation (EU) 2024/2956. The official exit-plan field is a Yes/No on
  existence; this module keeps that field and adds two evidence columns of its
  own. Do not file this CSV with anyone.
- **One row per function and service kind.** The official register keys rows
  by contractual arrangement, provider and service, with many more fields.
