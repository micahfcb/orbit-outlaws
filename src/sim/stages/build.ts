/** Turns a layout into a Stage: samples it, traces its lines and measures distances. */
import { LEVELS, WARNING_SECONDS } from "../rules.ts";
import type { Outline, Point, Stage } from "../stage.ts";
import type { Height } from "./height.ts";
import type { Layout } from "./layout.ts";
import { box, disc, type Shape } from "./shape.ts";
import {
  area,
  curve,
  distances,
  settle,
  traceLoops,
  type Frame,
} from "./trace.ts";

const STEP = 1;
/** Free space on both sides of a lane, where there is that much. */
const ROOM = 9.5;
/** Free space around the floor in the grid. */
const MARGIN = 8;
/** A smaller step between two heights is a crease in the floor, not a ledge. */
export const LEDGE = 0.35;

/** The exact height and the parts that a sampled grid cannot hold. */
export type Built = {
  stage: Stage;
  layout: Layout;
  height: Height;
  /** Which region is on top: 0 = ground, n = regions[n - 1]. */
  region: (x: number, z: number) => number;
  /** The sampled floor and the sampled parts that fall. */
  field: Float32Array;
  falls: Float32Array[];
  /** Distance fields and outlines per number of fallen phases, made when first needed. */
  floors: { edge: Float32Array; outlines: Outline[] }[];
};

/** Shapes are measured in blocks of this many cells first. */
const BLOCK = 16;
/**
 * Samples a shape. Near its border every cell is exact. Elsewhere only the sign counts, so
 * the middle of a block stands for all of it. That saves four of five measurements.
 */
function sample(shape: Shape, { nx, nz, x0, z0, step }: Frame) {
  const out = new Float32Array(nx * nz);
  const visit = (ix: number, iz: number, size: number) => {
    const half = (size - 1) / 2,
      d = shape(x0 + (ix + half) * step, z0 + (iz + half) * step);
    // The border can be this near, and its neighbours must be exact as well.
    if (size > 1 && Math.abs(d) < (half * 1.8 + 1.8) * step) {
      const part = size / 2,
        right = ix + part < nx,
        below = iz + part < nz;
      visit(ix, iz, part);
      if (right) visit(ix + part, iz, part);
      if (below) visit(ix, iz + part, part);
      if (right && below) visit(ix + part, iz + part, part);
      return;
    }
    const endX = Math.min(nx, ix + size),
      endZ = Math.min(nz, iz + size);
    for (let z = iz; z < endZ; z++)
      for (let i = z * nx + ix; i < z * nx + endX; i++) out[i] = d;
  };
  for (let iz = 0; iz < nz; iz += BLOCK)
    for (let ix = 0; ix < nx; ix += BLOCK) visit(ix, iz, BLOCK);
  return out;
}

/** The frame that holds the shape with some room to spare, found on a coarse grid. */
function frameOf(floor: Shape): Frame {
  const coarse = { x0: -100, z0: -100, step: 2, nx: 101, nz: 101 };
  const found = sample(floor, coarse);
  let minX = 101,
    maxX = 0,
    minZ = 101,
    maxZ = 0;
  for (let i = 0; i < found.length; i++) {
    if (found[i] <= -2) continue;
    const ix = i % 101,
      iz = Math.floor(i / 101);
    minX = Math.min(minX, ix);
    maxX = Math.max(maxX, ix);
    minZ = Math.min(minZ, iz);
    maxZ = Math.max(maxZ, iz);
  }
  return {
    x0: minX * 2 - 100 - MARGIN,
    z0: minZ * 2 - 100 - MARGIN,
    step: STEP,
    nx: ((maxX - minX) * 2 + MARGIN * 2) / STEP + 1,
    nz: ((maxZ - minZ) * 2 + MARGIN * 2) / STEP + 1,
  };
}

const outlinesOf = (loops: Point[][]): Outline[] =>
  loops
    .map((points) => ({ points, size: area(points) }))
    .sort((a, b) => Math.abs(b.size) - Math.abs(a.size))
    .map(({ points, size }) => ({ kind: size > 0 ? "outer" : "pit", points }));

/** Value of a sampled field between its grid points. */
export function blend(f: Frame, field: Float32Array, x: number, z: number) {
  const u = Math.max(0, Math.min(f.nx - 1.001, (x - f.x0) / f.step)),
    v = Math.max(0, Math.min(f.nz - 1.001, (z - f.z0) / f.step));
  const ix = Math.floor(u),
    i = Math.floor(v) * f.nx + ix,
    tx = u - ix,
    tz = v - Math.floor(v);
  const top = field[i] + (field[i + 1] - field[i]) * tx,
    low = field[i + f.nx] + (field[i + f.nx + 1] - field[i + f.nx]) * tx;
  return top + (low - top) * tz;
}

