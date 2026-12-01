// Synthetic rows for the integrity check. Each resource has a sample of 64-bit
// identifiers, held as decimal strings. A correct loader keeps them as strings;
// a lossy loader parses them through a JavaScript number (an IEEE double) and
// silently rounds every identifier above 2^53. Row counts still match.

import { rng } from "./rng.ts";

export function sampleIds(resourceId: string, n = 2000): string[] {
  let seed = 7;
  for (let i = 0; i < resourceId.length; i++) seed = (seed * 31 + resourceId.charCodeAt(i)) >>> 0;
  const next = rng(seed);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const hi = BigInt(Math.floor(next() * 0x7fffffff));
    const lo = BigInt(Math.floor(next() * 0xffffffff));
    out.push(((hi << 32n) | lo).toString());
  }
  return out;
}

export function load(ids: string[], lossyInt64: boolean): string[] {
  if (!lossyInt64) return ids.slice();
  return ids.map((s) => BigInt(Number(s)).toString());
}

/** Order-independent checksum: sum of per-row FNV-1a hashes, mod 2^32. */
export function checksum(ids: string[]): string {
  let total = 0;
  for (const s of ids) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    total = (total + h) >>> 0;
  }
  return total.toString(16).padStart(8, "0");
}
