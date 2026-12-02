# ADR-004 — Levels go up at once and come down slowly

**Status:** accepted

## Context

Outflow near a threshold crosses it many times an hour. Each crossing is a
notification. People stop reading notifications that flip.

## Options

1. **Level = the rule's raw level every minute.** *Cost:* in O1 the level
   changes 40 times in a day.
2. **Up at once; down one step only after 15 consecutive minutes below.**
   *Cost:* the level stays raised for at least 15 minutes after the cause has
   gone.
3. **Require a person to acknowledge before stepping down.** Strongest; adds
   process the model does not simulate.

## Decision

Option 2 in the module, with option 3 recommended above WATCH in practice. In O1
the design changes level 8 times instead of 40. A rise is never delayed: the
asymmetry costs false calm nothing and costs a little extra attention.