export function build(layout: Layout): Built {
  const { floor, ground, regions = [], falls = [] } = layout;
  const frame = frameOf(floor);
  const region = (x: number, z: number) => {
    for (let i = regions.length - 1; i >= 0; i--)
      if (regions[i].shape(x, z) > 0) return i + 1;
    return 0;
  };
  const heightOf = (which: number, x: number, z: number) =>
    which ? regions[which - 1].height(x, z) : ground(x, z);
  const height: Height = (x, z) => heightOf(region(x, z), x, z);

  const field = sample(floor, frame);
  const loops = traceLoops(field, frame);
  const edge = distances(field, frame, loops);

  // Ledges: walk round every region and keep the parts with a drop.
  const ledges: Point[][] = [];
  const keep = (
    points: Point[],
    high: (p: Point, nx: number, nz: number) => boolean,
  ) => {
    const n = points.length;
    const on = points.map((p, i) => {
      const a = points[(i + n - 1) % n],
        b = points[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return high(p, (b[1] - a[1]) / l, -(b[0] - a[0]) / l);
    });
    const from = on.indexOf(false);
    let run: Point[] = [];
    if (from < 0) run = [...points, points[0]];
    else
      for (let k = 1; k <= n; k++) {
        const i = (from + k) % n;
        if (on[i]) run.push(points[i]);
        else {
          if (run.length > 2) ledges.push(run);
          run = [];
        }
      }
    if (run.length > 2) ledges.push(run);
  };
  const shapes = regions.map((r) => sample(r.shape, frame));
  shapes.forEach((shape, k) => {
    // The part of this region that no later one covers.
    const visible = shape.slice();
    without(visible, shapes, k + 1);
    for (const loop of traceLoops(visible, frame)) {
      /** Height difference inside minus outside, or 0 where there is no floor. */
      const drop = ([x, z]: Point, nx: number, nz: number) => {
        const ox = x - nx * 0.5,
          oz = z - nz * 0.5;
        if (floor(ox, oz) < 0.5 || floor(x, z) < 0.5)
          return { by: 0, other: -1 };
        const other = region(ox, oz);
        return {
          by: heightOf(k + 1, x, z) - heightOf(other, x, z),
          other,
        };
      };
      keep(loop, (p, nx, nz) => drop(p, nx, nz).by > LEDGE);
      // Sunken parts: the ground around them is the upper level.
      const back = [...loop].reverse();
      keep(back, (p, nx, nz) => {
        const d = drop(p, -nx, -nz);
        return d.other === 0 && d.by < -LEDGE;
      });
    }
  });

  const parts = falls.map((f) => sample(f, frame));
  const phase = topOf(parts, edge.length, false),
    tall = heights(frame, edge, topOf(shapes, edge.length, true), heightOf);

  /** Free space for a route. Solids may be passed a little closer than edges. */
  const blocks = (layout.solids ?? []).map((s) => ({
    x: s.x,
    z: s.z,
    // Further away than this it does not matter.
    reach: (Math.hypot(s.hx, s.shape === "box" ? s.hz : 0) + ROOM) ** 2,
    shape:
      s.shape === "round"
        ? disc(s.x, s.z, s.hx)
        : box(s.x, s.z, s.hx, s.hz, s.a),
  }));
  const clear = (x: number, z: number) => {
    let d = blend(frame, edge, x, z);
    for (const b of blocks)
      if ((x - b.x) ** 2 + (z - b.z) ** 2 < b.reach)
        d = Math.min(d, 3.5 - b.shape(x, z));
    return d;
  };
  const timing = LEVELS[layout.arena].collapse;
  const outlines = outlinesOf(loops);
  const stage: Stage = {
    arena: layout.arena,
    bounds: boundsOf(loops),
    outlines,
    ledges,
    solids: layout.solids ?? [],
    pads: layout.pads ?? [],
    lanes: layout.lanes.map((l) => settle(curve(l), clear, ROOM)),
    ...(timing && {
      collapse: {
        start: timing.start,
        interval: timing.interval,
        count: falls.length,
        warning: WARNING_SECONDS,
      },
    }),
    grid: { ...frame, edge, height: tall, phase },
  };
  return {
    stage,
    layout,
    height,
    region,
    field,
    falls: parts,
    floors: [{ edge, outlines }],
  };
}

/** Which part a cell belongs to, counted from 1, or 0. The first part wins, or the last. */
function topOf(parts: Float32Array[], size: number, last: boolean) {
  const out = new Uint8Array(size);
  for (let n = 0; n < parts.length; n++) {
    const k = last ? n : parts.length - 1 - n,
      part = parts[k];
    for (let i = 0; i < size; i++) if (part[i] > 0) out[i] = k + 1;
  }
  return out;
}

/** Nobody asks for the height this far away from the floor. */
const NOWHERE = -10;
function heights(
  { nx, nz, x0, z0, step }: Frame,
  edge: Float32Array,
  top: Uint8Array,
  heightOf: (which: number, x: number, z: number) => number,
) {
  const out = new Float32Array(edge.length);
  for (let iz = 0, i = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++, i++)
      if (edge[i] > NOWHERE)
        out[i] = heightOf(top[i], x0 + ix * step, z0 + iz * step);
  return out;
}

function boundsOf(loops: Point[][]) {
  const b = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 };
  for (const loop of loops)
    for (const [x, z] of loop) {
      b.minX = Math.min(b.minX, x);
      b.maxX = Math.max(b.maxX, x);
      b.minZ = Math.min(b.minZ, z);
      b.maxZ = Math.max(b.maxZ, z);
    }
  return b;
}

/** Takes sampled shapes from number `k` on out of a field. */
function without(field: Float32Array, parts: Float32Array[], k = 0, end = 99) {
  const last = Math.min(end, parts.length);
  if (k >= last) return;
  for (let i = 0; i < field.length; i++) {
    let d = field[i];
    // Far outside there is nothing to take away.
    if (d < -3) continue;
    for (let j = k; j < last; j++) if (-parts[j][i] < d) d = -parts[j][i];
    field[i] = d;
  }
}

/** Distances and outlines after `fallen` collapses. */
export function floorAfter(built: Built, fallen: number) {
  return (built.floors[fallen] ??= (() => {
    const { stage, field, falls } = built,
      left = field.slice();
    without(left, falls, 0, fallen);
    const loops = traceLoops(left, stage.grid);
    return {
      edge: distances(left, stage.grid, loops),
      outlines: outlinesOf(loops),
    };
  })());
}
