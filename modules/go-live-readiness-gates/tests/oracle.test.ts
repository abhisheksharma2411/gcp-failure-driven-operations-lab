// The oracles share no code with the gate. One runs the simulated go-live day on
// the configuration that will be live; the other reads caveats and waiver
// reasons from the raw input and looks for them on page one of the summary.

import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMemo } from "../src/baselines.ts";
import { evaluate } from "../src/gate.ts";
import { goLiveBreaks, goLiveDay, pageOneMisses, waiverReasonsMissing } from "../src/oracle.ts";
import { SCENARIOS, scenarioById } from "../src/scenarios.ts";
import { renderSummary } from "../src/summary.ts";

test("truth labels agree with the simulator: go-live breaks exactly where a latent defect was planted", () => {
  for (const s of SCENARIOS) assert.equal(goLiveBreaks(s.build()), s.truth.latentSessionDefect, s.id);
});

test("outcome oracle: the gate never says plain GO when go-live would break sessions", () => {
  for (const s of SCENARIOS) {
    const input = s.build();
    if (goLiveBreaks(input)) assert.notEqual(evaluate(input).verdict, "GO", s.id);
  }
});

test("outcome oracle: the clean pack goes live with no failed session", () => {
  const input = scenarioById("C0").build();
  assert.equal(evaluate(input).verdict, "GO");
  assert.equal(goLiveDay(input).failedSessions, 0);
});

test("outcome oracle has teeth: with the cross-site check removed, T5 says GO and go-live breaks", () => {
  const input = scenarioById("T5").build();
  assert.equal(evaluate(input, "no-cross-site-check").verdict, "GO");
  assert.ok(goLiveBreaks(input));
});

test("outcome oracle has teeth: with the digest check removed, F1 says GO and go-live breaks", () => {
  const input = scenarioById("F1").build();
  assert.equal(evaluate(input, "no-digest-check").verdict, "GO");
  assert.ok(goLiveBreaks(input));
});

test("a waiver makes a risk visible, not safe: T2 goes ahead and go-live still breaks", () => {
  const input = scenarioById("T2").build();
  assert.equal(evaluate(input).verdict, "GO_WITH_ACCEPTED_RISKS");
  assert.ok(goLiveBreaks(input));
});

test("page one: every caveat in the raw evidence appears word for word before the criteria table", () => {
  for (const s of SCENARIOS) {
    const input = s.build();
    assert.deepEqual(pageOneMisses(input, renderSummary(evaluate(input), s.title)), [], s.id);
  }
});

test("page one: every waiver reason appears word for word before the criteria table", () => {
  for (const s of SCENARIOS) {
    const input = s.build();
    const ids = input.waivers.map((w) => w.id);
    assert.deepEqual(waiverReasonsMissing(input, renderSummary(evaluate(input), s.title), ids), [], s.id);
  }
});

test("page-one oracle has teeth: the status memo misses the K1 caveat and the T2 waiver", () => {
  const k1 = scenarioById("K1").build();
  assert.equal(pageOneMisses(k1, renderMemo(k1)).length, 1);
  const t2 = scenarioById("T2").build();
  assert.deepEqual(waiverReasonsMissing(t2, renderMemo(t2), t2.waivers.map((w) => w.id)), ["W-01", "W-02"]);
});

test("summary: a NO-GO names every blocking finding on page one", () => {
  const input = scenarioById("T1").build();
  const text = renderSummary(evaluate(input), "T1");
  const pageOne = text.slice(0, text.indexOf("## Criteria"));
  assert.ok(pageOne.includes("SITE_NOT_TESTED") && pageOne.includes("NO_CROSS_SITE_SESSIONS"));
  assert.ok(pageOne.includes("site B served 0 of 120000 test requests"));
});
