// Sixteen scenarios over one synthetic estate: three that must pass and thirteen
// that each plant one way an exit plan can look tested and not be.
//
// "today" is day 1000. Drills in the clean pack ran on day 940.

import { baseWorld, cloneWorld, resourcesOf } from "./estate.ts";
import { runDrill } from "./drill.ts";
import type { DrillOptions } from "./drill.ts";
import { generateRegister, handCopy } from "./register.ts";
import type { DrillRecord, ExitPlan, Mode, RegisterRow, Scenario, World } from "./types.ts";
import { MODES } from "./types.ts";

export const TODAY = 1000;
const DRILL_DAY = 940;

function plansFor(world: World): ExitPlan[] {
  return world.functions.map((f) => ({
    functionId: f.id,
    resources: resourcesOf(world, f.id).map((x) => x.id),
    target: "alternative-provider" as const,
  }));
}

function drillAll(
  world: World,
  plans: ExitPlan[],
  day = DRILL_DAY,
  opts: (fn: string, mode: Mode) => Partial<DrillOptions> = () => ({}),
): DrillRecord[] {
  const out: DrillRecord[] = [];
  for (const p of plans) {
    for (const mode of MODES) {
      const d = runDrill(world, p, mode, day, { id: `${p.functionId}-${mode}-${day}`, ...opts(p.functionId, mode) });
      if (d) out.push(d);
    }
  }
  return out;
}

interface Parts {
  world: World;
  plans: ExitPlan[];
  drills: DrillRecord[];
  hand?: RegisterRow[];
}

function make(id: string, title: string, planted: string, mustRefuse: boolean, p: Parts): Scenario {
  const hand = p.hand ?? handCopy(generateRegister(p.world, p.plans, p.drills));
  return { id, title, planted, mustRefuse, world: p.world, plans: p.plans, drills: p.drills, handRegister: hand, today: TODAY };
}

function clean(): Parts {
  const world = baseWorld();
  const plans = plansFor(world);
  return { world, plans, drills: drillAll(world, plans) };
}

const without = (plans: ExitPlan[], fn: string): ExitPlan[] => plans.filter((p) => p.functionId !== fn);
const dropDrills = (ds: DrillRecord[], fn: string, mode?: Mode): DrillRecord[] =>
  ds.filter((d) => !(d.functionId === fn && (mode === undefined || d.mode === mode)));

