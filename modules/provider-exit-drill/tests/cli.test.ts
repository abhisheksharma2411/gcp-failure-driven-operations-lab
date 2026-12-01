// The gate as a pipeline step: FAIL must be a non-zero exit.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "exit-gate.ts");
const run = (id: string) => spawnSync(process.execPath, [script, id], { encoding: "utf8" });

test("cli: PASS exits 0", () => {
  const r = run("C0");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Verdict: PASS/);
});

test("cli: FAIL exits 1 and names the finding", () => {
  const r = run("S2");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /KEY_HELD_BY_PROVIDER AML\/stressed/);
});

test("cli: an unknown scenario is a usage error, not a PASS", () => {
  assert.equal(run("ZZ").status, 2);
});
