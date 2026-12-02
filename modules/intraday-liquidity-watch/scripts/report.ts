// Runs every scenario through the design and both baselines, runs every
// mutation, and writes results/results.json and results/report.md.
// Every figure in the article comes from these two files. No timestamps of the
// run itself, so a re-run is byte-identical.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BASELINES, BASELINE_NAMES, BASELINE_OPTIONS } from "../src/baselines.ts";
import { EXAMPLE_COPIES, exampleTotals } from "../src/example.ts";
import { crossing } from "../src/oracle.ts";
import { DETECT_WITHIN, SCENARIOS, built, type ScenarioId } from "../src/scenarios.ts";
import { ALERT_DELAY, firstNotified, run } from "../src/sim.ts";
import { LEVEL_NAMES, type CopyCause, type Level } from "../src/types.ts";
import { MUTATIONS, truthOf, verdict } from "../src/verdict.ts";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "results");
mkdirSync(out, { recursive: true });

const pct = (x: number, a: number): number => Math.round((10000 * x) / a) / 100;
const hhmm = (t: number | null): string =>
  t === null ? "-" : `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}`;
const musd = (x: number): number => Math.round(x / 100_000) / 10; // $ millions, one decimal

let failures = 0;
const scenarios = SCENARIOS.map((s) => {
  const b = built(s.id);
  const a = b.config.available;
  const th = b.config.thresholds;
  const tr = truthOf(s.id);
  const v = verdict(s.id);
  if (!v.pass) failures++;
  const causes: Record<CopyCause, number> = {
    original: 0,
    "subscription-duplicate": 0,
    "publish-retry": 0,
    "cq-reprocess": 0,
    "pull-redelivery": 0,
  };
  for (const d of b.deliveries) causes[d.cause]++;
  const peak = (xs: { out60: number }[]): number => xs.reduce((m, x) => Math.max(m, x.out60), 0);
  const last = <T>(xs: T[]): T => xs[xs.length - 1];
  const baselines = Object.fromEntries(
    BASELINES.map((id) => {
      const r = run(b.config, b.deliveries, BASELINE_OPTIONS[id]);
      const lagOf = (l: Level): number | null => {
        const c = crossing(tr, l, th, a);
        const told = firstNotified(r, l);
        return c !== null && told !== null ? told - c : null;
      };
      return [
        id,
        {
          peakOut60Pct: pct(peak(r.snapshots), a),
          maxLevel: LEVEL_NAMES[r.snapshots.reduce((m, x) => Math.max(m, x.level), 0)],
          overCountAtCloseUsdM: musd(last(r.snapshots).cumOut - last(tr).cumOut),
          firstWatch: hhmm(firstNotified(r, 1)),
          firstAlert: hhmm(firstNotified(r, 2)),
          lags: { WATCH: lagOf(1), ALERT: lagOf(2), ESCALATE: lagOf(3) },
          levelChanges: r.notifications.filter((n) => n.kind !== "STALE").length,
        },
      ];
    }),
  );
  return {
    id: s.id,
    title: s.title,
    planted: s.planted,
    trueEvents: b.events.length,
    deliveries: b.deliveries.length,
    copiesByCause: causes,
    truth: {
      peakOut60Pct: pct(peak(tr), a),
      minPositionPct: pct(
        tr.reduce((m, x) => Math.min(m, x.position), Number.POSITIVE_INFINITY),
        a,
      ),
      crossings: { WATCH: hhmm(crossing(tr, 1, th, a)), ALERT: hhmm(crossing(tr, 2, th, a)), ESCALATE: hhmm(crossing(tr, 3, th, a)) },
    },
    design: {
      pass: v.pass,
      checks: v.checks.map((c) => ({ name: c.name, pass: c.pass, detail: c.detail })),
      peakOut60Pct: pct(peak(v.run.snapshots), a),
      maxLevel: LEVEL_NAMES[v.run.snapshots.reduce((m, x) => Math.max(m, x.level), 0)],
      overCountAtCloseUsdM: musd(last(v.run.snapshots).cumOut - last(tr).cumOut),
      duplicatesDropped: v.run.duplicatesDropped,
      conflicts: v.run.conflicts,
      lags: { WATCH: v.lags[1] ?? null, ALERT: v.lags[2] ?? null, ESCALATE: v.lags[3] ?? null },
      notifications: v.run.notifications.map((n) => ({ at: hhmm(n.at), kind: n.kind, level: n.level, feeds: n.feeds ?? [] })),
    },
    baselines,
  };
});

const mutations = MUTATIONS.map((m) => {
  const reddened = SCENARIOS.map((s) => {
    const v = verdict(s.id, m);
    if (v.pass) return null;
    const bad = v.checks.filter((c) => !c.pass);
    return { id: s.id, failed: bad.map((c) => c.name), details: bad.map((c) => `${c.name}: ${c.detail}`) };
  }).filter((x) => x !== null);
  return { mutation: m, reddened };
});

