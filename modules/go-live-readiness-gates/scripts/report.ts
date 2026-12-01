// Runs every scenario and writes results/results.json, results/report.md and a
// generated board summary and one-line-per-criterion status memo for five
// scenarios under results/summaries/.
// Every figure in the article comes from these files. No timestamps of the run
// itself, so a re-run is byte-identical.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BASELINES, baselineVerdict, renderMemo } from "../src/baselines.ts";
import { MUTATIONS, evaluate, signature, type Mutation } from "../src/gate.ts";
import { GO_LIVE_SEED, OUTCOME_THRESHOLD, goLiveDay, pageOneMisses, waiverReasonsMissing } from "../src/oracle.ts";
import { SCENARIOS, type ScenarioId } from "../src/scenarios.ts";
import { renderSummary } from "../src/summary.ts";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "results");
rmSync(join(out, "summaries"), { recursive: true, force: true });
mkdirSync(join(out, "summaries"), { recursive: true });

const pct = (a: number, b: number): number => (b === 0 ? 0 : Math.round((10000 * a) / b) / 100);
const SUMMARIES: ScenarioId[] = ["C0", "T1", "T2", "K1", "R2"];

let failures = 0;
const scenarios = SCENARIOS.map((s) => {
  const input = s.build();
  const d = evaluate(input);
  const sig = signature(d);
  const perf = input.evidence.find((e) => e.kind === "PERF_TEST");
  const live = goLiveDay(input);
  const summary = renderSummary(d, `${s.id} ${s.title}`);
  const memo = renderMemo(input);
  const pass = d.verdict === s.truth.expectedVerdict;
  if (!pass) failures++;
  if (SUMMARIES.includes(s.id)) {
    writeFileSync(join(out, "summaries", `${s.id}.md`), summary);
    writeFileSync(join(out, "summaries", `${s.id}.memo.md`), memo);
  }
  const caveatCount = input.evidence.reduce((n, e) => n + e.caveats.length, 0);
  const waiverIds = input.waivers.map((w) => w.id);
  return {
    id: s.id,
    title: s.title,
    group: s.group,
    planted: s.truth.planted,
    expectedVerdict: s.truth.expectedVerdict,
    verdict: d.verdict,
    pass,
    findings: sig,
    baselines: Object.fromEntries(BASELINES.map((b) => [b, baselineVerdict(b, input)])),
    loadTest:
      perf && perf.kind === "PERF_TEST"
        ? {
            declaredSites: perf.declaredSites,
            sessions: perf.measured.sessions,
            requests: perf.measured.requests,
            requestsBySite: perf.measured.requestsBySite,
            crossSiteSessions: perf.measured.crossSiteSessions,
            failedSessions: perf.measured.failedSessions,
            failedPct: pct(perf.measured.failedSessions, perf.measured.sessions),
            reportSaysPassed: perf.passed,
          }
        : null,
    goLiveDay: {
      sessions: live.sessions,
      crossSiteSessions: live.crossSiteSessions,
      failedSessions: live.failedSessions,
      failedPct: pct(live.failedSessions, live.sessions),
      breaks: live.failedSessions > OUTCOME_THRESHOLD * live.sessions,
    },
    pageOne: {
      caveatsAndWaivers: caveatCount + waiverIds.length,
      visibleInSummary: caveatCount + waiverIds.length - pageOneMisses(input, summary).length - waiverReasonsMissing(input, summary, waiverIds).length,
      visibleInMemo: caveatCount + waiverIds.length - pageOneMisses(input, memo).length - waiverReasonsMissing(input, memo, waiverIds).length,
    },
    summaryLines: summary.split("\n").length - 1,
  };
});

const refuse = scenarios.filter((s) => s.expectedVerdict === "NO_GO");
const detection = {
  scenariosThatMustBeRefused: refuse.length,
  refusedBy: {
    checklist: refuse.filter((s) => s.baselines.checklist === "NO_GO").map((s) => s.id),
    declared: refuse.filter((s) => s.baselines.declared === "NO_GO").map((s) => s.id),
    evidenceGate: refuse.filter((s) => s.verdict === "NO_GO").map((s) => s.id),
  },
};

