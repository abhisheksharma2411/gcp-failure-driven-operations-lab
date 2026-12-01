# ADR-004: Generate the register, and keep the official Yes/No field as it is

## Status
Accepted.

## Context
The register-of-information template has a field for the existence of an exit
plan, answered Yes or No. A Yes is true for a plan that has never been tested
(scenario P1). A hand-kept register also drifts from the estate (scenario R1).

## Options
1. **Hand-kept register.** What most teams start with. Drifts.
2. **Redefine Yes to mean tested.** Tempting and wrong: it changes the meaning of
   a regulatory field.
3. **Generate the register from the inventory, plans and drill log; keep the
   official field's meaning; add the evidence in separate columns** (chosen).

## Decision
Option 3. `last_tested_orderly_day` and `last_tested_stressed_day` sit beside the
Yes and are clearly this module's own columns. Incomplete drills do not count.

## Cost
The register is only as complete as the inventory and its function labels
(ADR-002). The generated CSV here is a reduced illustration, not the official
template.
