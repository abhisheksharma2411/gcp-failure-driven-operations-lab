// Guards on the harness itself. If the generator stopped making duplicates, or
// the oracle's sums drifted, every other test could pass for the wrong reason.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { SCENARIOS, built } from "../src/scenarios.ts";
import { truthOf } from "../src/verdict.ts";
import { deliver, QUIET, EventBook } from "../src/world.ts";
import type { CopyCause } from "../src/types.ts";

test("every true event has exactly one original copy, and event ids are unique", () => {
  for (const s of SCENARIOS) {
    const b = built(s.id);
    const ids = new Set(b.events.map((e) => e.eventId));
    assert.equal(ids.size, b.events.length, s.id);
    const originals = b.deliveries.filter((d) => d.cause === "original");
    assert.equal(originals.length, b.events.length, s.id);
    assert.equal(new Set(originals.map((d) => d.eventId)).size, b.events.length, s.id);
  }
});

test("the generator really plants every documented kind of duplicate where a scenario says so", () => {
  for (const id of ["D1", "S3", "R1"] as const) {
    const count = (c: CopyCause): number => built(id).deliveries.filter((d) => d.cause === c).length;
    for (const c of ["subscription-duplicate", "publish-retry", "cq-reprocess", "pull-redelivery"] as const) {
      assert.ok(count(c) > 100, `${id} ${c} ${count(c)}`);
    }
  }
  assert.equal(built("C0").deliveries.filter((d) => d.cause === "cq-reprocess").length, 0);
});

test("a duplicate copy never changes the payment: same account, direction, amount and event time", () => {
  for (const id of ["D1", "S3"] as const) {
    const b = built(id);
    const byId = new Map(b.events.map((e) => [e.eventId, e]));
    for (const d of b.deliveries) {
      const e = byId.get(d.eventId);
      assert.ok(e);
      assert.equal(d.amount, e.amount);
      assert.equal(d.direction, e.direction);
      assert.equal(d.account, e.account);
      assert.equal(d.eventTime, e.eventTime);
      assert.ok(d.commitTime > d.eventTime && d.arrivalTime > d.commitTime);
    }
  }
});

test("redelivered copies keep their message id; publish retries and reprocessed rows get new ones", () => {
  const b = built("S3");
  const originals = new Map(b.deliveries.filter((d) => d.cause === "original").map((d) => [d.eventId, d.messageId]));
  for (const d of b.deliveries) {
    if (d.cause === "pull-redelivery") assert.equal(d.messageId, originals.get(d.eventId));
    if (d.cause === "publish-retry" || d.cause === "cq-reprocess") assert.notEqual(d.messageId, originals.get(d.eventId));
  }
});

test("the oracle's end-of-day totals equal the generator's own running ledger", () => {
  for (const s of SCENARIOS) {
    const b = built(s.id);
    const last = truthOf(s.id).at(-1);
    assert.ok(last);
    assert.equal(last.cumOut, b.ledger.outTotal, s.id);
    assert.equal(last.cumIn, b.ledger.inTotal, s.id);
  }
});

test("removing events keeps the ledger in step with the event list", () => {
  const book = new EventBook();
  book.add("A", "OUT", 10, 100, "wire");
  book.add("A", "IN", 7, 101, "wire");
  book.add("B", "IN", 5, 102, "book");
  book.remove((e) => e.amount !== 7);
  assert.deepEqual(book.ledger, { outCount: 1, inCount: 1, outTotal: 10, inTotal: 5 });
  assert.equal(book.events.length, 2);
});

test("scenarios are deterministic: building twice gives identical deliveries", () => {
  const s = SCENARIOS.find((x) => x.id === "S3");
  assert.ok(s);
  const h = (): string => createHash("sha256").update(JSON.stringify(s.build().deliveries)).digest("hex");
  assert.equal(h(), h());
  const ev = built("C0").events;
  assert.equal(JSON.stringify(deliver(ev, QUIET)), JSON.stringify(deliver(ev, QUIET)));
});

test("the scenarios are not trivially calm: surges really move the truth past each level", () => {
  const peak = (id: "C0" | "S1" | "S2"): number => Math.max(...truthOf(id).map((m) => m.out60));
  const a = built("C0").config.available;
  assert.ok(peak("C0") < 0.04 * a);
  assert.ok(peak("S1") > 0.15 * a);
  assert.ok(peak("S2") > 0.05 * a && peak("S2") < 0.08 * a);
});
