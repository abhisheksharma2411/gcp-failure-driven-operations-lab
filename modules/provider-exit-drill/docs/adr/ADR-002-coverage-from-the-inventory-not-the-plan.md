# ADR-002: Read coverage from the inventory, not from the plan

## Status
Accepted.

## Context
A drill exercises a plan. If the plan forgets a resource, the drill forgets it
too, and both can pass honestly. Scenario P3: the payment plan never names the
Pub/Sub topic `pay-events`; the drill completes in 49 days inside a 60-day
budget; on the provider-loss day the forgotten topic is found late and the exit
takes 64 days.

## Options
1. **Trust the plan's resource list.** Simple; plans are reviewed by people.
   Misses P3 (the self-reported baseline passes it).
2. **Read the function's resources from an inventory** (chosen) - in production,
   a Cloud Asset Inventory export to BigQuery, filtered by a label or tag that
   maps each resource to a business function - and require every one of them in
   the drill's log.

## Decision
Option 2. The gate's `RESOURCE_NOT_EXERCISED` check reads `world.resources`,
never `plan.resources`.

## Cost
It moves the problem: an unlabelled resource is invisible to both the plan and
the gate. Labelling discipline becomes a control, and an untagged-resource
report should run beside the gate. The model does not include that report.
