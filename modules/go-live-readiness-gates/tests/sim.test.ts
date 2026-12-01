// The simulator is the harness: if it does not really produce the planted
// effects, every gate test downstream is measuring a label. These tests check
// the harness before anything checks the gate.

import { test } from "node:test";
import assert from "node:assert/strict";
import { digest } from "../src/digest.ts";
import { LIVE_TRAFFIC, runTraffic } from "../src/sim.ts";
import { CHANGED, GOOD, LATENT } from "../src/scenarios.ts";

const ONE_SITE = { ...LIVE_TRAFFIC, weights: { A: 1, B: 0 } };

test("harness: same seed, same traffic, byte for byte", () => {
  assert.deepEqual(runTraffic(GOOD, LIVE_TRAFFIC, 7), runTraffic(GOOD, LIVE_TRAFFIC, 7));
});

test("harness: the seed is actually used", () => {
  assert.notDeepEqual(runTraffic(GOOD, LIVE_TRAFFIC, 7), runTraffic(GOOD, LIVE_TRAFFIC, 8));
});

test("harness: a correct config loses no sessions with both sites live", () => {
  const m = runTraffic(GOOD, LIVE_TRAFFIC, 1);
  assert.equal(m.failedSessions, 0);
  assert.ok(m.crossSiteSessions > 4000, `cross-site ${m.crossSiteSessions}`);
  assert.ok(m.requestsBySite.A > 50_000 && m.requestsBySite.B > 50_000);
});

test("harness: the latent defect breaks about a fifth of sessions with both sites live", () => {
  const m = runTraffic(LATENT, LIVE_TRAFFIC, 1);
  const rate = m.failedSessions / m.sessions;
  assert.ok(rate > 0.2 && rate < 0.25, `rate ${rate}`);
  assert.equal(m.failedSessions, m.crossSiteSessions, "every session that crosses fails");
});

test("harness: on one site the same defect is invisible", () => {
  const m = runTraffic(LATENT, ONE_SITE, 1);
  assert.equal(m.failedSessions, 0);
  assert.equal(m.requestsBySite.B, 0);
  assert.equal(m.crossSiteSessions, 0);
});

test("harness: pinned users on both sites never cross, so the defect stays invisible", () => {
  const m = runTraffic(LATENT, { ...LIVE_TRAFFIC, pinned: true }, 1);
  assert.equal(m.failedSessions, 0);
  assert.equal(m.crossSiteSessions, 0);
  assert.ok(m.requestsBySite.B > 50_000);
});

test("harness: no site in service is refused, not silently zero", () => {
  assert.throws(() => runTraffic(GOOD, { ...LIVE_TRAFFIC, weights: { A: 0, B: 0 } }, 1));
});

test("digest: differs for every pair of scenario configs (has teeth)", () => {
  const ds = [GOOD, LATENT, CHANGED].map(digest);
  assert.equal(new Set(ds).size, 3);
});

test("digest: independent of key order, so a re-serialised config is not a change", () => {
  const reordered = { globalRoutingRules: GOOD.globalRoutingRules, sessionReplication: GOOD.sessionReplication, version: GOOD.version };
  assert.equal(digest(reordered), digest(GOOD));
});
