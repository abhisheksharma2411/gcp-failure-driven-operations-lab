// A two-site platform, small enough to read. It exists to produce the numbers a
// load test would produce, so that evidence in the scenarios is measured rather
// than typed in.
//
// A session is a login plus `followUps` further requests. A global router sends
// the login to a site by weight. Each later request stays on the previous site
// with probability `affinity`; otherwise the router picks again by weight. That
// is a deliberately simple picture of best-effort session affinity.
//
// When the configuration says sessionReplication = "none", a request served by
// any site other than the login site fails, and the session ends there. On one
// site that defect is invisible: no request can ever reach the other site.

import { rng } from "./rng.ts";
import type { Measured, PlatformConfig, SiteId } from "./types.ts";

export interface TrafficPlan {
  sessions: number;
  followUps: number;
  /** Share of routing decisions per site. A site with weight 0 serves nothing. */
  weights: Record<SiteId, number>;
  /** Probability a follow-up request stays on the site that served the previous one. */
  affinity: number;
  /** Each virtual user is held on its login site for the whole session (test-tool pinning). */
  pinned: boolean;
}

function pick(weights: Record<SiteId, number>, r: number): SiteId {
  const total = weights.A + weights.B;
  return r * total < weights.A ? "A" : "B";
}

export function runTraffic(config: PlatformConfig, plan: TrafficPlan, seed: number): Measured {
  if (plan.weights.A + plan.weights.B <= 0) throw new Error("no site in service");
  const next = rng(seed);
  const m: Measured = { sessions: 0, requests: 0, requestsBySite: { A: 0, B: 0 }, crossSiteSessions: 0, failedSessions: 0 };
  for (let s = 0; s < plan.sessions; s++) {
    m.sessions++;
    const login = pick(plan.weights, next());
    m.requests++;
    m.requestsBySite[login]++;
    let current = login;
    let crossed = false;
    let failed = false;
    for (let f = 0; f < plan.followUps; f++) {
      if (!plan.pinned && next() >= plan.affinity) current = pick(plan.weights, next());
      m.requests++;
      m.requestsBySite[current]++;
      if (current !== login) {
        crossed = true;
        if (config.sessionReplication === "none") {
          failed = true;
          break;
        }
      }
    }
    if (crossed) m.crossSiteSessions++;
    if (failed) m.failedSessions++;
  }
  return m;
}

/** The traffic shape of a normal day with both sites live. Used for go-live day and for full tests. */
export const LIVE_TRAFFIC: TrafficPlan = {
  sessions: 20_000,
  followUps: 5,
  weights: { A: 1, B: 1 },
  affinity: 0.9,
  pinned: false,
};

export function failedRate(m: Measured): number {
  return m.sessions === 0 ? 0 : m.failedSessions / m.sessions;
}
