# provider-exit-drill

Companion lab for Article 33, *Prove You Can Leave Your Cloud Provider*.

**Claim it proves:** an exit gate that reads drill evidence fails whenever a
critical function lacks a tested path out, in an orderly exit *and* a stressed
one (the provider gone on day 0), while a register that says "exit plan: Yes"
and a drill report that says PASS both miss most of the ways that can be untrue.

Synthetic data only. No cloud project, no credentials, no network, no runtime
dependencies.

```
make verify        typecheck, 87 tests, report, determinism check, secret scan
make report        regenerate results/ (byte-identical on re-run)
node scripts/exit-gate.ts S2    one scenario; exit 1 on FAIL, 2 on a usage error
```

Node 22.18+ runs the TypeScript directly. `npm install` is needed only for the
strict typecheck (`typescript` and `@types/node`, dev only).

## What is in it

| File | What it does |
|---|---|
| `src/estate.ts` | the synthetic estate: 4 functions, 11 resources, assumed rates, portability classes |
| `src/drill.ts` | a timed exit drill, simulated as a forward pass over the plan's resources |
| `src/gate.ts` | the exit gate: 12 checks per critical function and mode |
| `src/register.ts` | the register of information generated from inventory, plans and drills |
| `src/baselines.ts` | two simpler gates used as negative controls |
| `src/oracle.ts` | the provider-loss day: an independent oracle over the whole world |
| `src/scenarios.ts` | 16 scenarios: 3 must pass, 13 plant one gap each |
| `docs/MODEL.md` | every way this departs from reality |
| `docs/adr/` | four decisions and what the alternatives would have cost |

## The result in one table

Simulated result, from `results/report.md`.

| Gate | Refuses (of 13 planted gaps) | Passes although the provider-loss day fails |
|---|---|---|
| Register says Yes | 1 | 8 |
| Self-reported drill | 5 | 6 |
| Evidence gate | 13 | 0 |

Four of the evidence gate's refusals are cases the oracle says would have
worked (never drilled, drilled 480 days ago, a key changed since, a register row
missing). They are unproven, not broken; ADR-003 keeps them on purpose.

## The three rules

1. **Coverage comes from the inventory**, not from the plan's own list (P3).
2. **Elapsed time comes from the drill's step log**, not its report (P5).
3. **A stressed path uses nothing on the provider**: no step that ran there
   (S1), no copy whose key only the provider holds (S2), and there must be one
   at all (S3).

## Tests

`tests/sim.test.ts` guards the harness (planted effects exist before any gate
runs; the two schedulers agree; the oracle imports nothing it checks).
`gate.test.ts` pins every scenario's exact findings. `controls.test.ts` pins the
baselines. `mutation.test.ts` switches each of the 12 checks off and requires an
exact set of scenarios to turn green; one check (NO_PLAN) is redundant with
NO_DRILL and the test says so. `oracle.test.ts` checks the gate never passes
where the provider-loss day fails, and that the oracle has teeth.
`register.test.ts` and `cli.test.ts` cover the register and the exit codes.

Every figure is a simulated result. This is an engineering model, not legal
advice, and not a description of any provider's contract terms.
