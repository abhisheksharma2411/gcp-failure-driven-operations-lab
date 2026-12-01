# ADR-003: The decision summary is generated, with exceptions first

## Status

Accepted, 2026-11-30.

## Context

Readiness evidence tends to be large and its summary small. A caveat written on
page 30 of a test report has to survive being summarised into a two-page memo
and then into a recommendation. Each step is done by a person under time
pressure, and the natural summary of a passing test is *PASS*.

## Decision

The summary is rendered by code from the gate's decision, and its order is
fixed:

1. verdict and counts;
2. **Read first**: every blocking finding, every accepted risk with its approver
   and reason, every caveat from any evidence record with whether anyone
   accepted it;
3. only then the table of criteria.

A test (`page one`) reads every caveat and waiver reason from the raw input,
not from the decision, and requires each to appear word for word before the
criteria table, for all fifteen scenarios. The same test run against the status
memo finds the K1 caveat and both T2 waiver reasons missing.

## Alternatives considered

- **A dashboard of green and red criteria.** Shows status, loses the text of
  caveats and reasons.
- **A hand-written memo built from the evidence.** The status quo. Its quality
  depends on who writes it and how late.
- **Attach all evidence to the decision pack.** Complete and unreadable; the
  exception is present but not visible.

## Consequences

- The summary is only as complete as the evidence records. A limit nobody wrote
  down as a caveat does not appear.
- Free-text caveats are matched exactly. A reworded caveat is a new caveat and
  needs a new acceptance. That is deliberate and occasionally annoying.
