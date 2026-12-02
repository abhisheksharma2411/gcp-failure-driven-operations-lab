// The liquidity watcher: the stateful step of the design. In the Google Cloud
// design it runs in Dataflow (docs/adr/ADR-002); here it is plain TypeScript so
// the logic can be tested without a cloud project.
//
// Three rules carry the design:
//   1. Count each payment once, keyed on the SOURCE's event id. Not on a Pub/Sub
//      message id, which changes when a publisher retries or a continuous query
//      reprocesses (ADR-001).
//   2. Put each payment in the minute it HAPPENED (event time), not the minute
//      its row was committed. A late payment updates an old minute (ADR-003).
//   3. A feed that goes quiet is a finding, not a calm day. While any feed is
//      stale the level is held, never lowered (ADR-003).
//
// The same class, with options switched off, is used for the two baselines and
// for the mutations. Baselines are comparisons, not oracles: the oracle is in
// oracle.ts and shares no arithmetic with this file.

import { FEEDS, type Delivery, type FeedId, type Level, type Snapshot, type WatchConfig } from "./types.ts";

export type DedupKey = "event-id" | "message-id" | "none";
export type TimeBase = "event" | "commit";

export interface WatcherOptions {
  dedupKey: DedupKey;
  timeBase: TimeBase;
  staleCheck: boolean;
  concentrationRule: boolean;
  positionRules: boolean;
  hysteresis: boolean;
}

export const DESIGN: WatcherOptions = {
  dedupKey: "event-id",
  timeBase: "event",
  staleCheck: true,
  concentrationRule: true,
  positionRules: true,
  hysteresis: true,
};

interface Seen {
  amount: number;
  direction: "OUT" | "IN";
}

export class LiquidityWatcher {
  readonly cfg: WatchConfig;
  readonly opts: WatcherOptions;
  private _seen = new Map<string, Seen>();
  private _outByMinute = new Map<number, number>();
  private _inByMinute = new Map<number, number>();
  private _outByMinuteAccount = new Map<number, Map<string, number>>();
  private _cumOut = 0;
  private _cumIn = 0;
  private _lastArrival = new Map<FeedId, number>();
  private _level: Level = 0;
  private _belowTicks = 0;
  duplicatesDropped = 0;
  conflicts = 0; // same event id seen again with a different amount or direction

  constructor(cfg: WatchConfig, opts: WatcherOptions = DESIGN) {
    this.cfg = cfg;
    this.opts = opts;
  }

  /** Feed one delivered copy. Returns true if it changed the totals. */
  ingest(d: Delivery): boolean {
    this._lastArrival.set(d.feed, Math.max(this._lastArrival.get(d.feed) ?? 0, d.arrivalTime));
    const key = this._key(d);
    if (key !== null) {
      const prior = this._seen.get(key);
      if (prior) {
        this.duplicatesDropped++;
        if (prior.amount !== d.amount || prior.direction !== d.direction) this.conflicts++;
        return false;
      }
      this._seen.set(key, { amount: d.amount, direction: d.direction });
    }
    const minute = Math.floor((this.opts.timeBase === "event" ? d.eventTime : d.commitTime) / 60);
    if (d.direction === "OUT") {
      this._outByMinute.set(minute, (this._outByMinute.get(minute) ?? 0) + d.amount);
      let accts = this._outByMinuteAccount.get(minute);
      if (!accts) {
        accts = new Map();
        this._outByMinuteAccount.set(minute, accts);
      }
      accts.set(d.account, (accts.get(d.account) ?? 0) + d.amount);
      this._cumOut += d.amount;
    } else {
      this._inByMinute.set(minute, (this._inByMinute.get(minute) ?? 0) + d.amount);
      this._cumIn += d.amount;
    }
    return true;
  }

  private _key(d: Delivery): string | null {
    if (this.opts.dedupKey === "event-id") return d.eventId;
    if (this.opts.dedupKey === "message-id") return d.messageId;
    return null;
  }

