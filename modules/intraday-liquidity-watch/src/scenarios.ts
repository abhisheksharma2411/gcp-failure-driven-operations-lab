// Nine scenarios over one synthetic bank. Each says what it plants and what the
// watcher must do about it. Expectations are written here, before any run, and
// checked by tests/scenarios.test.ts against the oracle.

import { AVAILABLE, CLOSE, EventBook, OPEN, QUIET, broadRun, concentratedExit, deliver, hover, makeAccounts, normalDay, quietDrain, type DeliveryProfile } from "./world.ts";
import type { Restart } from "./sim.ts";
import type { Delivery, Level, TrueEvent, WatchConfig } from "./types.ts";

export const SCENARIO_IDS = ["C0", "D1", "S1", "S2", "S3", "S4", "L1", "F1", "R1", "O1"] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];

/** The stated detection window: true crossing to a person being told. */
export const DETECT_WITHIN = 300;

export const CONFIG: WatchConfig = {
  available: AVAILABLE,
  open: OPEN,
  close: CLOSE,
  tickSeconds: 60,
  thresholds: {
    watchOut60: 0.04,
    alertOut60: 0.08,
    escalateOut60: 0.15,
    watchPosition: 0.8,
    alertPosition: 0.65,
    escalatePosition: 0.5,
    concentrationShare: 0.5,
    concentrationMinOut60: 0.05,
    escalateRunwayMinutes: 180,
    downAfterTicks: 15,
  },
  staleAfter: { wire: 300, instant: 300, book: 300 },
};

export interface Expect {
  maxLevel?: Level; // the design must never go above this
  detect: Level[]; // every true crossing of these levels must be told within DETECT_WITHIN
  detectLate?: { level: Level; withinSeconds: number }; // a slower bound, where the scenario plants lateness
  exactTotals: true; // cumulative totals equal what an exact watcher could know, at every tick
  exactWindows: true; // 15- and 60-minute sums equal the same, at every tick
  staleWithin?: { from: number; seconds: number };
  maxLevelChanges?: number;
}

export interface Built {
  events: TrueEvent[];
  deliveries: Delivery[];
  ledger: { outCount: number; inCount: number; outTotal: number; inTotal: number };
  restart?: Restart;
  config: WatchConfig;
}

export interface Scenario {
  id: ScenarioId;
  title: string;
  planted: string;
  expect: Expect;
  build: () => Built;
}

const ACCOUNTS_SEED = 31;
const DAY_SEED = 2027;
const at = (h: number, m: number): number => h * 3600 + m * 60;

function book(plant?: (b: EventBook) => void): EventBook {
  const accounts = makeAccounts(ACCOUNTS_SEED);
  const b = new EventBook();
  normalDay(b, accounts, DAY_SEED);
  if (plant) plant(b);
  return b;
}

const accounts = (): ReturnType<typeof makeAccounts> => makeAccounts(ACCOUNTS_SEED);

/** Heavier duplication: every documented duplicate source at 2%, plus reprocessing. */
const NOISY = (reprocess: { at: number; span: number }[]): DeliveryProfile => ({
  seed: 11,
  subscriptionDuplicateP: 0.02,
  publishRetryP: 0.02,
  pullRedeliveryP: 0.02,
  reprocess,
  bigDuplicate: { minAmount: 50_000_000, count: 3 },
});

function make(b: EventBook, p: DeliveryProfile, restart?: Restart, config: WatchConfig = CONFIG): Built {
  const events = b.sorted();
  return { events, deliveries: deliver(events, p), ledger: { ...b.ledger }, restart, config };
}

/** L1's wire feed is a file every 20 minutes, so it is only stale after 25 silent minutes. */
const BATCH_CONFIG: WatchConfig = { ...CONFIG, staleAfter: { ...CONFIG.staleAfter, wire: 1500 } };

const largeWire = (b: EventBook): void => b.add("ACCT-00007", "OUT", 120_000_000, at(10, 30), "wire");
const run = (b: EventBook): void => broadRun(b, accounts(), 5, at(11, 45), 3_000_000_000);

