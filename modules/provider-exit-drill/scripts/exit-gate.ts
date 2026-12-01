// The exit gate as a pipeline step. Exit codes: 0 PASS, 1 FAIL, 2 usage error.
//
//   node scripts/exit-gate.ts C0
//
// A gate that a pipeline can mark "allowed to fail" decides nothing, so a FAIL
// must be a non-zero exit (tests/cli.test.ts checks it).

import { evaluate } from "../src/gate.ts";
import { scenario } from "../src/scenarios.ts";

const id = process.argv[2];
const sc = id ? scenario(id) : undefined;
if (!sc) {
  console.error(`usage: node scripts/exit-gate.ts <scenario id>  (unknown: ${id ?? "none"})`);
  process.exit(2);
}
const r = evaluate(sc);
console.log(`Scenario ${sc.id}: ${sc.title}`);
console.log(`Verdict: ${r.verdict}`);
for (const p of r.paths) {
  console.log(`  ${p.functionId.padEnd(5)} ${p.mode.padEnd(9)} ${p.status.padEnd(11)} ${p.measuredElapsedDays === null ? "-" : p.measuredElapsedDays + " days"}`);
}
for (const f of r.findings) console.log(`  ${f.check} ${f.functionId}${f.mode ? "/" + f.mode : ""}: ${f.detail}`);
process.exit(r.verdict === "PASS" ? 0 : 1);
