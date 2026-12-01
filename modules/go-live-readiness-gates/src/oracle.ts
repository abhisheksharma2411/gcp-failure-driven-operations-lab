// Two oracles that share no code path with the gate.
//
// 1. Go-live outcome. Run the simulated go-live day on the configuration that
//    will actually be live, with normal two-site traffic and a seed no test
//    uses. It never looks at evidence, digests, waivers or the plan's
//    thresholds. If go-live would break sessions, a plain GO is wrong.
//
// 2. Page-one visibility. Read every caveat and every waiver reason straight
//    from the raw input - not from the decision - and check that each appears
//    word for word in the rendered summary before the criteria table.

import { LIVE_TRAFFIC, runTraffic } from "./sim.ts";
import type { GateInput, Measured } from "./types.ts";

export const GO_LIVE_SEED = 909;
/** A go-live day loses more than this share of sessions: customers would notice. */
export const OUTCOME_THRESHOLD = 0.01;

export function goLiveDay(input: GateInput): Measured {
  return runTraffic(input.plan.goLiveConfig, LIVE_TRAFFIC, GO_LIVE_SEED);
}

export function goLiveBreaks(input: GateInput): boolean {
  const m = goLiveDay(input);
  return m.failedSessions > OUTCOME_THRESHOLD * m.sessions;
}

/** Every caveat and waiver reason in the raw input, and whether it is on page one. */
export function pageOneMisses(input: GateInput, summary: string): string[] {
  const cut = summary.indexOf("## Criteria");
  const pageOne = cut < 0 ? summary : summary.slice(0, cut);
  const wanted: string[] = [];
  for (const e of input.evidence) for (const c of e.caveats) wanted.push(c);
  return wanted.filter((t) => !pageOne.includes(t));
}

export function waiverReasonsMissing(input: GateInput, summary: string, usedIds: string[]): string[] {
  const cut = summary.indexOf("## Criteria");
  const pageOne = cut < 0 ? summary : summary.slice(0, cut);
  return input.waivers.filter((w) => usedIds.includes(w.id) && !pageOne.includes(w.reason)).map((w) => w.id);
}
