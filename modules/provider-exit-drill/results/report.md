# Provider exit drill - results

Simulated result. Synthetic estate, synthetic drills, assumed transfer rates. Regenerate with `make report`.

Today is day 1000. A drill counts for 365 days and must move at least 90% of each resource's data. Required modes: orderly, stressed.

## Scenarios

| ID | Scenario | Must | Evidence gate | Register says Yes | Self-reported drill | Provider-loss day fails |
|---|---|---|---|---|---|---|
| C0 | Clean estate | pass | PASS | PASS | PASS | none |
| N1 | Untested non-critical function | pass | PASS | PASS | PASS | none |
| D1 | Label-only change after the drill | pass | PASS | PASS | PASS | none |
| P0 | No plan | refuse | FAIL | FAIL | FAIL | AUTH/stressed |
| P1 | Paper plan | refuse | FAIL | PASS | FAIL | none |
| P2 | Stale drill | refuse | FAIL | PASS | FAIL | none |
| P3 | Forgotten resource | refuse | FAIL | PASS | PASS | PAY/orderly, PAY/stressed |
| P4 | Sample-sized drill | refuse | FAIL | PASS | PASS | AML/orderly, AML/stressed |
| P5 | Honest drill, over budget | refuse | FAIL | PASS | FAIL | PAY/orderly, PAY/stressed |
| P6 | Rounded identifiers | refuse | FAIL | PASS | PASS | AML/orderly, AML/stressed |
| P7 | Drill stopped | refuse | FAIL | PASS | FAIL | AUTH/orderly, AUTH/stressed |
| E1 | Key replaced after the drill | refuse | FAIL | PASS | PASS | none |
| S1 | Stressed drill on a live provider | refuse | FAIL | PASS | PASS | PAY/stressed |
| S2 | Copy outside, key inside | refuse | FAIL | PASS | PASS | AML/stressed |
| S3 | Orderly only | refuse | FAIL | PASS | PASS | AML/stressed |
| R1 | Register gap | refuse | FAIL | PASS | PASS | none |

## Findings

### C0 - Clean estate

Planted: nothing planted: every critical function drilled in both modes, on day 940, at full volume.

- no findings

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### N1 - Untested non-critical function

Planted: Marketing analytics has no plan and no drill; it is not critical.

- no findings

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### D1 - Label-only change after the drill

Planted: pay-ledger relabelled after the drill; nothing about the exit changed.

- no findings

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### P0 - No plan

Planted: Customer login has no exit plan and no copy outside the provider; the register says No.

- `NO_PLAN` AUTH: Customer login supports a critical function and has no exit plan

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok, after discovering auth-db, auth-iam, auth-api); AUTH/stressed FAILS (- of 45 days; auth-api: no copy outside the provider).

### P1 - Paper plan

Planted: Transaction monitoring has a plan and a Yes in the register, and has never been drilled.

- `NO_DRILL` AML/orderly: no orderly exit drill on record
- `NO_DRILL` AML/stressed: no stressed exit drill on record

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### P2 - Stale drill

Planted: Customer login was last drilled 480 days ago.

- `DRILL_STALE` AUTH/orderly: newest orderly drill is 480 days old (limit 365)
- `DRILL_STALE` AUTH/stressed: newest stressed drill is 480 days old (limit 365)

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### P3 - Forgotten resource

Planted: the payment plan never names the Pub/Sub topic pay-events, so the drill never touches it.

- `RESOURCE_NOT_EXERCISED` PAY/orderly: pay-events (pubsub) exists in the inventory and the drill never touched it
- `RESOURCE_NOT_EXERCISED` PAY/stressed: pay-events (pubsub) exists in the inventory and the drill never touched it

Provider-loss day: PAY/orderly FAILS (64 of 60 days; takes 64 days against 60); PAY/stressed FAILS (64 of 60 days; takes 64 days against 60); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### P4 - Sample-sized drill

Planted: the 160 TiB warehouse was drilled on a 10% sample.

- `DRILL_UNDERSCALED` AML/orderly: aml-warehouse: drill moved 16384 GiB of 163840 GiB (10%)
- `DRILL_UNDERSCALED` AML/orderly: aml-scoring: drill moved 0.2 GiB of 2 GiB (10%)
- `DRILL_UNDERSCALED` AML/stressed: aml-warehouse: drill moved 16384 GiB of 163840 GiB (10%)
- `DRILL_UNDERSCALED` AML/stressed: aml-scoring: drill moved 0.2 GiB of 2 GiB (10%)

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly FAILS (122 of 60 days; takes 122 days against 60); AML/stressed FAILS (102 of 60 days; takes 102 days against 60); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### P5 - Honest drill, over budget

Planted: rebuilding the ledger's schema and queries on the target takes 70 days; the drill says so.

- `OVER_BUDGET` PAY/orderly: measured 79 days against a 60-day transition period
- `OVER_BUDGET` PAY/stressed: measured 79 days against a 60-day transition period

Provider-loss day: PAY/orderly FAILS (79 of 60 days; takes 79 days against 60); PAY/stressed FAILS (79 of 60 days; takes 79 days against 60); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### P6 - Rounded identifiers

