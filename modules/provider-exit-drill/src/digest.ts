// A content digest: FNV-1a (32-bit) over canonical JSON with sorted keys. In
// production this would be SHA-256; FNV keeps the module dependency-free. It is a
// change detector, not a security control.

import type { ExitPlan, World } from "./types.ts";

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
    .join(",")}}`;
}

export function digest(value: unknown): string {
  const text = canonical(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `fnv1a:${h.toString(16).padStart(8, "0")}`;
}

/**
 * What a drill was a drill OF: the plan plus the function's inventory slice.
 * Identity, kind, region and key are in; size and labels are out. Size grows
 * every day and is checked separately (volume ratio); a label change does not
 * change how the exit works (scenario D1).
 */
export function estateDigest(world: World, plan: ExitPlan | undefined, functionId: string): string {
  const slice = world.resources
    .filter((x) => x.functionId === functionId)
    .map((x) => ({ id: x.id, kind: x.kind, region: x.region, keyId: x.keyId }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const p = plan ? { resources: [...plan.resources].sort(), target: plan.target } : null;
  return digest({ plan: p, slice });
}
