// The register of information as generated data.
//
// One row per (function, ICT service kind), built from the inventory, the plans
// and the drill log - the same sources the gate reads - instead of a hand-kept
// spreadsheet. The official template's exit-plan field is a plain Yes/No on
// whether a plan EXISTS; this register keeps that field as it is and adds the
// evidence beside it (last tested day per mode). Those two extra columns are
// this lab's addition, not part of any official template.
//
// The column set is a reduced illustration. It is not the template laid down in
// Commission Implementing Regulation (EU) 2024/2956 and must not be filed as one.

import { PROVIDER } from "./estate.ts";
import type { DrillRecord, ExitPlan, Kind, RegisterRow, World } from "./types.ts";

const COUNTRY: Record<string, string> = { "europe-west1": "BE" };

export function generateRegister(world: World, plans: ExitPlan[], drills: DrillRecord[]): RegisterRow[] {
  const rows = new Map<string, RegisterRow>();
  for (const res of world.resources) {
    const fn = world.functions.find((f) => f.id === res.functionId);
    if (!fn) continue;
    const key = `${fn.id}|${res.kind}`;
    if (rows.has(key)) continue;
    const plan = plans.find((p) => p.functionId === fn.id);
    const last = (mode: "orderly" | "stressed"): number | null => {
      const ds = drills.filter((d) => d.functionId === fn.id && d.mode === mode && d.completed);
      return ds.length ? Math.max(...ds.map((d) => d.day)) : null;
    };
    rows.set(key, {
      functionId: fn.id,
      kind: res.kind,
      provider: PROVIDER,
      critical: fn.critical,
      location: COUNTRY[res.region] ?? res.region,
      exitPlan: plan ? "Yes" : "No",
      lastTestedOrderly: last("orderly"),
      lastTestedStressed: last("stressed"),
    });
  }
  return [...rows.values()].sort((a, b) =>
    a.functionId === b.functionId ? (a.kind < b.kind ? -1 : 1) : a.functionId < b.functionId ? -1 : 1,
  );
}

/** Rows the generated register has and the hand-kept one does not. */
export function registerGaps(hand: RegisterRow[], generated: RegisterRow[]): { functionId: string; kind: Kind }[] {
  const have = new Set(hand.map((r) => `${r.functionId}|${r.kind}`));
  return generated
    .filter((g) => !have.has(`${g.functionId}|${g.kind}`))
    .map((g) => ({ functionId: g.functionId, kind: g.kind }));
}

/** A hand-kept register: the same rows, maintained by people, with no evidence columns. */
export function handCopy(rows: RegisterRow[]): RegisterRow[] {
  return rows.map((r) => ({ ...r, lastTestedOrderly: null, lastTestedStressed: null }));
}

export function toCsv(rows: RegisterRow[]): string {
  const head = "function,ict_service,provider,critical_or_important,data_location,exit_plan_exists,last_tested_orderly_day,last_tested_stressed_day";
  const body = rows.map((r) =>
    [r.functionId, r.kind, `"${r.provider}"`, r.critical ? "Yes" : "No", r.location, r.exitPlan, r.lastTestedOrderly ?? "", r.lastTestedStressed ?? ""].join(","),
  );
  return [head, ...body].join("\n") + "\n";
}
