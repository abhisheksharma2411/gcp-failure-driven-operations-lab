// Checks a run against its scenario's expectations, using the oracle.
// Shared by the tests and by scripts/report.ts, so the report cannot say PASS
// for something the tests would call red.

import { crossing, known, maxLevel, truth, type Measure } from "./oracle.ts";
import { DETECT_WITHIN, built, SCENARIOS, type ScenarioId } from "./scenarios.ts";
import { firstNotified, run, type RunResult } from "./sim.ts";
import { DESIGN, type WatcherOptions } from "./watcher.ts";
import type { Level } from "./types.ts";

export const MUTATIONS = [
  "no-dedup",
  "message-id-dedup",
  "commit-time",
  "no-concentration",
  "no-position",
  "no-stale",
  "no-hysteresis",
  "no-rebuild",
] as const;
export type Mutation = (typeof MUTATIONS)[number];

export function optionsFor(m?: Mutation): WatcherOptions {
  switch (m) {
    case "no-dedup":
      return { ...DESIGN, dedupKey: "none" };
    case "message-id-dedup":
      return { ...DESIGN, dedupKey: "message-id" };
    case "commit-time":
      return { ...DESIGN, timeBase: "commit" };
    case "no-concentration":
      return { ...DESIGN, concentrationRule: false };
    case "no-position":
      return { ...DESIGN, positionRules: false };
    case "no-stale":
      return { ...DESIGN, staleCheck: false };
    case "no-hysteresis":
      return { ...DESIGN, hysteresis: false };
    default:
      return DESIGN;
  }
}

export type CheckName = "exactTotals" | "exactWindows" | "maxLevel" | "detect" | "detectLate" | "stale" | "levelChanges";

export interface Check {
  name: CheckName;
  pass: boolean;
  detail: string;
}

export interface Verdict {
  id: ScenarioId;
  pass: boolean;
  checks: Check[];
  lags: Partial<Record<Level, number | null>>; // seconds from true crossing to a person being told
  run: RunResult;
}

const truthCache = new Map<ScenarioId, Measure[]>();
const knownCache = new Map<ScenarioId, Measure[]>();

export function truthOf(id: ScenarioId): Measure[] {
  let t = truthCache.get(id);
  if (!t) {
    const b = built(id);
    t = truth(b.events, b.config);
    truthCache.set(id, t);
  }
  return t;
}

export function knownOf(id: ScenarioId): Measure[] {
  let k = knownCache.get(id);
  if (!k) {
    const b = built(id);
    k = known(b.events, b.deliveries, b.config, b.restart?.at);
    knownCache.set(id, k);
  }
  return k;
}

/** Run a scenario through the design (or a mutation of it) and check every expectation. */
export function verdict(id: ScenarioId, m?: Mutation): Verdict {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown scenario ${id}`);
  const b = built(id);
  const th = b.config.thresholds;
  const a = b.config.available;
  const restart = b.restart && m === "no-rebuild" ? { ...b.restart, rebuild: false } : b.restart;
  const r = run(b.config, b.deliveries, optionsFor(m), restart);
  const tr = truthOf(id);
  const kn = knownOf(id);
  const byTick = new Map(kn.map((x) => [x.tick, x]));
  const checks: Check[] = [];

  let badTotals = 0;
  let badWindows = 0;
  for (const snap of r.snapshots) {
    const k = byTick.get(snap.tick);
    if (!k) throw new Error(`no oracle value at ${snap.tick}`);
    if (snap.cumOut !== k.cumOut || snap.cumIn !== k.cumIn) badTotals++;
    if (snap.out60 !== k.out60 || snap.out15 !== k.out15 || snap.in15 !== k.in15) badWindows++;
  }
  checks.push({ name: "exactTotals", pass: badTotals === 0, detail: `${badTotals} ticks differ` });
  checks.push({ name: "exactWindows", pass: badWindows === 0, detail: `${badWindows} ticks differ` });

  const maxSeen = r.snapshots.reduce<Level>((mx, x) => (x.level > mx ? x.level : mx), 0);
  if (s.expect.maxLevel !== undefined) {
    checks.push({ name: "maxLevel", pass: maxSeen <= s.expect.maxLevel, detail: `max ${maxSeen}, allowed ${s.expect.maxLevel}` });
  }

  const lags: Partial<Record<Level, number | null>> = {};
  for (const level of [1, 2, 3] as Level[]) {
    const c = crossing(tr, level, th, a);
    const told = firstNotified(r, level);
    lags[level] = c !== null && told !== null ? told - c : null;
  }
  for (const level of s.expect.detect) {
    const c = crossing(tr, level, th, a);
    const lag = lags[level];
    const ok = c !== null && lag !== null && lag !== undefined && lag <= DETECT_WITHIN;
    checks.push({ name: "detect", pass: ok, detail: `level ${level}: crossing ${c}, lag ${lag}` });
  }
  if (s.expect.detectLate) {
    const lag = lags[s.expect.detectLate.level];
    const ok = lag !== null && lag !== undefined && lag <= s.expect.detectLate.withinSeconds;
    checks.push({ name: "detectLate", pass: ok, detail: `level ${s.expect.detectLate.level}: lag ${lag}` });
  }
  if (s.expect.staleWithin) {
    const sw = s.expect.staleWithin;
    const first = r.notifications.find((n) => n.kind === "STALE");
    const ok = first !== undefined && first.at >= sw.from && first.at <= sw.from + sw.seconds;
    checks.push({ name: "stale", pass: ok, detail: `first STALE at ${first?.at ?? "never"}` });
  }
  if (s.expect.maxLevelChanges !== undefined) {
    const n = r.notifications.filter((x) => x.kind !== "STALE").length;
    checks.push({ name: "levelChanges", pass: n <= s.expect.maxLevelChanges, detail: `${n} changes, allowed ${s.expect.maxLevelChanges}` });
  }
  return { id, pass: checks.every((c) => c.pass), checks, lags, run: r };
}

/** True maximum level of a scenario, from the oracle alone. */
export function trueMax(id: ScenarioId): Level {
  const b = built(id);
  return maxLevel(truthOf(id), b.config.thresholds, b.config.available);
}
