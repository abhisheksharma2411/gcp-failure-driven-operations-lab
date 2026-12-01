# ADR-002: What a waiver can accept, and what it cannot

## Status

Accepted, 2026-11-30.

## Context

A gate that can never be overridden gets bypassed. Real programmes run out of
time, and some risks are worth taking: scenario T2 tests on one site because
taking the second site down would stop live services. The question is how an
exception is taken, by whom, and what it does to the record.

## Decision

1. A finding is accepted only by a waiver naming the criterion and the finding
   code, from an approver on the plan's `riskApprovers` list, with a non-empty
   reason and an expiry after the decision time. Anyone else's waiver is ignored
   (tests: unlisted approver, expired, empty reason).
2. Four findings cannot be waived: `TEST_FAILED`, `RECON_MISMATCH`,
   `CONFIG_CHANGED`, `EVIDENCE_TOO_OLD`. They mean the evidence is wrong or out
   of date. The answer is to run it again, not to accept it.
3. A waiver for having no way back (`FALLBACK: NO_EVIDENCE`) counts only if the
   incident drill criterion is fully met. No route back raises the bar for the
   route forward.
4. An accepted finding never becomes MET. It becomes `ACCEPTED`, the verdict
   becomes `GO_WITH_ACCEPTED_RISKS`, and the waiver's reason appears word for
   word on page one of the generated summary.

## Alternatives considered

- **No waivers.** Purer, and in practice the gate would be switched off the
  first time a deadline met a finding. Mutation `no-waivers` turns T2 and R2
  into NO_GO.
- **Waive anything.** Lets someone waive a stale test instead of re-running it,
  which turns the gate into a signature collector again.
- **Let the waiver turn the criterion green.** Then the summary would show a
  MET, and the decision-maker would never see the exception. That is the failure
  this module exists to prevent.

## Consequences

- The approver list is a control. Who is on it is a governance decision outside
  this module.
- The oracle test *a waiver makes a risk visible, not safe* records the honest
  limit: in T2 the gate says go, and the simulated go-live day still breaks
  22.26% of sessions.
