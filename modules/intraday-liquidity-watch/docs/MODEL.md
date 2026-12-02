# What this model is, and every way it departs from reality

This module runs no Google Cloud product. It models the *logic* of the stateful
step in the article's design, and the *copies* a real pipeline can deliver, and
checks the logic against an oracle. Read every result as **Simulated result**.

## The world

- **One synthetic bank.** $8.0 billion of liquidity available at 07:00, one
  currency, one settlement account, 20,000 accounts (200 "large"). Balances and
  payment sizes are drawn from distributions I chose. No real bank's data,
  shape or proportions are used.
- **Available liquidity is a constant.** Real available liquidity moves during
  the day: collateral is pledged and released, credit lines are drawn, central
  bank facilities are used. The model's *position* is just opening liquidity plus
  inflows minus outflows.
- **No intraday credit, no time-specific obligations, no payment queues.** The
  Basel tools these resemble are richer (see the article's sources).
- **Accounts are not customers.** The concentration metric is the top ten
  *accounts'* share of 60-minute outflow. Real concentration is by depositor
  relationship, sector, or network (the Fed review's "concentrated network"),
  which needs reference data the model does not have.
- **Surges are planted shapes.** A logistic ramp of withdrawals (S1), a handful
  of large holders (S2), a slow drain (S4). Real runs have other shapes, and
  the detection numbers depend on the shape.

## The pipeline

- **Delays are random draws, not measurements.** Commit delay 3–20 s (2% of
  events 60–180 s), then 5–15 s to reach the watcher. I measured nothing on
  Google Cloud.
- **Alerting is a constant 120 s** (`ALERT_DELAY`), standing for writing the
  metric, Cloud Monitoring's ingestion delay and evaluation, and the
  notification reaching a person. Cloud Monitoring documents an ingestion delay
  "typically at least 60 seconds" and a minimum alignment period of 60 s; the
  real end-to-end figure varies and must be measured.
- **Duplicate rates are my choice.** 0.5% per source on normal scenarios, 2% on
  D1/S3/R1, plus forced publisher retries of the three largest payments and one
  continuous-query reprocess of 15 or 20 minutes. Google documents that each of
  these *can* happen; it does not publish rates. The size of B1's over-count is
  a direct function of these choices.
- **Continuous-query reprocessing** is modelled as re-exporting every row
  committed in a span. The documentation says only that "some amount of
  automatic reprocessing" can produce duplicate output. The real amount and
  shape are unknown.
- **B1 is an approximation of a TUMBLE query.** Real TUMBLE output appears only
  when a window closes; B1 counts rows the minute they arrive. Real duplicate
  output would repeat whole window rows; B1 repeats the rows inside them. Both
  over-count; the timing differs.
- **The outage (F1) stops all three feeds together** and backfills at the end.
  Partial outages, and backfills that arrive out of order over hours, are not
  modelled.

## The watcher

- **It is one process.** In the design it runs in Dataflow, where state is per
  key across workers, with checkpoints and its own handling of late data.
  None of that is simulated.
- **The dedup set is unbounded.** It keeps every event id for the whole day. A
  real pipeline must bound that state (a time-to-live). A duplicate arriving
  after its id has expired would be counted. The model cannot show that failure.
- **It trusts the source's event id.** The whole design rests on each payment
  having one id that survives every retry. If a source mints a new id when it
  retries, no step downstream can tell the copies apart. The model assumes
  this is true; it is the first thing to check in a real system.
- **It trusts event time.** Source clocks are assumed right. A source with a
  skewed clock puts payments in the wrong minute.
- **Restart rebuild is instant.** R1 reads every raw row committed before the
  failure in zero time. A real rebuild is a BigQuery query over the day's
  table: seconds to minutes, and billed by bytes or slots.
- **Staleness is "no arrival for N seconds" per feed.** Real feeds have quiet
  hours and holidays; the allowance must be per feed and per time of day.
- **Thresholds are judgement.** 4/8/15% of opening liquidity per 60 minutes,
  80/65/50% position, 50% concentration, 180 minutes of runway, 15 ticks to step
  down. None comes from a regulation.

## The oracle

- It shares **no code** with the watcher (a test checks its imports). It uses
  sorted arrays, binary search and prefix sums; the watcher uses minute
  buckets and a dedup map.
- It **does share** the thresholds (numbers in the config), the window
  convention `[t - 60 min, t)`, and the generator's world. So it proves the
  watcher is exact *for this world*; it cannot prove the world is realistic.
- The *detect* check counts an alert as on time if it comes up to 300 s after
  the true crossing **or any time before it**. An over-counting watcher that
  alerts early passes that check; it is caught only by the `maxLevel` check on
  calm scenarios (C0, D1, S2, S4, O1) and by the exactness checks.

## What the numbers mean

- *Told after 120 s* means: the true 60-minute outflow crossed the line at a
  minute boundary, the watcher saw it at the same or next tick, and the model
  added 120 s of alerting. It is a property of the model's delays, not a
  latency anyone measured.
- *Over-count $0m* means the design's cumulative totals equalled what an exact
  watcher could know, at every one of 690 ticks, in every scenario.
