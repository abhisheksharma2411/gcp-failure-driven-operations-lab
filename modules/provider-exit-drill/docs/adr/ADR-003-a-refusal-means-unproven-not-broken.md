# ADR-003: Keep refusals that the oracle says would have worked

## Status
Accepted, with the cost written down.

## Context
The provider-loss oracle shows that four of the thirteen refusals are cases
where the exit would in fact have succeeded: P1 (never drilled), P2 (drilled
480 days ago), E1 (a key changed after the drill) and R1 (a register row
missing). The gate refuses them because nothing proves the exit works *now*.

## Options
1. **Refuse only what is predicted to fail.** Would need a model of the estate
   that the firm trusts more than a drill. If such a model existed, the drill
   would be unnecessary. Circular.
2. **Refuse what is not proven** (chosen). Freshness, estate change and register
   completeness stay as refusals.

## Decision
Option 2. The report labels these four "unproven, not broken", so a reader can
see the price of the strictness.

## Cost
Re-drilling after every material change. Mitigations: drill per function, not
the whole estate; keep the digest narrow (identity, kind, region, key - not
labels or size, see scenario D1); schedule drills ahead of known changes.
