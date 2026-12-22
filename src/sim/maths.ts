export const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Wraps an angle to -PI..PI. */
export const wrap = (a: number) =>
  a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/** Heading that points along (dx, dz). Heading 0 faces -Z. */
export const headingTo = (dx: number, dz: number) => Math.atan2(dx, -dz);
/** Cosine between a heading and the direction (dx, dz). 1 = straight ahead. */
export const facing = (a: number, dx: number, dz: number) =>
  (dx * Math.sin(a) - dz * Math.cos(a)) / Math.max(0.001, Math.hypot(dx, dz));

/** Small seeded generator (mulberry32). The same seed gives the same round. */
export function createRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
