# ADR-001 — Count each payment once, keyed on the source's event id

**Status:** accepted

## Context

Every hop in the design can deliver a payment more than once. The Pub/Sub
documentation says the BigQuery subscription "only supports at least once
delivery". A publisher that retries makes a second publish with a *different*
message id. A continuous query that reprocesses exports rows again as new
messages. Exactly-once delivery on a pull subscription removes redeliveries of
one message id only.

## Options

1. **Trust the last hop.** Turn on exactly-once delivery on the watcher's pull
   subscription (or rely on Dataflow's Pub/Sub source dedup), and sum what
   arrives. *Cost:* misses publisher retries, subscription duplicates and
   reprocessed rows, because each has its own message id. Baseline B2.
2. **CDC upsert into BigQuery.** The BigQuery subscription supports `UPSERT` by
   primary key, so the table holds one row per payment. *Cost:* continuous
   queries do not support CDC upsert data as a source, so the fast path is gone.
3. **Dedup in the stateful step, on the event id the source assigned.**
   *Cost:* keyed state for the day's ids; and the design is only as good as the
   source's promise that the id never changes across retries.

## Decision

Option 3. Every aggregate is defined over distinct event ids, never over rows
or messages. A second copy with the same id and a different amount is counted
once, at the first amount, and raises a *conflict* counter for a person to
look at.

## Consequences

- The module's B2 baseline over-counts on every scenario with duplicates; on D1
  it pages ALERT on a calm day.
- The first question for any real feed is whether its id is stable across
  retries. If it is not, fix the source; nothing downstream can.
- State must be bounded in production; see `docs/MODEL.md`.