/** One point per tick for the charts: truth, design and B1, as % of opening liquidity. */
function seriesFor(id: ScenarioId): { tick: number; truth: number; design: number; B1: number; designLevel: number; B1Level: number }[] {
  const b = built(id);
  const a = b.config.available;
  const tr = truthOf(id);
  const d = verdict(id).run.snapshots;
  const b1 = run(b.config, b.deliveries, BASELINE_OPTIONS.B1).snapshots;
  return tr.map((t, i) => ({
    tick: t.tick,
    truth: pct(t.out60, a),
    design: pct(d[i].out60, a),
    B1: pct(b1[i].out60, a),
    designLevel: d[i].level,
    B1Level: b1[i].level,
  }));
}

const ex = exampleTotals();
const results = {
  label: "Simulated result",
  model: {
    availableAtOpenUsd: SCENARIOS.length > 0 ? built("C0").config.available : 0,
    detectWithinSeconds: DETECT_WITHIN,
    alertDelaySeconds: ALERT_DELAY,
    thresholds: built("C0").config.thresholds,
  },
  example: {
    copies: EXAMPLE_COPIES,
    totalsUsdM: { truth: musd(ex.truth), B1: musd(ex.B1), B2: musd(ex.B2), design: musd(ex.design) },
  },
  scenarios,
  mutations,
  series: { D1: seriesFor("D1"), S3: seriesFor("S3") },
  failures,
};
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 1) + "\n");

// ---------------------------------------------------------------- report.md
const L: string[] = [];
L.push("# intraday-liquidity-watch — results", "");
L.push("**Simulated result.** Synthetic bank, synthetic payments. Generated by `make report`; do not edit.", "");
L.push(
  `Opening liquidity $${musd(results.model.availableAtOpenUsd).toLocaleString("en-US")}m. Stated detection window: a person is told within ${DETECT_WITHIN} s of the true crossing (the model adds ${ALERT_DELAY} s for alerting). Windows are [t - 60 min, t) in event time.`,
  "",
);
L.push("## Worked example (four payments, eight copies)", "");
L.push("| Way of counting | Total outflow |", "|---|---:|");
L.push(`| true payments | $${results.example.totalsUsdM.truth}m |`);
L.push(`| B1 ${BASELINE_NAMES.B1} | $${results.example.totalsUsdM.B1}m |`);
L.push(`| B2 ${BASELINE_NAMES.B2} | $${results.example.totalsUsdM.B2}m |`);
L.push(`| design: dedup on the source event id | $${results.example.totalsUsdM.design}m |`, "");
L.push("## Scenarios — the design", "");
L.push("| ID | Scenario | True peak 60-min outflow | Design peak | True crossings W / A / E | Told after (s) W / A / E | Over-count at close | Pass |");
L.push("|---|---|---:|---:|---|---|---:|---|");
for (const s of scenarios) {
  const lg = s.design.lags;
  const f = (x: number | null): string => (x === null ? "-" : String(x));
  L.push(
    `| ${s.id} | ${s.title} | ${s.truth.peakOut60Pct}% | ${s.design.peakOut60Pct}% | ${s.truth.crossings.WATCH} / ${s.truth.crossings.ALERT} / ${s.truth.crossings.ESCALATE} | ${f(lg.WATCH)} / ${f(lg.ALERT)} / ${f(lg.ESCALATE)} | $${s.design.overCountAtCloseUsdM}m | ${s.design.pass ? "PASS" : "FAIL"} |`,
  );
}
L.push("", "## Scenarios — baselines", "");
L.push("| ID | B1 peak | B1 max level | B1 over-count | B2 peak | B2 max level | B2 over-count | Design max level |");
L.push("|---|---:|---|---:|---:|---|---:|---|");
for (const s of scenarios) {
  const b1 = s.baselines.B1;
  const b2 = s.baselines.B2;
  L.push(
    `| ${s.id} | ${b1.peakOut60Pct}% | ${b1.maxLevel} | $${b1.overCountAtCloseUsdM}m | ${b2.peakOut60Pct}% | ${b2.maxLevel} | $${b2.overCountAtCloseUsdM}m | ${s.design.maxLevel} |`,
  );
}
L.push("", "## Copies delivered, by cause", "");
L.push("| ID | true events | original | subscription duplicate | publish retry | continuous-query reprocess | pull redelivery |");
L.push("|---|---:|---:|---:|---:|---:|---:|");
for (const s of scenarios) {
  const c = s.copiesByCause;
  L.push(`| ${s.id} | ${s.trueEvents} | ${c.original} | ${c["subscription-duplicate"]} | ${c["publish-retry"]} | ${c["cq-reprocess"]} | ${c["pull-redelivery"]} |`);
}
L.push("", "## Mutations — each must turn named scenarios red", "");
L.push("| Mutation | Scenarios reddened (failed checks) |", "|---|---|");
for (const m of mutations) L.push(`| ${m.mutation} | ${m.reddened.map((r) => `${r.id} (${r.details.join("; ")})`).join("<br>") || "none"} |`);
L.push("", `Scenario failures: ${failures}`, "");
writeFileSync(join(out, "report.md"), L.join("\n"));

console.log(`report: ${scenarios.length} scenarios, ${failures} failures, ${mutations.length} mutations -> results/`);
if (failures > 0) process.exit(1);
