import * as T from "three";
import { random } from "../paint";
import { FIX, Kit, TAU } from "./kit";
import type { Look } from "./looks";

/** How the floor of one arena is divided. Rings count from the outside in, like the collapse. */
export type Plan = {
  /** Outer radius at the start of a round. */
  outer: number;
  inner: number;
  /** Width of one ring of plates, and how many rings can fall. */
  step: number;
  rings: number;
};
/** Plates in the ring whose middle is at radius r. The floor shader uses the same formula. */
export const plateCount = (r: number, size: number) =>
  Math.floor((TAU * r) / size + 0.5);

/**
 * The top surface. The part that never falls is one annulus. Each ring that can fall is cut into
 * plates, and each plate into irregular shards, so a collapse only moves vertices.
 * aEdge is the distance in metres to the shard's own border, for the crack lines.
 */
export function createPlatform(plan: Plan, look: Look, kit: Kit) {
  const position: number[] = [],
    edge: number[] = [],
    fix: number[] = [];
  const solid = plan.outer - plan.rings * plan.step;
  const segments = 144;
  const push = (
    x: number,
    z: number,
    e: number,
    f: [number, number, number, number],
  ) => {
    position.push(x, 0, z);
    edge.push(e);
    fix.push(...f);
  };
  const still: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * TAU,
      b = ((i + 1) / segments) * TAU;
    const p = (r: number, t: number) =>
      push(Math.sin(t) * r, Math.cos(t) * r, 9, still);
    p(solid, a);
    p(solid, b);
    p(plan.inner, a);
    if (plan.inner > 0) {
      p(solid, b);
      p(plan.inner, b);
      p(plan.inner, a);
    }
  }

  const rand = random(4117);
  for (let ring = 0; ring < plan.rings; ring++) {
    const r1 = plan.outer - ring * plan.step,
      r0 = r1 - plan.step,
      n = plateCount((r0 + r1) / 2, look.plate);
    const shift = ring % 2 ? 0.5 : 0;
    for (let i = 0; i < n; i++) {
      // Polar corners of the plate, then cuts from a point inside it to its four sides.
      const a0 = ((i + shift) / n) * TAU,
        a1 = ((i + 1 + shift) / n) * TAU,
        da = a1 - a0;
      const mid = [0.32 + rand() * 0.36, 0.32 + rand() * 0.36];
      const cut = [0, 1, 2, 3].map(() => 0.25 + rand() * 0.5);
      const at = (u: number, v: number): [number, number] => {
        const r = r0 + (r1 - r0) * v,
          a = a0 + da * u;
        return [Math.sin(a) * r, Math.cos(a) * r];
      };
      const skip = Math.floor(rand() * 5);
      // Corner shards. Dropping one cut joins two shards, so sizes vary.
      type P = [number, number];
      const c: P[] = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ];
      const m: P[] = [
        [cut[0], 0],
        [1, cut[1]],
        [cut[2], 1],
        [0, cut[3]],
      ];
      const shards: P[][] = [];
      for (let k = 0; k < 4; k++) {
        if (k === skip) continue;
        const own: P[] = [m[(k + 3) % 4], c[k], m[k]];
        if ((k + 1) % 4 === skip) own.push(c[skip], m[skip]);
        shards.push([...own, mid as P]);
      }
      for (const shard of shards) {
        // Follow the arc along both curved sides.
        const outline: P[] = [];
        shard.forEach((p, k) => {
          outline.push(p);
          const q = shard[(k + 1) % shard.length];
          if (p[1] === q[1] && (p[1] === 0 || p[1] === 1))
            for (let s = 1; s < 3; s++)
              outline.push([p[0] + ((q[0] - p[0]) * s) / 3, p[1]]);
        });
        const xy = outline.map(([u, v]) => at(u, v));
        const cx = xy.reduce((s, p) => s + p[0], 0) / xy.length,
          cz = xy.reduce((s, p) => s + p[1], 0) / xy.length;
        const own: [number, number, number, number] = [
          cx,
          cz,
          ring + 1,
          rand(),
        ];
        const depth = look.slab * (0.75 + rand() * 0.6);
        kit.place(new T.Matrix4()).move(...own);
        for (let k = 0; k < xy.length; k++) {
          const p = xy[k],
            q = xy[(k + 1) % xy.length];
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const d =
            Math.abs(
              (q[0] - p[0]) * (p[1] - cz) - (p[0] - cx) * (q[1] - p[1]),
            ) / l;
          // The outline runs clockwise seen from above.
          push(q[0], q[1], 0, own);
          push(p[0], p[1], 0, own);
          push(cx, cz, d, own);
          const low = (o: [number, number], y: number, s: number) =>
            [cx + (o[0] - cx) * s, y, cz + (o[1] - cz) * s] as [
              number,
              number,
              number,
            ];
          const pt = low(p, -0.02, 1),
            qt = low(q, -0.02, 1),
            pb = low(p, -depth * 0.55, 0.9),
            qb = low(q, -depth * 0.55, 0.9);
          kit.paint({
            color: look.side,
            color2: look.glow,
            y0: -0.45,
            y1: 0.1,
            crack: 1,
            glow: 0,
          });
          kit.quad(qb, pb, pt, qt);
          kit.paint({ color: look.side, crack: 0.8 });
          kit.tri(pb, qb, [cx, -depth, cz]);
        }
      }
    }
  }
  kit.move(0, 0, FIX.none, 0);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("aEdge", new T.Float32BufferAttribute(edge, 1));
  g.setAttribute("aFix", new T.Float32BufferAttribute(fix, 4));
  return g;
}
