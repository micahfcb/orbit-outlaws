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
  /** Distance fields and outlines per number of fallen phases, made when first needed. */
  floors: { edge: Float32Array; outlines: Outline[] }[];
};

function sample(shape: Height, f: Frame) {
  const out = new Float32Array(f.nx * f.nz);
  for (let iz = 0, i = 0; iz < f.nz; iz++)
    for (let ix = 0; ix < f.nx; ix++, i++)
      out[i] = shape(f.x0 + ix * f.step, f.z0 + iz * f.step);
  return out;
}

/** The frame that just holds the shape, found on a coarse grid. */
function frameOf(floor: Shape): { frame: Frame; bounds: Stage["bounds"] } {
  const b = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 };
  for (let z = -100; z <= 100; z += 2)
    for (let x = -100; x <= 100; x += 2) {
      if (floor(x, z) <= -2) continue;
      b.minX = Math.min(b.minX, x);
      b.maxX = Math.max(b.maxX, x);
      b.minZ = Math.min(b.minZ, z);
      b.maxZ = Math.max(b.maxZ, z);
    }
  const x0 = Math.floor(b.minX - MARGIN),
    z0 = Math.floor(b.minZ - MARGIN);
  return {
    frame: {
      x0,
      z0,
      step: STEP,
      nx: Math.ceil((b.maxX + MARGIN - x0) / STEP) + 1,
      nz: Math.ceil((b.maxZ + MARGIN - z0) / STEP) + 1,
    },
    bounds: b,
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
  const { frame, bounds } = frameOf(floor);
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
  tighten(bounds, loops);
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
    const visible = shape.map((d, i) => {
      for (let j = k + 1; j < shapes.length; j++)
        d = Math.min(d, -shapes[j][i]);
      return d;
    });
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

  const phase = new Uint8Array(edge.length);
  if (falls.length)
    for (let iz = 0, i = 0; iz < frame.nz; iz++)
      for (let ix = 0; ix < frame.nx; ix++, i++)
        phase[i] =
          falls.findIndex(
            (s) => s(frame.x0 + ix * STEP, frame.z0 + iz * STEP) > 0,
          ) + 1;

  /** Free space for a route. Solids may be passed a little closer than edges. */
  const clear = (x: number, z: number) => {
    let d = blend(frame, edge, x, z);
    for (const s of layout.solids ?? [])
      d = Math.min(
        d,
        3.5 -
          (s.shape === "round"
            ? disc(s.x, s.z, s.hx)
            : box(s.x, s.z, s.hx, s.hz, s.a))(x, z),
      );
    return d;
  };
  const timing = LEVELS[layout.arena].collapse;
  const outlines = outlinesOf(loops);
  const stage: Stage = {
    arena: layout.arena,
    bounds,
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
    grid: { ...frame, edge, height: sample(height, frame), phase },
  };
  return { stage, layout, height, region, floors: [{ edge, outlines }] };
}

function tighten(b: Stage["bounds"], loops: Point[][]) {
  b.minX = b.minZ = 1e9;
  b.maxX = b.maxZ = -1e9;
  for (const loop of loops)
    for (const [x, z] of loop) {
      b.minX = Math.min(b.minX, x);
      b.maxX = Math.max(b.maxX, x);
      b.minZ = Math.min(b.minZ, z);
      b.maxZ = Math.max(b.maxZ, z);
    }
}

/** Distances and outlines after `fallen` collapses. */
export function floorAfter(built: Built, fallen: number) {
  return (built.floors[fallen] ??= (() => {
    const { layout, stage } = built;
    const gone = (layout.falls ?? []).slice(0, fallen);
    const left: Shape = (x, z) => {
      let d = layout.floor(x, z);
      for (const g of gone) d = Math.min(d, -g(x, z));
      return d;
    };
    const field = sample(left, stage.grid);
    const loops = traceLoops(field, stage.grid);
    return {
      edge: distances(field, stage.grid, loops),
      outlines: outlinesOf(loops),
    };
  })());
}
