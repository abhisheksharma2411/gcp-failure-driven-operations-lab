// A synthetic bank's payment day, and the copies a real pipeline would deliver.
//
// Part 1 makes the TRUE events: normal outflows and inflows over a business day,
// plus whatever a scenario plants (a broad run, a few large depositors leaving).
// Part 2 makes the DELIVERIES: every copy of every event that reaches the
// watcher, with commit and arrival times, including the duplicates that the
// Google Cloud documentation says can happen on each hop.
//
// The generator also keeps its own running totals of the true events, written
// here as they are made. A test checks the oracle against them, so a bug in the
// oracle's sums cannot hide behind a bug in the generator.

import { expGap, intIn, logNormal, rng, type Rng } from "./rng.ts";
import type { CopyCause, Delivery, Direction, FeedId, TrueEvent } from "./types.ts";

export const OPEN = 7 * 3600; // 07:00
export const CLOSE = 18 * 3600; // 18:00
export const AVAILABLE = 8_000_000_000; // $8.0 billion available at the start of the day

export interface Account {
  id: string;
  balance: number;
  large: boolean;
}

export function makeAccounts(seed: number): Account[] {
  const r = rng(seed);
  const out: Account[] = [];
  for (let i = 0; i < 20_000; i++) {
    const large = i < 200;
    const balance = large ? intIn(r, 20, 300) * 1_000_000 : logNormal(r, 250_000, 1.0, 5_000_000);
    out.push({ id: `ACCT-${String(i + 1).padStart(5, "0")}`, balance, large });
  }
  return out;
}

/** Rate multiplier through the day. */
function shape(t: number): number {
  const h = t / 3600;
  if (h < 9) return 0.7;
  if (h < 12) return 1.3;
  if (h < 14) return 1.0;
  if (h < 16) return 1.2;
  return 0.6;
}

function pickFeed(r: Rng): FeedId {
  const x = r();
  if (x < 0.3) return "wire";
  if (x < 0.75) return "instant";
  return "book";
}

export interface TrueLedger {
  outCount: number;
  inCount: number;
  outTotal: number;
  inTotal: number;
}

export class EventBook {
  readonly events: TrueEvent[] = [];
  readonly ledger: TrueLedger = { outCount: 0, inCount: 0, outTotal: 0, inTotal: 0 };
  private _seq = 0;

  add(account: string, direction: Direction, amount: number, eventTime: number, feed: FeedId): void {
    this._seq++;
    this.events.push({ eventId: `EV-${String(this._seq).padStart(7, "0")}`, account, direction, amount, eventTime, feed });
    if (direction === "OUT") {
      this.ledger.outCount++;
      this.ledger.outTotal += amount;
    } else {
      this.ledger.inCount++;
      this.ledger.inTotal += amount;
    }
  }

  /** Remove events (for example, inflows that never come). The ledger is reduced to match. */
  remove(keep: (e: TrueEvent) => boolean): void {
    // Decide once per event: `keep` may draw random numbers, so calling it twice
    // would keep one set of events and debit the ledger for another.
    const decisions = this.events.map(keep);
    const kept = this.events.filter((_, i) => decisions[i]);
    for (const [i, e] of this.events.entries()) {
      if (decisions[i]) continue;
      if (e.direction === "OUT") {
        this.ledger.outCount--;
        this.ledger.outTotal -= e.amount;
      } else {
        this.ledger.inCount--;
        this.ledger.inTotal -= e.amount;
      }
    }
    this.events.length = 0;
    this.events.push(...kept);
  }

  sorted(): TrueEvent[] {
    return [...this.events].sort((a, b) => a.eventTime - b.eventTime || (a.eventId < b.eventId ? -1 : 1));
  }
}

