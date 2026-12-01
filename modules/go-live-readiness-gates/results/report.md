# Go-live readiness gate - report

Simulated result. Synthetic platform, suppliers and data; decision time 2027-04-16 09:00 UTC. Regenerate with `make report`.

## Verdicts

| id | scenario | expected | evidence gate | checklist | declared scope | findings |
|---|---|---|---|---|---|---|
| C0 | clean readiness pack | GO | GO | GO | GO | - |
| T1 | load test on one site only | NO_GO | NO_GO | GO | NO_GO | PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS<br>PERF_PROD_TOPOLOGY:SITE_NOT_TESTED |
| T2 | one site, with a recorded waiver | GO_WITH_ACCEPTED_RISKS | GO_WITH_ACCEPTED_RISKS | GO | NO_GO | PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS(waived)<br>PERF_PROD_TOPOLOGY:SITE_NOT_TESTED(waived) |
| T3 | second site given a token share | NO_GO | NO_GO | GO | GO | PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS<br>PERF_PROD_TOPOLOGY:SITE_UNDERWEIGHT |
| T4 | report says both sites, log says one | NO_GO | NO_GO | GO | GO | PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS<br>PERF_PROD_TOPOLOGY:SITE_NOT_TESTED |
| T5 | both sites, but every session pinned | NO_GO | NO_GO | GO | GO | PERF_PROD_TOPOLOGY:NO_CROSS_SITE_SESSIONS |
| F1 | config changed after the load test | NO_GO | NO_GO | GO | GO | FAILOVER_DRILL:CONFIG_CHANGED<br>PERF_PROD_TOPOLOGY:CONFIG_CHANGED |
| F2 | data reconciliation is a month old | NO_GO | NO_GO | GO | NO_GO | DATA_RECONCILED:EVIDENCE_TOO_OLD |
| P1 | supplier letter of intent | NO_GO | NO_GO | GO | GO | SUPPLIER_EVIDENCE:NOT_A_STATEMENT_OF_FACT |
| P2 | incident drill without the card processor | NO_GO | NO_GO | GO | GO | INCIDENT_DRILL:PARTICIPANT_MISSING |
| R1 | no way back, nobody decided | NO_GO | NO_GO | NO_GO | NO_GO | FALLBACK:NO_EVIDENCE |
| R2 | no way back, decided and recorded | GO_WITH_ACCEPTED_RISKS | GO_WITH_ACCEPTED_RISKS | NO_GO | NO_GO | FALLBACK:NO_EVIDENCE(waived) |
| K1 | caveat on page 30 of the test report | NO_GO | NO_GO | GO | GO | PERF_PROD_TOPOLOGY:CAVEAT_UNACKNOWLEDGED |
| D1 | migrated balances do not reconcile | NO_GO | NO_GO | NO_GO | NO_GO | DATA_RECONCILED:RECON_MISMATCH |
| M1 | failover drill never run | NO_GO | NO_GO | NO_GO | NO_GO | FAILOVER_DRILL:NO_EVIDENCE |

## Load test versus simulated go-live day

| id | sites declared | requests A / B | sessions crossing sites | failed in test | report says | failed on go-live day |
|---|---|---|---:|---:|---|---:|
| C0 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| T1 | A | 120000 / 0 | 0 | 0 (0%) | PASS | 4451 (22.26%) |
| T2 | A | 120000 / 0 | 0 | 0 (0%) | PASS | 4451 (22.26%) |
| T3 | A+B | 119284 / 509 | 102 | 102 (0.51%) | PASS | 4451 (22.26%) |
| T4 | A+B | 120000 / 0 | 0 | 0 (0%) | PASS | 4451 (22.26%) |
| T5 | A+B | 60588 / 59412 | 0 | 0 (0%) | PASS | 4451 (22.26%) |
| F1 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 4451 (22.26%) |
| F2 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| P1 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| P2 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| R1 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| R2 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| K1 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| D1 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |
| M1 | A+B | 60026 / 59974 | 4549 | 0 (0%) | PASS | 0 (0%) |

## Detection: 12 scenarios that must be refused

| gate | refused | which |
|---|---:|---|
| checklist (reports say PASS) | 3 | R1, D1, M1 |
| declared scope and age | 5 | T1, F2, R1, D1, M1 |
| evidence gate | 12 | T1, T3, T4, T5, F1, F2, P1, P2, R1, K1, D1, M1 |

## Page one: caveats and waiver reasons visible

| id | items | in generated summary | in status memo |
|---|---:|---:|---:|
| T2 | 2 | 2 | 0 |
| R2 | 1 | 1 | 0 |
| K1 | 1 | 1 | 0 |

## Mutations

| mutation | scenarios reddened |
|---|---|
| no-site-check | T1, T2, T4 |
| declared-scope | T4 |
| no-share-check | T3 |
| no-cross-site-check | T1, T2, T3, T4, T5 |
| no-digest-check | F1 |
| no-age-check | F2 |
| trust-intent | P1 |
| no-participant-check | P2 |
| ignore-caveats | K1 |
| no-recon-compare | D1 |
| no-waivers | T2, R2 |
| missing-is-met | R1, R2, M1 |

Outcome oracle (go-live day, seed 909): 15 of 15 consistent - no plain GO where go-live breaks.