Planted: the warehouse's target loader reads 64-bit ids through a double; row counts match, values do not.

- `INTEGRITY_MISMATCH` AML/orderly: aml-warehouse: rows 2000->2000, checksum e2336cbf->96aac21e
- `INTEGRITY_MISMATCH` AML/stressed: aml-warehouse: rows 2000->2000, checksum e2336cbf->96aac21e

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly FAILS (47 of 60 days; restored data differs from the source (64-bit identifiers rounded)); AML/stressed FAILS (47 of 60 days; restored data differs from the source (64-bit identifiers rounded)); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### P7 - Drill stopped

Planted: rebuilding access control on the target did not converge; the drill was stopped on day 40.

- `DRILL_INCOMPLETE` AUTH/orderly: drill AUTH-orderly-940 stopped before cutover
- `DRILL_INCOMPLETE` AUTH/stressed: drill AUTH-stressed-940 stopped before cutover

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly FAILS (122 of 45 days; takes 122 days against 45); AUTH/stressed FAILS (122 of 45 days; takes 122 days against 45).

### E1 - Key replaced after the drill

Planted: the ledger moved to a new key after the drill; the export identity lacks access for 3 days.

- `ESTATE_CHANGED` PAY/orderly: drill ran on fnv1a:005fa29b; the estate is now fnv1a:7cd90660
- `ESTATE_CHANGED` PAY/stressed: drill ran on fnv1a:005fa29b; the estate is now fnv1a:7cd90660

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### S1 - Stressed drill on a live provider

Planted: no ledger copy exists outside; the stressed drill exported from live Spanner.

- `STRESSED_USED_PROVIDER` PAY/stressed: stressed drill depended on the provider: export pay-api, transfer pay-api, export pay-ledger, transfer pay-ledger

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed FAILS (- of 60 days; pay-ledger: no copy outside the provider); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### S2 - Copy outside, key inside

Planted: the warehouse copy sits outside the provider, encrypted under a key only the provider holds.

- `KEY_HELD_BY_PROVIDER` AML/stressed: aml-warehouse: the off-provider copy can only be decrypted with a key the provider holds

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed FAILS (- of 60 days; aml-warehouse: copy outside the provider, key inside it); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### S3 - Orderly only

Planted: no warehouse copy outside the provider, so no stressed drill was possible.

- `NO_DRILL` AML/stressed: no stressed exit drill on record

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed FAILS (- of 60 days; aml-warehouse: no copy outside the provider); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

### R1 - Register gap

Planted: the hand-kept register has no row for the key service behind payments.

- `REGISTER_GAP` PAY: hand-kept register has no row for cloud-kms supporting PAY

Provider-loss day: PAY/orderly ok (49 of 60 days; ok); PAY/stressed ok (49 of 60 days; ok); AML/orderly ok (47 of 60 days; ok); AML/stressed ok (47 of 60 days; ok); AUTH/orderly ok (22 of 45 days; ok); AUTH/stressed ok (22 of 45 days; ok).

## Detection

| Gate | Refused (must refuse) | Passed (must pass) | Passed although the provider-loss day fails |
|---|---|---|---|
| Register says Yes | 1 of 13 | 3 of 3 | 8 (P3, P4, P5, P6, P7, S1, S2, S3) |
| Self-reported drill | 5 of 13 | 3 of 3 | 6 (P3, P4, P6, S1, S2, S3) |
| Evidence gate | 13 of 13 | 3 of 3 | 0 (none) |

Refused by the evidence gate although the provider-loss day succeeds (unproven, not broken): P1, P2, E1, R1.

## Mutations: each check switched off in turn

| Check off | Must-refuse scenarios that turn PASS | Caught by the oracle | Clean pack still passes |
|---|---|---|---|
| `NO_PLAN` | none | none | yes |
| `NO_DRILL` | P1, S3 | S3 | yes |
| `DRILL_STALE` | P2 | none | yes |
| `ESTATE_CHANGED` | E1 | none | yes |
| `RESOURCE_NOT_EXERCISED` | P3 | P3 | yes |
| `DRILL_UNDERSCALED` | P4 | P4 | yes |
| `DRILL_INCOMPLETE` | P7 | P7 | yes |
| `INTEGRITY_MISMATCH` | P6 | P6 | yes |
| `OVER_BUDGET` | P5 | P5 | yes |
| `STRESSED_USED_PROVIDER` | S1 | S1 | yes |
| `KEY_HELD_BY_PROVIDER` | S2 | S2 | yes |
| `REGISTER_GAP` | R1 | none | yes |

## Timed drills, clean pack (C0)

| Function | Mode | Measured elapsed (days) | Transition period (days) | Provider-loss day (days) |
|---|---|---|---|---|
| PAY | orderly | 49 | 60 | 49 |
| PAY | stressed | 49 | 60 | 49 |
| AML | orderly | 47 | 60 | 47 |
| AML | stressed | 47 | 60 | 47 |
| AUTH | orderly | 22 | 45 | 22 |
| AUTH | stressed | 22 | 45 | 22 |

Lossy loader (P6): 1987 of 2000 sample identifiers in aml-warehouse change when parsed through a double; the row count does not.
