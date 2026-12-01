// Harness guards: the synthetic world must produce the planted effects BEFORE
// any gate looks at it. If these fail, every other test is measuring nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { estateDigest } from "../src/digest.ts";
import { runDrill } from "../src/drill.ts";
import { baseWorld, cloneWorld } from "../src/estate.ts";
import { providerLossDay } from "../src/oracle.ts";
import { checksum, load, sampleIds } from "../src/rows.ts";
import { buildScenarios, scenario } from "../src/scenarios.ts";

const must = (id: string) => {
  const s = scenario(id);
  assert.ok(s, `scenario ${id} exists`);
  return s;
};

test("harness: scenarios are deterministic", () => {
  assert.equal(JSON.stringify(buildScenarios()), JSON.stringify(buildScenarios()));
});

test("harness: 16 scenarios, 3 must pass and 13 must refuse", () => {
  const all = buildScenarios();
  assert.equal(all.length, 16);
  assert.equal(all.filter((s) => s.mustRefuse).length, 13);
});

test("harness: in the clean pack the drill's schedule and the oracle's agree to the day", () => {
  // Two different scheduling algorithms (forward pass vs memoised longest path).
  const c0 = must("C0");
  const truth = providerLossDay(c0.world, c0.plans);
  for (const d of c0.drills.filter((x) => c0.world.functions.find((f) => f.id === x.functionId)?.critical)) {
    const o = truth.find((t) => t.functionId === d.functionId && t.mode === d.mode);
    assert.equal(d.reportedElapsedDays, o?.elapsedDays, `${d.functionId}/${d.mode}`);
  }
});

test("harness: the clean pack's drills are not trivially short (rebuild is on the critical path)", () => {
  const c0 = must("C0");
  const pay = c0.drills.find((d) => d.functionId === "PAY" && d.mode === "orderly");
  assert.equal(pay?.reportedElapsedDays, 49);
});

test("harness: P4's sample drill measures far less than the real exit takes", () => {
  const p4 = must("P4");
  const d = p4.drills.find((x) => x.functionId === "AML" && x.mode === "orderly");
  const o = providerLossDay(p4.world, p4.plans).find((x) => x.functionId === "AML" && x.mode === "orderly");
  assert.equal(d?.reportedElapsedDays, 38);
  assert.equal(o?.elapsedDays, 122);
});

test("harness: a lossy loader keeps the row count and changes the values", () => {
  const ids = sampleIds("aml-warehouse");
  const out = load(ids, true);
  assert.equal(out.length, ids.length);
  assert.notEqual(checksum(out), checksum(ids));
  assert.equal(out.filter((v, i) => v !== ids[i]).length, 1987);
  assert.equal(checksum(load(ids, false)), checksum(ids));
});

test("harness: the checksum is not constant (it would hide every integrity defect)", () => {
  assert.notEqual(checksum(sampleIds("a")), checksum(sampleIds("b")));
  assert.notEqual(checksum(["1"]), checksum(["2"]));
});

test("harness: a stressed drill cannot start without a copy outside the provider", () => {
  const w = baseWorld();
  w.copies = w.copies.filter((c) => c.resourceId !== "aml-warehouse");
  const plan = { functionId: "AML", resources: ["aml-warehouse", "aml-scoring"], target: "alternative-provider" as const };
  assert.equal(runDrill(w, plan, "stressed", 940, { id: "x" }), null);
  assert.ok(runDrill(w, plan, "orderly", 940, { id: "y" }));
});

test("harness: P3's plan omits a resource the inventory has", () => {
  const p3 = must("P3");
  const plan = p3.plans.find((p) => p.functionId === "PAY");
  assert.ok(p3.world.resources.some((x) => x.id === "pay-events"));
  assert.ok(!plan?.resources.includes("pay-events"));
});

test("harness: the estate digest ignores labels and size, and sees a key change", () => {
  const w = baseWorld();
  const plan = { functionId: "PAY", resources: ["pay-ledger"], target: "alternative-provider" as const };
  const a = estateDigest(w, plan, "PAY");
  const w2 = cloneWorld(w);
  const l2 = w2.resources.find((x) => x.id === "pay-ledger");
  if (l2) { l2.labels = { any: "thing" }; l2.sizeGiB += 1; }
  assert.equal(estateDigest(w2, plan, "PAY"), a);
  if (l2) l2.keyId = "k-new";
  assert.notEqual(estateDigest(w2, plan, "PAY"), a);
});

test("harness: the oracle imports nothing from the gate, the drill, the digest or the rows", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "oracle.ts"), "utf8");
  for (const f of ["gate.ts", "drill.ts", "digest.ts", "rows.ts", "register.ts", "analysis.ts"]) {
    assert.ok(!new RegExp(`from "\\./${f.replace(".", "\\.")}"`).test(src), `oracle must not import ${f}`);
  }
});

test("harness: no wall clock in src/", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
  for (const f of ["analysis.ts", "baselines.ts", "digest.ts", "drill.ts", "estate.ts", "gate.ts", "oracle.ts", "register.ts", "rows.ts", "rng.ts", "scenarios.ts", "types.ts"]) {
    const code = readFileSync(join(dir, f), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    assert.ok(!/Date\.now\(\)|new Date\(/.test(code), f);
  }
});
