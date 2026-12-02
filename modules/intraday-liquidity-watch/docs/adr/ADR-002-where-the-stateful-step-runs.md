# ADR-002 — Run the stateful step in Dataflow; use the continuous query only for what is GA

**Status:** accepted, with a Preview option recorded

## Context

Rolling 60-minute sums, a running position and a top-ten concentration share
all need state. BigQuery continuous queries are generally available, but
"stateful operations" (JOINs, aggregations and windowing) are in Preview, and
the documentation lists further limits that matter here: the TUMBLE function
accepts only `_CHANGE_TIMESTAMP` (commit time) as its time column; functions
containing DISTINCT expressions are not supported in window aggregations; and
automatic reprocessing can produce duplicate output.

## Options

1. **Continuous query with TUMBLE windows (Preview).** All SQL, no extra
   service. *Cost:* Preview terms in a control that pages people; windows on
   commit time, so late and backfilled payments land in the wrong minute; no
   way to drop a duplicate row inside the query; duplicate output rows. The
   module's B1 baseline approximates it.
2. **A small service on Cloud Run with in-memory state.** Cheap and simple.
   *Cost:* Cloud Run documents that the maximum-instances setting "can be
   exceeded for a brief period", and two instances means two partial states.
   Restarts lose state (the module's R1 shows the rebuild that would be needed).
3. **Dataflow streaming.** Keyed state, event-time windows, documented
   exactly-once processing of results inside the pipeline. *Cost:* a streaming
   job that runs all day, and Beam to learn.
4. **Poll a deduplicating view every minute.** A scheduled batch query with
   `QUALIFY ROW_NUMBER() ...` over the day's table. GA, simple, exact. *Cost:*
   minute granularity at best, bytes scanned on every poll, and a scheduler to
   watch.

## Decision

Option 3 for the stateful step. The continuous query keeps a GA, stateless
job: read new rows from every feed's table as they land and export them to one
Pub/Sub topic with the event id as an attribute. Option 1 is recorded as the
Preview route for teams that accept Preview, with its output treated as an
indicator keyed by `window_end`, never summed. Option 4 is the right choice for
a team without Dataflow skills and with a one-minute tolerance.

## Why keep the continuous query at all

Because payment feeds tend to land in BigQuery by different routes (a Pub/Sub
subscription, Datastream in append-only mode, batch loads), and the documentation
lists all of them as sources a continuous query can read. If every feed already
passes through one Pub/Sub topic, skip the continuous query and read the topic
in Dataflow.