export const SCENARIOS: Scenario[] = [
  {
    id: "C0",
    title: "Calm day",
    planted: "nothing; normal flows, light duplication (0.5% per source)",
    expect: { maxLevel: 0, detect: [], exactTotals: true, exactWindows: true },
    build: () => make(book(), QUIET),
  },
  {
    id: "D1",
    title: "Calm day, heavy duplicates",
    planted: "one real $120m wire; 2% duplicates per source; the three largest payments retried by the publisher; a continuous-query reprocess of 15 minutes",
    expect: { maxLevel: 0, detect: [], exactTotals: true, exactWindows: true },
    build: () => make(book(largeWire), NOISY([{ at: at(10, 45), span: 900 }])),
  },
  {
    id: "S1",
    title: "Broad run",
    planted: "$3.0bn of withdrawals by thousands of depositors, peaking at 11:45",
    expect: { detect: [1, 2, 3], exactTotals: true, exactWindows: true },
    build: () => make(book(run), QUIET),
  },
  {
    id: "S2",
    title: "Few large depositors leave",
    planted: "6 large depositors move 25-45% of their balances in 13:00-13:40",
    expect: { maxLevel: 2, detect: [1, 2], exactTotals: true, exactWindows: true },
    build: () =>
      make(
        book((b) => concentratedExit(b, accounts(), 9, { from: at(13, 0), to: at(13, 40) }, 6, { lo: 0.25, hi: 0.45 })),
        QUIET,
      ),
  },
  {
    id: "S3",
    title: "Broad run with heavy duplicates",
    planted: "S1's run; D1's duplication; a continuous-query reprocess of 20 minutes in the middle of the run",
    expect: { detect: [1, 2, 3], exactTotals: true, exactWindows: true },
    build: () => make(book(run), NOISY([{ at: at(11, 40), span: 1200 }])),
  },
  {
    id: "S4",
    title: "Quiet drain",
    planted: "from 08:00 70% of normal inflows never arrive and extra wires leave at $80m an hour; no hour reaches the WATCH line",
    expect: { maxLevel: 1, detect: [1], exactTotals: true, exactWindows: true },
    build: () => make(book((b) => quietDrain(b, accounts(), 17, at(8, 0), 0.7, 80_000_000)), QUIET),
  },
  {
    id: "L1",
    title: "Broad run, wire feed lands as a file every 20 minutes",
    planted: "S1's run; the wire feed is a batch load every 1,200 s",
    expect: { detect: [], detectLate: { level: 1, withinSeconds: 1200 + DETECT_WITHIN }, exactTotals: true, exactWindows: true },
    build: () => make(book(run), { ...QUIET, batchFeed: { feed: "wire", every: 1200 } }, undefined, BATCH_CONFIG),
  },
  {
    id: "F1",
    title: "Broad run, pipeline outage 11:20-12:00",
    planted: "S1's run; nothing reaches BigQuery for 40 minutes, then a backfill",
    expect: {
      detect: [],
      detectLate: { level: 3, withinSeconds: 2400 + DETECT_WITHIN },
      exactTotals: true,
      exactWindows: true,
      staleWithin: { from: at(11, 20), seconds: 300 + 60 + 120 },
    },
    build: () => make(book(run), { ...QUIET, outage: { from: at(11, 20), to: at(12, 0) } }),
  },
  {
    id: "R1",
    title: "Broad run with duplicates, watcher restarts at 11:50",
    planted: "S3; the watcher loses its state at 11:50, is down 2 minutes, rebuilds from the raw table and re-reads 5 minutes of messages",
    expect: { detect: [1, 2, 3], exactTotals: true, exactWindows: true },
    build: () =>
      make(book(run), NOISY([{ at: at(11, 40), span: 1200 }]), { at: at(11, 50), downtime: 120, overlap: 300, rebuild: true }),
  },
  {
    id: "O1",
    title: "Outflow hovering at the WATCH line",
    planted: "extra corporate wires out (matched by wires back in) at $180m an hour, 09:00-16:00",
    expect: { maxLevel: 1, detect: [1], exactTotals: true, exactWindows: true, maxLevelChanges: 10 },
    build: () => make(book((b) => hover(b, accounts(), 13, { from: at(9, 0), to: at(16, 0) }, 180_000_000)), QUIET),
  },
];

const cache = new Map<ScenarioId, Built>();
/** Build once per process; scenarios are deterministic, so caching changes nothing. */
export function built(id: ScenarioId): Built {
  let b = cache.get(id);
  if (!b) {
    const s = SCENARIOS.find((x) => x.id === id);
    if (!s) throw new Error(`unknown scenario ${id}`);
    b = s.build();
    cache.set(id, b);
  }
  return b;
}
