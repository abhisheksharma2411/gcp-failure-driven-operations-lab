# ADR-001: Require a stressed exit path for every critical function

## Status
Accepted.

## Context
An exit can be orderly (the provider still runs and cooperates during a
transition period) or stressed (the provider is unavailable from day 0). The
cheapest exit plan covers only the orderly case: export from the provider,
transfer, import. Most exit tooling, including any provider's own export and
free-transfer tooling, assumes the provider is up.

DORA Article 28(8) says exit strategies must take into account, among other
risks, "a possible failure on their part". This is an engineering reading of
that sentence, not legal advice.

## Options
1. **Orderly only.** No copies outside the provider, no keys outside it.
   Cheapest. Scenarios S1, S2 and S3 pass (`gate.test.ts` shows it), and the
   provider-loss day fails all three.
2. **Stressed path for every critical function** (chosen). Each data resource
   needs a current copy outside the provider, encrypted under a key held outside
   it, and a drill that starts from that copy and runs nothing on the provider.
3. **Stressed path for a chosen subset.** Possible through `Policy.modes` per
   function; not implemented because the subset is a business decision.

## Decision
Option 2, configurable through `Policy.modes`.

## Cost
Continuous copies outside the provider (storage twice, data transfer out every
day, a second key-management system), and a second drill per function. Data
transfer out for a running copy is ordinary egress: the free data transfer
programme applies only when actually leaving a service.

## What would change it
A firm whose critical functions can stop for longer than a rebuild-from-nothing
takes, or a regulator's guidance that reads the obligation differently.