/** Normal day: retail and corporate flows both ways, roughly balanced. */
export function normalDay(book: EventBook, accounts: Account[], seed: number): void {
  const r = rng(seed);
  const small = accounts.filter((a) => !a.large);
  const large = accounts.filter((a) => a.large);
  for (const dir of ["OUT", "IN"] as const) {
    let t = OPEN;
    while (true) {
      t += expGap(r, 1.25 / shape(t));
      if (t >= CLOSE) break;
      const a = small[intIn(r, 0, small.length - 1)];
      book.add(a.id, dir, logNormal(r, 22_000, 1.1, 2_000_000), t, pickFeed(r));
    }
    t = OPEN;
    while (true) {
      t += expGap(r, 900);
      if (t >= CLOSE) break;
      const a = large[intIn(r, 0, large.length - 1)];
      book.add(a.id, dir, intIn(r, 2, 20) * 1_000_000, t, "wire");
    }
  }
}

/** A broad run: many depositors leave over a few hours, peaking near `peak`. */
export function broadRun(book: EventBook, accounts: Account[], seed: number, peak: number, total: number): void {
  const r = rng(seed);
  const small = accounts.filter((a) => !a.large);
  const large = accounts.filter((a) => a.large);
  let planted = 0;
  const when = (): number => {
    // logistic arrival around `peak`, scale 15 minutes, bounded to the day
    const u = Math.min(Math.max(r(), 1e-6), 1 - 1e-6);
    const t = Math.round(peak + 900 * Math.log(u / (1 - u)));
    return Math.min(CLOSE - 60, Math.max(OPEN + 60, t));
  };
  while (planted < total) {
    const useLarge = r() < 0.04;
    const a = useLarge ? large[intIn(r, 0, large.length - 1)] : small[intIn(r, 0, small.length - 1)];
    const amount = Math.max(1_000, Math.round(a.balance * (0.3 + 0.6 * r())));
    book.add(a.id, "OUT", amount, when(), useLarge ? "wire" : pickFeed(r));
    planted += amount;
  }
}

/** A few large depositors move part of their balances in a short span, in several wires each. */
export function concentratedExit(
  book: EventBook,
  accounts: Account[],
  seed: number,
  window: { from: number; to: number },
  holders: number,
  fraction: { lo: number; hi: number },
): void {
  const r = rng(seed);
  const { from, to } = window;
  const large = accounts.filter((a) => a.large).slice(0, holders);
  for (const a of large) {
    const wires = intIn(r, 2, 4);
    const share = (fraction.lo + (fraction.hi - fraction.lo) * r()) / wires;
    for (let w = 0; w < wires; w++) {
      book.add(a.id, "OUT", Math.round(a.balance * share), intIn(r, from, to), "wire");
    }
  }
}

/**
 * A quiet drain: from `from`, a share of normal inflows never arrives and extra
 * wires leave at `perHour`. No single hour looks bad; the position does.
 */
export function quietDrain(book: EventBook, accounts: Account[], seed: number, from: number, inflowLoss: number, perHour: number): void {
  const r = rng(seed);
  book.remove((e) => !(e.direction === "IN" && e.eventTime >= from && r() < inflowLoss));
  const large = accounts.filter((a) => a.large);
  let t = from;
  while (true) {
    t += expGap(r, (3600 * 6_000_000) / perHour);
    if (t >= CLOSE) break;
    book.add(large[intIn(r, 0, large.length - 1)].id, "OUT", intIn(r, 3, 9) * 1_000_000, t, "wire");
  }
}

/**
 * Extra corporate wires out, matched by wires back in 10-30 minutes later, so the
 * 60-minute outflow hovers near a threshold while the position barely moves.
 */
export function hover(book: EventBook, accounts: Account[], seed: number, window: { from: number; to: number }, perHour: number): void {
  const r = rng(seed);
  const large = accounts.filter((a) => a.large);
  const meanAmount = 6_000_000;
  let t = window.from;
  while (true) {
    t += expGap(r, (3600 * meanAmount) / perHour);
    if (t >= window.to) break;
    const a = large[intIn(r, 0, large.length - 1)];
    const amount = intIn(r, 3, 9) * 1_000_000;
    book.add(a.id, "OUT", amount, t, "wire");
    book.add(a.id, "IN", amount, t + intIn(r, 600, 1800), "wire");
  }
}

