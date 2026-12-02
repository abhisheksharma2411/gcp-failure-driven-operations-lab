# ADR-003 — Put payments in the minute they happened, and treat silence as a finding

**Status:** accepted

## Context

A payment can reach the watcher seconds or many minutes after it happened: a
feed that lands as a file (L1), an outage with a backfill (F1). Two questions
follow: which minute does a late payment belong to, and what does the watcher
say while a feed is silent?

## Options

1. **Commit or arrival time.** Simple; the same as a TUMBLE window over
   `_CHANGE_TIMESTAMP`. *Cost:* a backfill lands as one huge minute, and a
   quiet feed lowers the 60-minute outflow as if money had stopped leaving.
2. **Event time, no staleness signal.** Correct minutes once data arrives.
   *Cost:* during an outage the windows are simply empty, which reads as calm.
3. **Event time plus a per-feed staleness signal.** A feed silent for longer
   than its allowance raises STALE, and the level may not step down while any
   feed is stale.

## Decision

Option 3. Old minutes are updated when late payments arrive; the 60-minute sum
is recomputed every tick. STALE is its own notification.

## Consequences

- In F1 the design says STALE eight minutes after the outage starts and never
  lowers its level during the outage, but it still cannot see the run until the
  backfill arrives: ESCALATE is told 25 minutes after the true crossing.
- In L1 detection is up to one file interval late. **You cannot detect faster
  than your slowest feed delivers.**
- The allowance must be set per feed. L1 uses 25 minutes for the file feed;
  five minutes would page STALE every twenty minutes.
