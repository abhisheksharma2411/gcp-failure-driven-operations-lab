// The timed exit drill, simulated. A drill exercises the PLAN: it moves the
// resources the plan names, at the volume the drill team chose, and its logs
// record what ran where and when. That is all the gate later gets to see.
//
// Scheduling here is a forward pass, step by step. The oracle (oracle.ts)
// computes the same quantity with a different algorithm and never imports this
// file, so a scheduling bug here shows up as a disagreement there.

import { CUTOVER_DAYS, RATES, TABLE_KINDS } from "./estate.ts";
import { estateDigest } from "./digest.ts";
import { checksum, load, sampleIds } from "./rows.ts";
import type { DrillRecord, DrillStep, ExitPlan, Integrity, Mode, World } from "./types.ts";

export interface DrillOptions {
  id: string;
  /** Share of each resource's data the drill actually moves (1 = full volume). */
  sampleFraction?: number;
  /** Stressed drill that, lacking a copy, exported from the live provider instead. */
  exportFromProviderInStressed?: boolean;
  /** The drill was stopped on this day (relative), before it finished. */
  haltOnDay?: number;
}

function days(gib: number, rate: number): number {
  if (gib <= 0 || rate <= 0) return 0;
  return Math.max(1, Math.ceil(gib / rate));
}

/** Run one drill. Returns null when the drill cannot even start (stressed, no copy). */
export function runDrill(
  world: World,
  plan: ExitPlan,
  mode: Mode,
  day: number,
  opts: DrillOptions,
): DrillRecord | null {
  const sample = opts.sampleFraction ?? 1;
  const steps: DrillStep[] = [];
  const movedGiB: Record<string, number> = {};
  const integrity: Record<string, Integrity> = {};
  const copyKeyOffProvider: Record<string, boolean> = {};

  for (const id of plan.resources) {
    const res = world.resources.find((x) => x.id === id);
    if (!res) continue;
    const rate = RATES[res.kind];
    const gib = res.sizeGiB * sample;
    movedGiB[id] = gib;

    const rebuildEnd = res.rebuildDays;
    if (res.rebuildDays > 0) {
      steps.push({ resourceId: id, action: "rebuild", ranOn: "off-provider", startDay: 0, endDay: rebuildEnd });
    }
    if (gib <= 0) continue;

    let dataReady: number;
    const copy = world.copies.find((c) => c.resourceId === id);
    const fromProvider = mode === "orderly" || opts.exportFromProviderInStressed === true;
    if (fromProvider) {
      const start = mode === "orderly" ? (world.exportBlockedDays[id] ?? 0) : 0;
      const exEnd = start + days(gib, rate.export);
      steps.push({ resourceId: id, action: "export", ranOn: "source-provider", startDay: start, endDay: exEnd });
      const trEnd = exEnd + days(gib, rate.transfer);
      steps.push({ resourceId: id, action: "transfer", ranOn: "source-provider", startDay: exEnd, endDay: trEnd });
      dataReady = trEnd;
    } else {
      if (!copy) return null; // nothing outside the provider to start from
      copyKeyOffProvider[id] = copy.keyHeldOffProvider;
      const trEnd = days(gib, rate.transfer);
      steps.push({ resourceId: id, action: "transfer", ranOn: "off-provider", startDay: 0, endDay: trEnd });
      dataReady = trEnd;
    }
    const imStart = Math.max(dataReady, rebuildEnd);
    const imEnd = imStart + days(gib, rate.import);
    steps.push({ resourceId: id, action: "import", ranOn: "off-provider", startDay: imStart, endDay: imEnd });
    const vaEnd = imEnd + days(gib, rate.validate);
    steps.push({ resourceId: id, action: "validate", ranOn: "off-provider", startDay: imEnd, endDay: vaEnd });

    if (!TABLE_KINDS.includes(res.kind)) continue;
    const src = sampleIds(id);
    const dst = load(src, world.lossyLoaderFor.includes(plan.functionId));
    integrity[id] = {
      sourceRows: src.length,
      targetRows: dst.length,
      sourceChecksum: checksum(src),
      targetChecksum: checksum(dst),
    };
  }

  const last = steps.reduce((m, s) => Math.max(m, s.endDay), 0);
  steps.push({ resourceId: "*", action: "cutover", ranOn: "off-provider", startDay: last, endDay: last + CUTOVER_DAYS });

  let completed = true;
  let kept = steps;
  if (opts.haltOnDay !== undefined) {
    const halt = opts.haltOnDay;
    if (steps.some((s) => s.endDay > halt)) {
      completed = false;
      kept = steps
        .filter((s) => s.startDay < halt)
        .map((s) => ({ ...s, endDay: Math.min(s.endDay, halt) }));
    }
  }
  const elapsed = kept.reduce((m, s) => Math.max(m, s.endDay), 0);
  // The drill team's own report checks that it finished and that row counts match.
  const countsMatch = Object.values(integrity).every((i) => i.sourceRows === i.targetRows);

  return {
    id: opts.id,
    functionId: plan.functionId,
    mode,
    day,
    estateDigest: estateDigest(world, plan, plan.functionId),
    movedGiB,
    steps: kept,
    completed,
    integrity,
    copyKeyOffProvider,
    reportedElapsedDays: elapsed,
    reportSays: completed && countsMatch ? "PASS" : "FAIL",
  };
}
