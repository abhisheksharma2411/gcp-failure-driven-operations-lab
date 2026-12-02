# gcp-failure-driven-operations-lab

Runnable labs for the operations half of *Failure-Driven Architecture on
Google Cloud*.

Each module is small, runs in one command, needs no cloud project, and proves
one specific claim from its companion article.

| Module | Article | Proves |
|---|---|---|
| [`risk-gated-release`](modules/risk-gated-release) | 4 — Safe global releases | Required release gates follow blast radius rather than change type, and staging bounds exposure when a change is wrong |
| [`recovery-plane`](modules/recovery-plane) | 5 — Out-of-band recovery | A recovery step that depends on the domain it repairs cannot run when it is needed, and independence must be derived from the graph rather than declared |
| [`recovery-factory`](modules/recovery-factory) | 6 — Tested disaster recovery | A backup job completing is not evidence of recoverability; provenance is checked rather than exit codes trusted, and completion is independent of correctness |
| [`landing-zone-controls`](modules/landing-zone-controls) | 9 — Zero-trust landing zone | A guardrail suite that only checks refusals is maximally green on a platform nobody can use, so guardrails and the developer golden path are validated in the same run |
| [`money-movement-observability`](modules/money-movement-observability) | 22 — Observability for money movement | A synthetic flow can be green on every technical SLO while the ledger does not balance, so business invariants are monitored as first-class signals |
| [`go-live-readiness-gates`](modules/go-live-readiness-gates) | 28 — A Go-Live Decision Built on Evidence | A go-live gate refuses when any readiness criterion lacks fresh evidence of the production scope, read from measured traffic; a load test on one site of two passes honestly and is still refused |
| [`provider-exit-drill`](modules/provider-exit-drill) | 33 — Prove You Can Leave Your Cloud Provider | An exit gate fails when any critical function lacks a tested path out in an orderly and a stressed exit, reading coverage from the inventory and time from the drill log; a register Yes and a self-reported drill pass most planted gaps |
| [`intraday-liquidity-watch`](modules/intraday-liquidity-watch) | 31 — Watching Intraday Liquidity in Near Real Time | A watcher over an at-least-once payment feed tells a person about a synthetic outflow surge within five minutes of the true crossing, and duplicate deliveries do not inflate its totals, because it counts each payment once by its source id in the minute it happened; summing rows or deduplicating on message ids pages ALERT on a calm day |

Planned, created only when the first article that needs them is written:
zero-trust landing zone (Article 9) and payment observability (Article 22). An empty
repository is not a contribution.

## Running anything here

```bash
cd modules/<module>
make verify
```

No credentials, no network, no billing account.

## Licence

Apache-2.0.