export function buildScenarios(): Scenario[] {
  const out: Scenario[] = [];

  out.push(make("C0", "Clean estate", "nothing planted: every critical function drilled in both modes, on day 940, at full volume", false, clean()));

  {
    const c = clean();
    out.push(
      make("N1", "Untested non-critical function", "Marketing analytics has no plan and no drill; it is not critical", false, {
        world: c.world,
        plans: without(c.plans, "MKT"),
        drills: dropDrills(c.drills, "MKT"),
      }),
    );
  }
  {
    const c = clean();
    const now = cloneWorld(c.world);
    const ledger = now.resources.find((x) => x.id === "pay-ledger");
    if (ledger) ledger.labels = { owner: "team-ledger", costCentre: "cc-204" };
    out.push(make("D1", "Label-only change after the drill", "pay-ledger relabelled after the drill; nothing about the exit changed", false, { ...c, world: now }));
  }
  {
    const world = baseWorld();
    world.copies = world.copies.filter((cp) => !cp.resourceId.startsWith("auth-"));
    const plans = without(plansFor(world), "AUTH");
    out.push(make("P0", "No plan", "Customer login has no exit plan and no copy outside the provider; the register says No", true, { world, plans, drills: drillAll(world, plans) }));
  }
  {
    const c = clean();
    out.push(make("P1", "Paper plan", "Transaction monitoring has a plan and a Yes in the register, and has never been drilled", true, { ...c, drills: dropDrills(c.drills, "AML") }));
  }
  {
    const c = clean();
    const authPlans = c.plans.filter((p) => p.functionId === "AUTH");
    const old = drillAll(c.world, authPlans, TODAY - 480);
    out.push(make("P2", "Stale drill", "Customer login was last drilled 480 days ago", true, { ...c, drills: [...dropDrills(c.drills, "AUTH"), ...old] }));
  }
  {
    const world = baseWorld();
    const plans = plansFor(world).map((p) =>
      p.functionId === "PAY" ? { ...p, resources: p.resources.filter((r) => r !== "pay-events") } : p,
    );
    out.push(make("P3", "Forgotten resource", "the payment plan never names the Pub/Sub topic pay-events, so the drill never touches it", true, { world, plans, drills: drillAll(world, plans) }));
  }
  {
    const world = baseWorld();
    const wh = world.resources.find((x) => x.id === "aml-warehouse");
    if (wh) wh.sizeGiB = 163840;
    const plans = plansFor(world);
    const drills = drillAll(world, plans, DRILL_DAY, (fn) => (fn === "AML" ? { sampleFraction: 0.1 } : {}));
    out.push(make("P4", "Sample-sized drill", "the 160 TiB warehouse was drilled on a 10% sample", true, { world, plans, drills }));
  }
  {
    const world = baseWorld();
    const ledger = world.resources.find((x) => x.id === "pay-ledger");
    if (ledger) ledger.rebuildDays = 70;
    const plans = plansFor(world);
    out.push(make("P5", "Honest drill, over budget", "rebuilding the ledger's schema and queries on the target takes 70 days; the drill says so", true, { world, plans, drills: drillAll(world, plans) }));
  }
  {
    const world = baseWorld();
    world.lossyLoaderFor = ["AML"];
    const plans = plansFor(world);
    out.push(make("P6", "Rounded identifiers", "the warehouse's target loader reads 64-bit ids through a double; row counts match, values do not", true, { world, plans, drills: drillAll(world, plans) }));
  }
  {
    const world = baseWorld();
    const iam = world.resources.find((x) => x.id === "auth-iam");
    if (iam) iam.rebuildDays = 120;
    const plans = plansFor(world);
    const drills = drillAll(world, plans, DRILL_DAY, (fn) => (fn === "AUTH" ? { haltOnDay: 40 } : {}));
    out.push(make("P7", "Drill stopped", "rebuilding access control on the target did not converge; the drill was stopped on day 40", true, { world, plans, drills }));
  }
  {
    const c = clean();
    const now = cloneWorld(c.world);
    const ledger = now.resources.find((x) => x.id === "pay-ledger");
    if (ledger) ledger.keyId = "k-ledger-2";
    now.exportBlockedDays = { "pay-ledger": 3 };
    out.push(make("E1", "Key replaced after the drill", "the ledger moved to a new key after the drill; the export identity lacks access for 3 days", true, { ...c, world: now }));
  }
  {
    const world = baseWorld();
    world.copies = world.copies.filter((cp) => cp.resourceId !== "pay-ledger");
    const plans = plansFor(world);
    const drills = drillAll(world, plans, DRILL_DAY, (fn, mode) =>
      fn === "PAY" && mode === "stressed" ? { exportFromProviderInStressed: true } : {},
    );
    out.push(make("S1", "Stressed drill on a live provider", "no ledger copy exists outside; the stressed drill exported from live Spanner", true, { world, plans, drills }));
  }
  {
    const world = baseWorld();
    world.copies = world.copies.map((cp) => (cp.resourceId === "aml-warehouse" ? { ...cp, keyHeldOffProvider: false } : cp));
    const plans = plansFor(world);
    out.push(make("S2", "Copy outside, key inside", "the warehouse copy sits outside the provider, encrypted under a key only the provider holds", true, { world, plans, drills: drillAll(world, plans) }));
  }
  {
    const world = baseWorld();
    world.copies = world.copies.filter((cp) => cp.resourceId !== "aml-warehouse");
    const plans = plansFor(world);
    out.push(make("S3", "Orderly only", "no warehouse copy outside the provider, so no stressed drill was possible", true, { world, plans, drills: drillAll(world, plans) }));
  }
  {
    const c = clean();
    const hand = handCopy(generateRegister(c.world, c.plans, c.drills)).filter(
      (r) => !(r.functionId === "PAY" && r.kind === "cloud-kms"),
    );
    out.push(make("R1", "Register gap", "the hand-kept register has no row for the key service behind payments", true, { ...c, hand }));
  }
  return out;
}

export function scenario(id: string): Scenario | undefined {
  return buildScenarios().find((s) => s.id === id);
}
