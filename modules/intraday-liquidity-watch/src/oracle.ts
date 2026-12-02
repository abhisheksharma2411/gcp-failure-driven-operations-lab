// The oracle. It answers two questions without using any of the watcher's code:
//
//   truth(t)  what the numbers really were at time t, from every true event;
//   known(t)  what an exact watcher could have known at time t: every distinct
//             event whose FIRST copy had arrived by t.
//
// It works on the true events (never on deliveries, except to find when each
// event first arrived), sorted into arrays, with binary search and prefix sums.
// It has no minute buckets and no dedup set, so a bug in the watcher's
// bucketing or dedup is not repeated here. The only things shared are the
// thresholds (numbers in the scenario config) and the window convention
// [t - 60 min, t). Its level rule is written out separately below.

import type { Delivery, Level, Thresholds, TrueEvent, WatchConfig } from "./types.ts";

export interface Measure {
  tick: number;
  out60: number;
  out15: number;
  in15: number;
  cumOut: number;
  cumIn: number;
  position: number;
  top10Share60: number;
  runwayMinutes: number | null;
}

export function ticks(cfg: WatchConfig): number[] {
  const out: number[] = [];
  for (let t = cfg.open + cfg.tickSeconds; t <= cfg.close + 1800; t += cfg.tickSeconds) out.push(t);
  return out;
}

/** Index of the first element with key >= x in an ascending array of keys. */
function lowerBound(keys: number[], x: number): number {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (keys[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

interface Indexed {
  byTime: TrueEvent[]; // sorted by eventTime
  times: number[];
  byKnown: TrueEvent[]; // sorted by the time the event became known
  knownTimes: number[];
  knownPrefix: number[]; // knownPrefix[i] = sum of amounts of byKnown[0..i)
}

function index(events: TrueEvent[], knownAt: (e: TrueEvent) => number): Indexed {
  const byTime = [...events].sort((a, b) => a.eventTime - b.eventTime);
  const byKnown = [...events].sort((a, b) => knownAt(a) - knownAt(b));
  const knownPrefix = [0];
  for (const e of byKnown) knownPrefix.push(knownPrefix[knownPrefix.length - 1] + e.amount);
  return { byTime, times: byTime.map((e) => e.eventTime), byKnown, knownTimes: byKnown.map(knownAt), knownPrefix };
}

function series(events: TrueEvent[], cfg: WatchConfig, knownAt: (e: TrueEvent) => number): Measure[] {
  const outs = index(
    events.filter((e) => e.direction === "OUT"),
    knownAt,
  );
  const ins = index(
    events.filter((e) => e.direction === "IN"),
    knownAt,
  );
  const windowEvents = (ix: Indexed, t: number, seconds: number): TrueEvent[] =>
    ix.byTime.slice(lowerBound(ix.times, t - seconds), lowerBound(ix.times, t)).filter((e) => knownAt(e) <= t);
  const sum = (xs: TrueEvent[]): number => xs.reduce((s, e) => s + e.amount, 0);
  return ticks(cfg).map((t) => {
    const last60 = windowEvents(outs, t, 3600);
    const out60 = sum(last60);
    const out15 = sum(windowEvents(outs, t, 900));
    const in15 = sum(windowEvents(ins, t, 900));
    const cumOut = outs.knownPrefix[lowerBound(outs.knownTimes, t + 1)];
    const cumIn = ins.knownPrefix[lowerBound(ins.knownTimes, t + 1)];
    const position = cfg.available + cumIn - cumOut;
    const perAccount: Record<string, number> = {};
    for (const e of last60) perAccount[e.account] = (perAccount[e.account] ?? 0) + e.amount;
    const top = Object.values(perAccount)
      .sort((a, b) => b - a)
      .slice(0, 10)
      .reduce((s, v) => s + v, 0);
    const top10Share60 = out60 === 0 ? 0 : Math.round((10000 * top) / out60) / 10000;
    const net = (out15 - in15) / 15;
    const runwayMinutes = net > 0 ? Math.round((10 * position) / net) / 10 : null;
    return { tick: t, out60, out15, in15, cumOut, cumIn, position, top10Share60, runwayMinutes };
  });
}

/** Truth at each tick: every true event that happened before the tick. */
export function truth(events: TrueEvent[], cfg: WatchConfig): Measure[] {
  // An event is "known" to the truth the moment it happens; the windows still
  // require eventTime < t, and cumulative totals use eventTime <= t - 1.
  return series(events, cfg, (e) => e.eventTime + 1);
}

/**
 * What an exact watcher could know at each tick: distinct events whose first
 * copy arrived by the tick. With a restart at time R, an event whose raw row was
 * committed before R is known from R on, because the rebuild reads it.
 */
export function known(events: TrueEvent[], deliveries: Delivery[], cfg: WatchConfig, rebuiltBefore?: number): Measure[] {
  const firstArrival: Record<string, number> = {};
  for (const d of deliveries) {
    const prev = firstArrival[d.eventId];
    if (prev === undefined || d.arrivalTime < prev) firstArrival[d.eventId] = d.arrivalTime;
  }
  if (rebuiltBefore !== undefined) {
    for (const d of deliveries) {
      const raw = d.cause === "original" || d.cause === "subscription-duplicate" || d.cause === "publish-retry";
      if (raw && d.commitTime < rebuiltBefore) firstArrival[d.eventId] = Math.min(firstArrival[d.eventId], rebuiltBefore);
    }
  }
  return series(events, cfg, (e) => firstArrival[e.eventId] ?? Number.POSITIVE_INFINITY);
}

/** The oracle's own level rule. Deliberately written out, not imported. */
export function oracleLevel(m: Measure, th: Thresholds, available: number): Level {
  const out = m.out60 / available;
  const pos = m.position / available;
  if (out >= th.escalateOut60) return 3;
  if (pos <= th.escalatePosition) return 3;
  if (m.runwayMinutes !== null && m.runwayMinutes < th.escalateRunwayMinutes) return 3;
  if (out >= th.alertOut60) return 2;
  if (pos <= th.alertPosition) return 2;
  if (m.top10Share60 >= th.concentrationShare && out >= th.concentrationMinOut60) return 2;
  if (out >= th.watchOut60) return 1;
  if (pos <= th.watchPosition) return 1;
  return 0;
}

/** First tick at which the level reached `level`, or null if it never did. */
export function crossing(s: Measure[], level: Level, th: Thresholds, available: number): number | null {
  const hit = s.find((m) => oracleLevel(m, th, available) >= level);
  return hit ? hit.tick : null;
}

/** Highest level over the day. */
export function maxLevel(s: Measure[], th: Thresholds, available: number): Level {
  return s.reduce<Level>((mx, m) => {
    const l = oracleLevel(m, th, available);
    return l > mx ? l : mx;
  }, 0);
}
