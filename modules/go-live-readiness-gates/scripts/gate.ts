// Run the gate on one built-in scenario and print the board summary.
//
//   node scripts/gate.ts T1      exit 0 = GO or GO WITH ACCEPTED RISKS, 1 = NO-GO, 2 = usage error
//
// In a pipeline this is the step that stops the cutover job. A step marked as
// allowed to fail would turn it back into a report nobody has to read.

import { evaluate } from "../src/gate.ts";
import { SCENARIOS, type ScenarioId } from "../src/scenarios.ts";
import { renderSummary } from "../src/summary.ts";

const id = process.argv[2] as ScenarioId | undefined;
const scenario = SCENARIOS.find((s) => s.id === id);
if (!scenario) {
  process.stderr.write(`usage: node scripts/gate.ts <${SCENARIOS.map((s) => s.id).join("|")}>\n`);
  process.exit(2);
}
const decision = evaluate(scenario.build());
process.stdout.write(renderSummary(decision, `${scenario.id} ${scenario.title}`));
process.exit(decision.verdict === "NO_GO" ? 1 : 0);