// ---------------------------------------------------------------- deliveries

export interface DeliveryProfile {
  seed: number;
  subscriptionDuplicateP: number; // BigQuery subscription is at-least-once
  publishRetryP: number; // publisher retries give a second message id
  pullRedeliveryP: number; // watcher's pull subscription redelivers
  reprocess: { at: number; span: number }[]; // continuous query re-exports rows committed in [at-span, at)
  batchFeed?: { feed: FeedId; every: number }; // this feed lands as a file every N seconds
  outage?: { from: number; to: number }; // nothing commits in [from, to); rows land at `to`
  bigDuplicate?: { minAmount: number; count: number }; // force publish retries on the largest payments
}

export const QUIET: DeliveryProfile = {
  seed: 7,
  subscriptionDuplicateP: 0.005,
  publishRetryP: 0.005,
  pullRedeliveryP: 0.005,
  reprocess: [],
};

/**
 * Every copy that reaches the watcher, in arrival order. The raw table holds the
 * same rows with their commit times; the watcher's rebuild reads it (sim.ts).
 */
export function deliver(events: TrueEvent[], p: DeliveryProfile): Delivery[] {
  const r = rng(p.seed);
  const out: Delivery[] = [];
  let msg = 0;
  const forcedRetry = new Set<string>();
  const big = p.bigDuplicate;
  if (big) {
    events
      .filter((e) => e.amount >= big.minAmount)
      .sort((a, b) => b.amount - a.amount || (a.eventId < b.eventId ? -1 : 1))
      .slice(0, big.count)
      .forEach((e) => forcedRetry.add(e.eventId));
  }
  const commitOf = (e: TrueEvent, extra: number): number => {
    let c = e.eventTime + extra;
    if (p.batchFeed && e.feed === p.batchFeed.feed) c = (Math.floor(e.eventTime / p.batchFeed.every) + 1) * p.batchFeed.every + intIn(r, 5, 40);
    if (p.outage && c >= p.outage.from && c < p.outage.to) c = p.outage.to + intIn(r, 5, 120);
    return c;
  };
  const push = (e: TrueEvent, commitTime: number, cause: CopyCause, messageId?: string): Delivery => {
    const d: Delivery = {
      ...e,
      commitTime,
      arrivalTime: commitTime + intIn(r, 5, 15),
      messageId: messageId ?? `msg-${String(++msg).padStart(8, "0")}`,
      cause,
    };
    out.push(d);
    return d;
  };
  for (const e of events) {
    const base = r() < 0.02 ? intIn(r, 60, 180) : intIn(r, 3, 20);
    const orig = push(e, commitOf(e, base), "original");
    if (r() < p.subscriptionDuplicateP) push(e, orig.commitTime + intIn(r, 10, 60), "subscription-duplicate");
    if (r() < p.publishRetryP || forcedRetry.has(e.eventId)) push(e, commitOf(e, base + intIn(r, 2, 30)), "publish-retry");
    if (r() < p.pullRedeliveryP) {
      out.push({ ...orig, arrivalTime: orig.arrivalTime + intIn(r, 10, 600), cause: "pull-redelivery" });
    }
  }
  // Continuous-query reprocessing: rows committed in [at-span, at) are exported again.
  for (const rp of p.reprocess) {
    const again = out.filter((d) => d.commitTime >= rp.at - rp.span && d.commitTime < rp.at && d.cause !== "pull-redelivery");
    for (const d of again) {
      out.push({ ...d, arrivalTime: rp.at + intIn(r, 5, 120), messageId: `msg-${String(++msg).padStart(8, "0")}`, cause: "cq-reprocess" });
    }
  }
  return out.sort((a, b) => a.arrivalTime - b.arrivalTime || (a.messageId < b.messageId ? -1 : a.messageId > b.messageId ? 1 : 0));
}
