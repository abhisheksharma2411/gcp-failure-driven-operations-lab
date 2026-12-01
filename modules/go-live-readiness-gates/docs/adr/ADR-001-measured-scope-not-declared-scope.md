# ADR-001: Judge a test by the scope it measured, not the scope it declares

## Status

Accepted, 2026-11-30.

## Context

A readiness criterion such as *performance tested on the production topology*
is usually satisfied by a test report. The report has a title, a scope section
and a PASS. Every one of those is written by the people who ran the test.

The failure class this module models is a test that ran on less than production
(one site of two), produced a true PASS for what it ran on, and was read as
evidence for what production would run. Scenario T4 plants the sharpest form: a
report that declares sites A and B while site B served no request.

## Decision

The gate reads scope from what the test measured: requests served per site,
and sessions that moved between sites. The report's `declaredSites` field is
kept in the evidence record and never read by the gate. A production site that
served no request is `SITE_NOT_TESTED`; one that served less than the plan's
minimum share is `SITE_UNDERWEIGHT`; fewer than the plan's minimum of sessions
that crossed sites is `NO_CROSS_SITE_SESSIONS`.

On Google Cloud the measured source is the load balancer's own telemetry for the
test window (the `backend_scope` dimension: the region or zone of the backend
that served each request), not the load-test tool's configuration.

## Alternatives considered

- **Trust the declared scope (the `declared` baseline).** Cheaper: no telemetry
  join. It catches T1, where the report honestly says one site, and misses T3,
  T4 and T5. The mutation `declared-scope` turns T4 red and nothing else.
- **Require only that each site served some traffic.** Catches T1 and T4. Misses
  T3 (0.4% of requests on site B) and T5 (both sites busy, no session ever
  moved). The cross-site minimum exists because of T5: a defect in how a session
  moves between sites cannot show in a test where no session moves.

## Consequences

- The gate needs telemetry the test team does not control, joined to the test
  window. That is a real integration cost.
- Thresholds (`minSiteShare` 30%, `minCrossSiteSessions` 1,000) are judgement.
  They are in the plan, so changing them is a reviewed decision.
- A test that crosses sites only because of failover, not normal routing, would
  satisfy the minimum. The model does not distinguish the two.
