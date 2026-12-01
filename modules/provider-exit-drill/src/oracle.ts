// The provider-loss day: an oracle that shares no code with the gate or the drill.
//
// It reads the WHOLE world - every resource that really exists, the real data
// sizes, the real copies and keys, the real target loader - and asks, for each
// critical function and each mode: could this function be running elsewhere,
// with correct data, inside its transition period?
//
// Modelling choices (docs/MODEL.md has the full list):
//   - A resource the plan does not name is discovered when the planned work is
//     done, and only then does its rebuild and data movement start.
//   - Stressed: a data resource is restorable only from an off-provider copy
//     whose key is held outside the provider. Nothing on the provider runs.
//   - A lossy target loader makes every function with data incorrect.
//
// The schedule is computed as a longest path over a dependency graph by memoised
// recursion - deliberately a different algorithm from drill.ts's forward pass.
// It must not import drill.ts, gate.ts, digest.ts or rows.ts (a test checks).

import { CUTOVER_DAYS, RATES, TABLE_KINDS } from "./estate.ts";
import type { ExitPlan, Mode, World } from "./types.ts";
import { MODES } from "./types.ts";

export interface OracleVerdict {
  functionId: string;
  mode: Mode;
  restorable: boolean;
  correct: boolean;
  elapsedDays: number | null;
  budgetDays: number;
  ok: boolean;
  reason: string;
}

interface Node {
  dur: number;
  deps: string[];
}

function spanDays(gib: number, perDay: number): number {
  if (gib <= 0 || perDay <= 0) return 0;
  const whole = Math.floor((gib + perDay - 1) / perDay);
  return whole < 1 ? 1 : whole;
}

export function providerLossDay(world: World, plans: ExitPlan[]): OracleVerdict[] {
  const out: OracleVerdict[] = [];
  for (const fn of world.functions) {
    if (!fn.critical) continue;
    const plan = plans.find((p) => p.functionId === fn.id);
    const named = new Set(plan ? plan.resources : []);
    const mine = world.resources.filter((x) => x.functionId === fn.id);

    for (const mode of MODES) {
      const g = new Map<string, Node>();
      const knownEnds: string[] = [];
      const allEnds: string[] = [];
      let restorable = true;
      let reason = "";

      for (const res of mine) {
        const known = named.has(res.id);
        const gate = known ? [] : ["KNOWN_DONE"];
        const rates = RATES[res.kind];
        g.set(`R:${res.id}`, { dur: res.rebuildDays, deps: gate });
        let end = `R:${res.id}`;
        if (res.sizeGiB > 0) {
          if (mode === "orderly") {
            const blocked = world.exportBlockedDays[res.id] ?? 0;
            g.set(`E:${res.id}`, { dur: blocked + spanDays(res.sizeGiB, rates.export), deps: gate });
            g.set(`T:${res.id}`, { dur: spanDays(res.sizeGiB, rates.transfer), deps: [`E:${res.id}`] });
          } else {
            const copy = world.copies.find((c) => c.resourceId === res.id);
            if (!copy) {
              restorable = false;
              reason = `${res.id}: no copy outside the provider`;
            } else if (!copy.keyHeldOffProvider) {
              restorable = false;
              reason = `${res.id}: copy outside the provider, key inside it`;
            }
            g.set(`T:${res.id}`, { dur: spanDays(res.sizeGiB, rates.transfer), deps: gate });
          }
          g.set(`I:${res.id}`, { dur: spanDays(res.sizeGiB, rates.import), deps: [`T:${res.id}`, `R:${res.id}`] });
          g.set(`V:${res.id}`, { dur: spanDays(res.sizeGiB, rates.validate), deps: [`I:${res.id}`] });
          end = `V:${res.id}`;
        }
        if (known) knownEnds.push(end);
        allEnds.push(end);
      }
      g.set("KNOWN_DONE", { dur: 0, deps: knownEnds });
      g.set("CUTOVER", { dur: CUTOVER_DAYS, deps: allEnds });

      const memo = new Map<string, number>();
      const finish = (name: string): number => {
        const hit = memo.get(name);
        if (hit !== undefined) return hit;
        const node = g.get(name);
        if (!node) throw new Error(`oracle: unknown node ${name}`);
        let ready = 0;
        for (const d of node.deps) ready = Math.max(ready, finish(d));
        const f = ready + node.dur;
        memo.set(name, f);
        return f;
      };

      const hasRows = mine.some((x) => x.sizeGiB > 0 && TABLE_KINDS.includes(x.kind));
      const correct = !(world.lossyLoaderFor.includes(fn.id) && hasRows);
      const elapsed = restorable ? finish("CUTOVER") : null;
      const within = elapsed !== null && elapsed <= fn.budgetDays;
      if (restorable && !correct) reason = "restored data differs from the source (64-bit identifiers rounded)";
      else if (restorable && !within) reason = `takes ${elapsed} days against ${fn.budgetDays}`;
      const unnamed = mine.filter((x) => !named.has(x.id)).map((x) => x.id);
      if (restorable && correct && within && unnamed.length > 0) reason = `ok, after discovering ${unnamed.join(", ")}`;
      out.push({
        functionId: fn.id,
        mode,
        restorable,
        correct,
        elapsedDays: elapsed,
        budgetDays: fn.budgetDays,
        ok: restorable && correct && within,
        reason: reason || "ok",
      });
    }
  }
  return out;
}

/** Critical functions that cannot be restored in time, as "FN/mode". */
export function failures(v: OracleVerdict[]): string[] {
  return v.filter((x) => !x.ok).map((x) => `${x.functionId}/${x.mode}`);
}
