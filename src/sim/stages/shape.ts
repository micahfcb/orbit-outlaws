/**
 * Shapes as signed distance: positive inside, negative outside, in metres. Small pieces
 * are joined, melted together and cut. All angles are headings, as for cars.
 */
import type { Point } from "../stage.ts";

export type Shape = (x: number, z: number) => number;

/** Much faster than Math.hypot, and shapes are measured a lot. */
export const length = (x: number, z: number) => Math.sqrt(x * x + z * z);

export const disc =
  (cx: number, cz: number, r: number): Shape =>
  (x, z) =>
    r - length(x - cx, z - cz);

/** A box with half width hx, half depth hz, turned to heading `a`, with rounded corners. */
export function box(
  cx: number,
  cz: number,
  hx: number,
  hz: number,
  a = 0,
  round = 0,
): Shape {
  const cos = Math.cos(a),
    sin = Math.sin(a);
  return (x, z) => {
    const dx = x - cx,
      dz = z - cz;
    const px = Math.abs(dx * cos + dz * sin) - hx + round,
      pz = Math.abs(dz * cos - dx * sin) - hz + round;
    return (
      round -
      length(Math.max(px, 0), Math.max(pz, 0)) -
      Math.min(Math.max(px, pz), 0)
    );
  };
}

/** Squared distance from a point to a line piece from a, along e. Leaves the place in `along`. */
let along = 0;
function toPiece(
  dx: number,
  dz: number,
  ex: number,
  ez: number,
  e2: number,
): number {
  const t = (dx * ex + dz * ez) / e2;
  along = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = dx - ex * along,
    qz = dz - ez * along;
  return qx * qx + qz * qz;
}
/** Start x, start z, run x, run z and squared length of every piece of a line. */
function pieces(points: Point[], closed: boolean) {
  const n = closed ? points.length : points.length - 1;
  const out = new Float64Array(n * 5);
  for (let i = 0; i < n; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    const ex = b[0] - a[0],
      ez = b[1] - a[1];
    out.set([a[0], a[1], ex, ez, ex * ex + ez * ez || 1e-9], i * 5);
  }
  return out;
}

/** A road along points. The radius is one number, or one per point. */
export function road(points: Point[], radius: number | number[]): Shape {
  const p = pieces(points, false);
  if (typeof radius === "number")
    return (x, z) => {
      let near = Infinity;
      for (let i = 0; i < p.length; i += 5) {
        const d = toPiece(x - p[i], z - p[i + 1], p[i + 2], p[i + 3], p[i + 4]);
        if (d < near) near = d;
      }
      return radius - Math.sqrt(near);
    };
  return (x, z) => {
    let best = -Infinity;
    for (let i = 0, k = 0; i < p.length; i += 5, k++) {
      const d = toPiece(x - p[i], z - p[i + 1], p[i + 2], p[i + 3], p[i + 4]);
      const r = radius[k] + (radius[k + 1] - radius[k]) * along;
      best = Math.max(best, r - Math.sqrt(d));
    }
    return best;
  };
}

/** A closed polygon with rounded corners. */
export function polygon(points: Point[], round = 0): Shape {
  const p = pieces(points, true);
  return (x, z) => {
    let near = Infinity,
      inside = false;
    for (let i = 0; i < p.length; i += 5) {
      const dx = x - p[i],
        dz = z - p[i + 1],
        ex = p[i + 2],
        ez = p[i + 3];
      const d = toPiece(dx, dz, ex, ez, p[i + 4]);
      if (d < near) near = d;
      if (dz < 0 !== dz < ez && dx < (dz / ez) * ex) inside = !inside;
    }
    return (inside ? 1 : -1) * Math.sqrt(near) + round;
  };
}

/** Everything between two headings (in degrees, less than 180 apart) seen from a point. */
export function sector(
  cx: number,
  cz: number,
  from: number,
  to: number,
): Shape {
  const a = (from * Math.PI) / 180,
    b = (to * Math.PI) / 180;
  return (x, z) => {
    const dx = x - cx,
      dz = z - cz;
    return Math.min(
      dx * Math.cos(a) + dz * Math.sin(a),
      -dx * Math.cos(b) - dz * Math.sin(b),
    );
  };
}

/** Everything that is in any of the shapes. */
export const join =
  (...shapes: Shape[]): Shape =>
  (x, z) => {
    let d = -Infinity;
    for (const s of shapes) d = Math.max(d, s(x, z));
    return d;
  };

const soften = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
};
/** Like join, but inner corners within about k metres melt into round ones. */
export const melt =
  (k: number, ...shapes: Shape[]): Shape =>
  (x, z) => {
    let d = shapes[0](x, z);
    for (let i = 1; i < shapes.length; i++) d = soften(d, shapes[i](x, z), k);
    return d;
  };
/** Takes holes out of a shape. k rounds the corners that this makes. */
export const cut =
  (k: number, shape: Shape, ...holes: Shape[]): Shape =>
  (x, z) => {
    let d = -shape(x, z);
    for (const h of holes) d = k ? soften(d, h(x, z), k) : Math.max(d, h(x, z));
    return -d;
  };
/** What two shapes share. */
export const both =
  (a: Shape, b: Shape): Shape =>
  (x, z) =>
    Math.min(a(x, z), b(x, z));

/** A natural shore: the edge wanders in and out by up to `size` metres. */
export const shore =
  (shape: Shape, size: number, length: number, shift = 0): Shape =>
  (x, z) =>
    shape(x, z) +
    size *
      0.5 *
      (Math.sin((x + 0.4 * z) / length + shift) +
        Math.sin((z - 0.5 * x) / (length * 0.8) + shift * 2.3));
