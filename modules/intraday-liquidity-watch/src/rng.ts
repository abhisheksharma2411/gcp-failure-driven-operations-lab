// Seeded pseudo-random numbers (mulberry32). Every run with the same seed makes
// the same payments and the same duplicates, so every figure in results/ is
// reproducible byte for byte.

export type Rng = () => number;

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [lo, hi], inclusive. */
export function intIn(r: Rng, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}

/** Exponential inter-arrival gap with the given mean, in whole seconds, at least 1. */
export function expGap(r: Rng, mean: number): number {
  return Math.max(1, Math.round(-Math.log(1 - r()) * mean));
}

/** Log-normal amount in whole dollars, capped. */
export function logNormal(r: Rng, median: number, sigma: number, cap: number): number {
  const u1 = Math.max(r(), 1e-12);
  const u2 = r();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.min(cap, Math.max(1, Math.round(median * Math.exp(sigma * z))));
}
