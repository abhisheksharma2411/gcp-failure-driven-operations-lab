# go-live-readiness-gates

Companion lab for **Article 28 — A Go-Live Decision Built on Evidence** in
*Real Fintech Problems on Google Cloud*.

**The claim it proves:** a go-live gate for a one-time migration should refuse
when any readiness criterion lacks fresh evidence of the production scope, and
should read that scope from what a test measured, not from what its report says.
A load test run on one site of two passes honestly, and the gate still refuses.

Synthetic data only. No cloud project, no credentials, no network.

```bash
make verify          # typecheck, 71 tests, report, determinism, secret scan
node scripts/gate.ts T1   # print the board summary for one scenario; exit 1 on NO-GO
```

## What is in it

| Path | What it does |
|---|---|
| `src/sim.ts` | A two-site platform: sessions, best-effort affinity, and one plantable defect (a session token the other site refuses) |
| `src/gate.ts` | Six criteria over evidence records: measured scope, config digest, age, statement of fact, caveats, waivers |
| `src/summary.ts` | The board summary, generated, with blocks, accepted risks and caveats before the criteria table |
| `src/baselines.ts` | Negative controls: a checklist gate, a declared-scope gate, and a one-line-per-criterion memo |
| `src/scenarios.ts` | 15 scenarios: a clean pack, 12 that must be refused, 2 that go with accepted risks |
| `src/oracle.ts` | A simulated go-live day on the live config, and a page-one visibility check, sharing no code with the gate |
| `results/` | `results.json`, `report.md`, and for five scenarios the generated summary (`<id>.md`) beside a one-line-per-criterion status memo (`<id>.memo.md`) |

## Results (Simulated result)

| Gate | Refused, of 12 that must be |
|---|---:|
| checklist: every report says PASS | 3 |
| declared scope and age | 5 |
| evidence gate | 12 |

The one-site load test (T1) ran 120,000 requests, all on site A, with 0 failed
sessions. The same configuration on a simulated two-site go-live day failed
4,451 of 20,000 sessions (22.26%).

## Tests

| File | Tests | Covers |
|---|---:|---|
| `tests/sim.test.ts` | 9 | the harness really produces the planted effects; digest has teeth |
| `tests/gate.test.ts` | 27 | every scenario's verdict and exact findings; waiver rules; measured not declared scope |
| `tests/controls.test.ts` | 6 | baselines per scenario; 3 / 5 / 12 |
| `tests/mutation.test.ts` | 15 | 12 mutations each reddening an exact set, 3 guards |
| `tests/oracle.test.ts` | 10 | go-live oracle, page-one oracle, and tests that each oracle has teeth |
| `tests/cli.test.ts` | 4 | exit 1 on NO-GO, 0 on GO, 2 on a usage error |

## Read next

- `docs/MODEL.md` — every way this model departs from reality.
- `docs/adr/` — three decisions that were argued over.