const mutations = MUTATIONS.map((m: Mutation) => ({
  mutation: m,
  reddens: SCENARIOS.filter((s) => {
    const input = s.build();
    const mut = evaluate(input, m);
    return mut.verdict !== s.truth.expectedVerdict || JSON.stringify(signature(mut)) !== JSON.stringify(signature(evaluate(input)));
  }).map((s) => s.id),
}));

const outcomeOracle = scenarios.map((s) => ({ id: s.id, goLiveBreaks: s.goLiveDay.breaks, verdict: s.verdict, consistent: !(s.goLiveDay.breaks && s.verdict === "GO") }));
if (outcomeOracle.some((o) => !o.consistent)) failures++;

const results = {
  module: "go-live-readiness-gates",
  label: "Simulated result",
  decisionAt: "2027-04-16T09:00Z (synthetic)",
  goLiveSeed: GO_LIVE_SEED,
  scenarios,
  detection,
  mutations,
  outcomeOracle,
  failures,
};
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2) + "\n");

const md: string[] = [];
md.push("# Go-live readiness gate - report");
md.push("");
md.push("Simulated result. Synthetic platform, suppliers and data; decision time 2027-04-16 09:00 UTC. Regenerate with `make report`.");
md.push("");
md.push("## Verdicts");
md.push("");
md.push("| id | scenario | expected | evidence gate | checklist | declared scope | findings |");
md.push("|---|---|---|---|---|---|---|");
for (const s of scenarios) {
  md.push(`| ${s.id} | ${s.title} | ${s.expectedVerdict} | ${s.verdict} | ${s.baselines.checklist} | ${s.baselines.declared} | ${s.findings.join("<br>") || "-"} |`);
}
md.push("");
md.push("## Load test versus simulated go-live day");
md.push("");
md.push("| id | sites declared | requests A / B | sessions crossing sites | failed in test | report says | failed on go-live day |");
md.push("|---|---|---|---:|---:|---|---:|");
for (const s of scenarios) {
  const t = s.loadTest;
  if (!t) continue;
  md.push(
    `| ${s.id} | ${t.declaredSites.join("+")} | ${t.requestsBySite.A} / ${t.requestsBySite.B} | ${t.crossSiteSessions} | ${t.failedSessions} (${t.failedPct}%) | ${t.reportSaysPassed ? "PASS" : "FAIL"} | ${s.goLiveDay.failedSessions} (${s.goLiveDay.failedPct}%) |`,
  );
}
md.push("");
md.push(`## Detection: ${refuse.length} scenarios that must be refused`);
md.push("");
md.push("| gate | refused | which |");
md.push("|---|---:|---|");
md.push(`| checklist (reports say PASS) | ${detection.refusedBy.checklist.length} | ${detection.refusedBy.checklist.join(", ")} |`);
md.push(`| declared scope and age | ${detection.refusedBy.declared.length} | ${detection.refusedBy.declared.join(", ")} |`);
md.push(`| evidence gate | ${detection.refusedBy.evidenceGate.length} | ${detection.refusedBy.evidenceGate.join(", ")} |`);
md.push("");
md.push("## Page one: caveats and waiver reasons visible");
md.push("");
md.push("| id | items | in generated summary | in status memo |");
md.push("|---|---:|---:|---:|");
for (const s of scenarios.filter((x) => x.pageOne.caveatsAndWaivers > 0)) {
  md.push(`| ${s.id} | ${s.pageOne.caveatsAndWaivers} | ${s.pageOne.visibleInSummary} | ${s.pageOne.visibleInMemo} |`);
}
md.push("");
md.push("## Mutations");
md.push("");
md.push("| mutation | scenarios reddened |");
md.push("|---|---|");
for (const m of mutations) md.push(`| ${m.mutation} | ${m.reddens.join(", ")} |`);
md.push("");
md.push(`Outcome oracle (go-live day, seed ${GO_LIVE_SEED}): ${outcomeOracle.filter((o) => o.consistent).length} of ${outcomeOracle.length} consistent - no plain GO where go-live breaks.`);
md.push("");
writeFileSync(join(out, "report.md"), md.join("\n"));

console.log(`report: ${scenarios.length} scenarios, ${failures} failures; wrote results/results.json, results/report.md, ${SUMMARIES.length} summaries and status memos`);
if (failures > 0) process.exit(1);
