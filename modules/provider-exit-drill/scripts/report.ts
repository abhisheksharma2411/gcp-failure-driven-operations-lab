// make report: run every scenario, the baselines, the oracle and the mutations,
// and write results/. Byte-identical on every run (make determinism checks).

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { detection, runAll, runMutations } from "../src/analysis.ts";
import { FUNCTIONS, PORTABILITY, RATES, baseResources } from "../src/estate.ts";
import { generateRegister, toCsv } from "../src/register.ts";
import { load, sampleIds } from "../src/rows.ts";
import { TODAY } from "../src/scenarios.ts";
import { DEFAULT_POLICY } from "../src/types.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "results");
mkdirSync(OUT, { recursive: true });

const runs = runAll();
const muts = runMutations(runs);
const det = detection(runs);
const overRefused = runs
  .filter((r) => r.scenario.mustRefuse && r.gate.verdict === "FAIL" && r.oracleFailures.length === 0)
  .map((r) => r.scenario.id);

// How many of the warehouse's sample identifiers the lossy loader changes (P6).
const ids = sampleIds("aml-warehouse");
const changed = load(ids, true).filter((v, i) => v !== ids[i]).length;

const json = {
  label: "Simulated result. Synthetic estate; every rate is an assumption (docs/MODEL.md).",
  today: TODAY,
  policy: DEFAULT_POLICY,
  functions: FUNCTIONS,
  resources: baseResources().map((x) => ({ ...x, portability: PORTABILITY[x.kind] })),
  rates: RATES,
  scenarios: runs.map((r) => ({
    id: r.scenario.id,
    title: r.scenario.title,
    planted: r.scenario.planted,
    mustRefuse: r.scenario.mustRefuse,
    verdict: r.gate.verdict,
    findings: r.gate.findings,
    paths: r.gate.paths,
    baselines: { registerYes: r.registerYes, selfReported: r.selfReported },
    oracle: r.oracle,
    oracleFailures: r.oracleFailures,
    drills: r.scenario.drills.map((d) => ({
      id: d.id,
      functionId: d.functionId,
      mode: d.mode,
      day: d.day,
      completed: d.completed,
      reportSays: d.reportSays,
      reportedElapsedDays: d.reportedElapsedDays,
      steps: d.steps,
    })),
  })),
  detection: det,
  mutations: muts,
  overRefused,
  lossyLoader: { sampleIds: ids.length, changed },
};
writeFileSync(join(OUT, "results.json"), JSON.stringify(json, null, 2) + "\n");

const c0 = runs.find((r) => r.scenario.id === "C0");
for (const id of ["C0", "P1"]) {
  const r = runs.find((x) => x.scenario.id === id);
  if (r) writeFileSync(join(OUT, `register-${id}.csv`), toCsv(generateRegister(r.scenario.world, r.scenario.plans, r.scenario.drills)));
}

const L: string[] = [];
L.push("# Provider exit drill - results", "");
L.push("Simulated result. Synthetic estate, synthetic drills, assumed transfer rates. Regenerate with `make report`.", "");
L.push(`Today is day ${TODAY}. A drill counts for ${DEFAULT_POLICY.reviewPeriodDays} days and must move at least ${DEFAULT_POLICY.minVolumeRatio * 100}% of each resource's data. Required modes: ${DEFAULT_POLICY.modes.join(", ")}.`, "");
L.push("## Scenarios", "");
L.push("| ID | Scenario | Must | Evidence gate | Register says Yes | Self-reported drill | Provider-loss day fails |");
L.push("|---|---|---|---|---|---|---|");
for (const r of runs) {
  L.push(`| ${r.scenario.id} | ${r.scenario.title} | ${r.scenario.mustRefuse ? "refuse" : "pass"} | ${r.gate.verdict} | ${r.registerYes} | ${r.selfReported} | ${r.oracleFailures.join(", ") || "none"} |`);
}
L.push("", "## Findings", "");
for (const r of runs) {
  L.push(`### ${r.scenario.id} - ${r.scenario.title}`, "", `Planted: ${r.scenario.planted}.`, "");
  if (r.gate.findings.length === 0) L.push("- no findings");
  for (const f of r.gate.findings) L.push(`- \`${f.check}\` ${f.functionId}${f.mode ? "/" + f.mode : ""}: ${f.detail}`);
  L.push("", "Provider-loss day: " + r.oracle.map((o) => `${o.functionId}/${o.mode} ${o.ok ? "ok" : "FAILS"} (${o.elapsedDays ?? "-"} of ${o.budgetDays} days; ${o.reason})`).join("; ") + ".", "");
}
L.push("## Detection", "");
L.push("| Gate | Refused (must refuse) | Passed (must pass) | Passed although the provider-loss day fails |");
L.push("|---|---|---|---|");
for (const d of det) {
  L.push(`| ${d.gate} | ${d.refused} of ${d.ofMustRefuse} | ${d.passedMustPass} of ${d.ofMustPass} | ${d.passedWhileOracleFails.length} (${d.passedWhileOracleFails.join(", ") || "none"}) |`);
}
L.push("", `Refused by the evidence gate although the provider-loss day succeeds (unproven, not broken): ${overRefused.join(", ")}.`, "");
L.push("## Mutations: each check switched off in turn", "");
L.push("| Check off | Must-refuse scenarios that turn PASS | Caught by the oracle | Clean pack still passes |");
L.push("|---|---|---|---|");
for (const m of muts) {
  L.push(`| \`${m.check}\` | ${m.turnsGreen.join(", ") || "none"} | ${m.caughtByOracle.join(", ") || "none"} | ${m.cleanStillPass ? "yes" : "NO"} |`);
}
L.push("", "## Timed drills, clean pack (C0)", "");
L.push("| Function | Mode | Measured elapsed (days) | Transition period (days) | Provider-loss day (days) |");
L.push("|---|---|---|---|---|");
if (c0) {
  for (const p of c0.gate.paths) {
    const o = c0.oracle.find((x) => x.functionId === p.functionId && x.mode === p.mode);
    const fn = FUNCTIONS.find((f) => f.id === p.functionId);
    L.push(`| ${p.functionId} | ${p.mode} | ${p.measuredElapsedDays} | ${fn?.budgetDays} | ${o?.elapsedDays} |`);
  }
}
L.push("", `Lossy loader (P6): ${changed} of ${ids.length} sample identifiers in aml-warehouse change when parsed through a double; the row count does not.`, "");
writeFileSync(join(OUT, "report.md"), L.join("\n"));

const failed = runs.filter((r) => (r.scenario.mustRefuse ? r.gate.verdict !== "FAIL" : r.gate.verdict !== "PASS")).length;
console.log(`report: ${runs.length} scenarios, ${failed} failures; wrote results/results.json, results/report.md, results/register-C0.csv, results/register-P1.csv`);
if (failed > 0) process.exit(1);
