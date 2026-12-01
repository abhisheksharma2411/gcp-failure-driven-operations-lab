// The gate as a pipeline step: it must exit non-zero on NO-GO, or a build step
// that runs it decides nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "gate.ts");
const run = (id: string) => spawnSync(process.execPath, [script, id], { encoding: "utf8" });

test("cli: NO-GO exits 1 and prints the summary", () => {
  const r = run("T1");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Verdict: \*\*NO-GO\*\*/);
});

test("cli: GO exits 0", () => {
  assert.equal(run("C0").status, 0);
});

test("cli: GO WITH ACCEPTED RISKS exits 0 and lists the risk", () => {
  const r = run("T2");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /ACCEPTED RISK/);
});

test("cli: an unknown scenario is an error, not a GO", () => {
  assert.equal(run("ZZ").status, 2);
});