  /** Evaluate at a tick (a whole minute). Windows are [tick - N min, tick). */
  evaluate(tick: number): Snapshot {
    const m = Math.floor(tick / 60);
    const out60 = this._sumMinutes(this._outByMinute, m - 60, m);
    const out15 = this._sumMinutes(this._outByMinute, m - 15, m);
    const in15 = this._sumMinutes(this._inByMinute, m - 15, m);
    const top10 = this._top10(m - 60, m);
    const position = this.cfg.available + this._cumIn - this._cumOut;
    const netPerMinute = (out15 - in15) / 15;
    const runwayMinutes = netPerMinute > 0 ? Math.round((10 * position) / netPerMinute) / 10 : null;
    const top10Share60 = out60 > 0 ? Math.round((10000 * top10) / out60) / 10000 : 0;
    const stale = this.opts.staleCheck ? this._staleFeeds(tick) : [];

    const { level: rawLevel, reasons } = this._rawLevel(out60, position, top10Share60, runwayMinutes);
    this._step(rawLevel, stale.length > 0);
    return {
      tick,
      out60,
      out15,
      in15,
      cumOut: this._cumOut,
      cumIn: this._cumIn,
      position,
      top10Share60,
      runwayMinutes,
      rawLevel,
      level: this._level,
      stale,
      reasons,
    };
  }

  private _sumMinutes(map: Map<number, number>, from: number, to: number): number {
    let s = 0;
    for (let k = from; k < to; k++) s += map.get(k) ?? 0;
    return s;
  }

  private _top10(from: number, to: number): number {
    const byAccount = new Map<string, number>();
    for (let k = from; k < to; k++) {
      const accts = this._outByMinuteAccount.get(k);
      if (!accts) continue;
      for (const [a, v] of accts) byAccount.set(a, (byAccount.get(a) ?? 0) + v);
    }
    return [...byAccount.values()]
      .sort((x, y) => y - x)
      .slice(0, 10)
      .reduce((s, v) => s + v, 0);
  }

  private _staleFeeds(tick: number): FeedId[] {
    if (tick < this.cfg.open + 600 || tick > this.cfg.close) return [];
    return FEEDS.filter((f) => tick - (this._lastArrival.get(f) ?? this.cfg.open) > this.cfg.staleAfter[f]);
  }

  private _rawLevel(
    out60: number,
    position: number,
    share: number,
    runway: number | null,
  ): { level: Level; reasons: string[] } {
    const t = this.cfg.thresholds;
    const a = this.cfg.available;
    const reasons: string[] = [];
    let level: Level = 0;
    const raise = (l: Level, why: string): void => {
      reasons.push(why);
      if (l > level) level = l;
    };
    if (out60 >= t.escalateOut60 * a) raise(3, "out60>=escalate");
    else if (out60 >= t.alertOut60 * a) raise(2, "out60>=alert");
    else if (out60 >= t.watchOut60 * a) raise(1, "out60>=watch");
    if (this.opts.positionRules) {
      if (position <= t.escalatePosition * a) raise(3, "position<=escalate");
      else if (position <= t.alertPosition * a) raise(2, "position<=alert");
      else if (position <= t.watchPosition * a) raise(1, "position<=watch");
      if (runway !== null && runway < t.escalateRunwayMinutes) raise(3, "runway<limit");
    }
    if (this.opts.concentrationRule && share >= t.concentrationShare && out60 >= t.concentrationMinOut60 * a) {
      raise(2, "concentration");
    }
    return { level, reasons };
  }

  /** Up at once. Down one step only after `downAfterTicks` ticks below, and never while a feed is stale. */
  private _step(raw: Level, stale: boolean): void {
    if (raw >= this._level) {
      this._level = raw;
      this._belowTicks = 0;
      return;
    }
    if (!this.opts.hysteresis) {
      this._level = raw;
      return;
    }
    if (stale) {
      this._belowTicks = 0;
      return;
    }
    this._belowTicks++;
    if (this._belowTicks >= this.cfg.thresholds.downAfterTicks) {
      this._level = (this._level - 1) as Level;
      this._belowTicks = 0;
    }
  }
}
