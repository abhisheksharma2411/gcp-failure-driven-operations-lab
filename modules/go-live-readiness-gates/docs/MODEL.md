# What this model is, and every way it departs from reality

This module models one decision: whether a one-time migration may go live,
judged from evidence records. It is synthetic. No real bank, supplier, platform,
customer or regulator record appears in it. Nothing runs on Google Cloud.

## The platform simulator (`src/sim.ts`)

- **Two sites, one defect.** The only defect the simulator can express is a
  session token that one site issues and the other refuses
  (`sessionReplication: "none"`). Real platforms fail in many more ways:
  capacity, timeouts, connection pools, DNS, certificates, data skew. A gate that
  catches this one defect is not shown to catch others.
- **Routing is a coin.** A follow-up request stays on its site with probability
  0.9 and otherwise is routed again by weight. Real global load balancers route
  by proximity, capacity, health and the configured affinity mode. Google
  documents session affinity as best-effort; the 0.9 is my choice, not a
  measured figure, and the 22.26% go-live failure rate follows from it and from
  five follow-up requests per session.
- **No capacity.** One site carrying all traffic never slows down. The real
  argument that a single-site test proves capacity for two sites is not modelled
  either way.
- **No time.** A session is a sequence of requests with no clock, no timeouts
  and no retries. A failed request ends the session; real users retry, and
  retries add load.
- **The failover drill starts new sessions on the surviving site.** It never
  moves an in-flight session between sites, so it cannot see the planted
  defect. That is a modelling choice and it matches one plausible drill design,
  not a claim about how any real drill was run.

## The gate (`src/gate.ts`)

- **Latest evidence wins.** For each criterion the newest record is judged. A
  producer who files a fresh passing record after a failing one replaces it.
  Real evidence stores should keep both and make supersession explicit.
- **The incident drill's outcome is self-reported.** The gate checks who took
  part (measured from the participant list) but reads the drill's own `passed`
  flag. There is a test that says so.
- **Supplier evidence is judged by shape.** A statement counts as fact if it is
  of type `result`, lists test run ids and has no open items. The gate does not
  open the runs. A supplier could list run ids that prove nothing.
- **Caveats are matched as exact strings.** A reworded caveat needs a new
  acceptance.
- **The config digest is FNV-1a over canonical JSON.** It detects change; it is
  not collision-resistant. Production would hash the rendered resources with
  SHA-256 and read the live configuration from the service APIs.
- **Data reconciliation is counts and control totals per table.** Real migration
  verification also compares sampled rows, reference data, derived balances
  and the items deliberately filtered out.
- **Thresholds are judgement**: 14 days maximum age, 30% minimum site share,
  1,000 cross-site sessions, 1% failed sessions, 120 minutes to switch back.

## The oracles (`src/oracle.ts`)

- **The go-live oracle uses the same simulator as the tests that produced the
  evidence.** It shares no code with the gate, but it shares the world. If the
  simulator were wrong about how sessions move, both the evidence and the oracle
  would be wrong together. The oracle proves the gate is consistent with this
  world, not that this world is right.
- **Truth labels are hand-written** in `src/scenarios.ts`, and a test checks
  them against the simulator (`latentSessionDefect` must equal *go-live breaks*).

## The baselines (`src/baselines.ts`)

- The checklist and declared-scope gates are my construction of what a careful
  team might run. They are not taken from any real bank's process, and the
  numbers they catch (3 and 5 of 12) depend on the scenarios I chose.

## What is not modelled at all

The database migration itself (Database Migration Service, Datastream),
reverse replication, people, meetings, the board, regulators, contracts, and
time pressure. The gate does not decide whether to migrate; it decides whether
the evidence supports the claim that the programme is ready.
