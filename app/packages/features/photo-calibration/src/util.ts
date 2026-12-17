/** Indexed read that is safe under `noUncheckedIndexedAccess` (out of range reads give 0). */
export function at(a: ArrayLike<number>, i: number): number {
  return a[i] ?? 0;
}

/** Small deterministic PRNG (mulberry32): same seed, same sequence on every platform. */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Number of set bits in a 32-bit integer. */
export function popcount(v: number): number {
  let x = v >>> 0;
  let n = 0;
  while (x !== 0) {
    x &= x - 1;
    n += 1;
  }
  return n;
}
