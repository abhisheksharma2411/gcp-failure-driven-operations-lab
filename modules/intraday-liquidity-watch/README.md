# intraday-liquidity-watch

Companion lab for **Article 31 — Watching Intraday Liquidity in Near Real Time**
in *Real Fintech Problems on Google Cloud*.

**The claim it proves:** a watcher over an at-least-once payment feed can tell a
person about a synthetic outflow surge within five minutes of the true crossing,
at every level, and duplicate copies of payments do not inflate its totals, as
long as it counts each payment once by the id the *source* gave it and puts each
payment in the minute it happened. Two simpler ways of counting, summing rows
and deduplicating on the Pub/Sub message id, page ALERT on a calm day.

Synthetic data only. No cloud project, no credentials, no network.

```bash
make verify     # typecheck, 53 tests, report, determinism, secret scan
```

## What is in it

| Path | What it does |
|---|---|
| `src/world.ts` | A synthetic bank's payment day, planted surges, and every copy a pipeline delivers: subscription duplicates, publisher retries, continuous-query reprocessing, pull redeliveries, a file feed, an outage |
| `src/watcher.ts` | The design: dedup on the source event id, event-time minute buckets, 60-minute outflow, position, runway, top-ten concentration, levels with hysteresis, per-feed staleness |
| `src/baselines.ts` | Negative controls: B1 sums rows by commit minute (a TUMBLE-style window); B2 dedups on the message id (exactly-once on the last hop) |
| `src/sim.ts` | Runs a scenario tick by tick, including a watcher restart with a rebuild from the raw table |
| `src/oracle.ts` | Truth and *what an exact watcher could know*, from sorted arrays and prefix sums; imports nothing from the watcher |
| `src/scenarios.ts` | 10 scenarios with expectations written before any run |
| `src/verdict.ts` | Checks a run against its expectations; 8 mutations of the design |
| `src/example.ts` | The article's worked example: four payments, eight copies |
| `results/` | `results.json` and `report.md` |

## Results (Simulated result)

| Scenario | Design | B1 sum the rows | B2 dedup on message id |
|---|---|---|---|
| D1 calm day, heavy duplicates (true peak 60-min outflow 3.52%) | NORMAL all day, over-count $0 | ALERT at 10:48, peak 8.57%, over-count $497.9m | ALERT at 10:48, peak 8.51%, over-count $476.3m |
| S3 broad run with duplicates (true peak 31.87%) | told 120 / 120 / 180 s after the true WATCH / ALERT / ESCALATE crossings; over-count $0 | peak 52.09%, over-count $1,940.1m | peak 52.03%, over-count $1,917.1m |

Limits the module measures rather than hides: a wire feed that lands as a file
every 20 minutes delays the first alert by 20 minutes (L1); a 40-minute outage
delays ESCALATE by 25 minutes, though STALE is told 8 minutes in (F1).

## Tests

| File | Tests | Covers |
|---|---:|---|
| `tests/harness.test.ts` | 8 | the generator really plants each duplicate type; oracle totals equal the generator's own ledger; determinism |
| `tests/watcher.test.ts` | 9 | dedup, conflicts, event time, half-open windows, staleness, hysteresis, concentration, position; the worked example |
| `tests/oracle.test.ts` | 5 | the oracle imports nothing from the watcher; it catches a $1 error; known vs truth |
| `tests/scenarios.test.ts` | 16 | every scenario's expectations; the headline claims and limits as named tests |
| `tests/baselines.test.ts` | 4 | B1 and B2 page on D1, stay calm on C0, over-count on S3 |
| `tests/mutation.test.ts` | 11 | 8 mutations each reddening an exact set of scenarios and checks, 3 guards |

## Read next

- `docs/MODEL.md` — every way this model departs from reality.
- `docs/adr/` — four decisions that were argued over.
