/** The floor at this moment: what is left of it, and how much room there is to drive. */
import { clamp } from "./maths.ts";
import {
  createNav,
  fieldToAny,
  knotX,
  knotZ,
  type Field,
  type Nav,
} from "./nav.ts";
import type { Grid, Solid, Stage } from "./stage.ts";
import { blend, floorAfter } from "./stages/build.ts";
import { builtOf } from "./stages/index.ts";
import { floorState } from "./stages/lookup.ts";
import { stateOf } from "./state.ts";
import type { Arena, Game } from "./types.ts";

/** One state of the floor: before the first collapse, after it, and so on. */
export type Floor = {
  /** Distance to the edge. Negative = no floor. */
  edge: Float32Array;
  /** Room to drive: up to the edge or a solid. A car may come a metre closer to a solid. */
  free: Float32Array;
  nav: Nav;
  /** The way from everywhere on this floor to the floor that is left after the next fall. */
  exit?: Field;
};
export type Ground = {
  stage: Stage;
  grid: Grid;
  /** The floor that is there. */
  now: Floor;
  /** The floor that will be left when the present warning ends. Clever drivers use only this. */
  next: Floor;
  fallen: number;
  warning: number;
};

/** The way out of a solid. Shared: read it before the next call. */
export const off = { x: 0, z: 0 };
/** Distance from the outside of a solid, negative inside. Leaves the way out in `off`. */
export function fromSolid(s: Solid, x: number, z: number): number {
  const dx = x - s.x,
    dz = z - s.z;
  if (s.shape === "round") {
    const d = Math.max(0.001, Math.sqrt(dx * dx + dz * dz));
    off.x = dx / d;
    off.z = dz / d;
    return d - s.hx;
  }
  const cos = Math.cos(s.a),
    sin = Math.sin(s.a);
  const lx = dx * cos + dz * sin,
    lz = dz * cos - dx * sin;
  const px = Math.abs(lx) - s.hx,
    pz = Math.abs(lz) - s.hz;
  let nx = Math.max(px, 0),
    nz = Math.max(pz, 0),
    d = Math.sqrt(nx * nx + nz * nz);
  if (d > 0) {
    nx /= d;
    nz /= d;
  } else {
    d = Math.max(px, pz);
    nx = px > pz ? 1 : 0;
    nz = 1 - nx;
  }
  if (lx < 0) nx = -nx;
  if (lz < 0) nz = -nz;
  off.x = nx * cos - nz * sin;
  off.z = nx * sin + nz * cos;
  return d;
}

/** The floor two metres further is much higher than any slope would make it. */
function rises(g: Grid, i: number) {
  const n = Math.round(2 / g.step),
    top = g.height[i] + 1.15;
  for (let dz = -n; dz <= n; dz += n)
    for (let dx = -n; dx <= n; dx += n)
      if (g.height[i + dz * g.nx + dx] > top) return true;
  return false;
}
/** Solids matter for the free room up to this far away. */
const REACH = 16;
/** Low side of a ledge: there is a wall. */
const NARROW = 2;
/** The most room that solids and ledges leave. The same for every state of the floor. */
function roomBetween({ grid: g, solids, ledges }: Stage): Float32Array {
  const most = new Float32Array(g.edge.length).fill(99);
  // Below a ledge there is a wall. Above it the way is open.
  for (const line of ledges)
    for (const [px, pz] of line) {
      const cx = Math.round((px - g.x0) / g.step),
        cz = Math.round((pz - g.z0) / g.step);
      for (let iz = cz - 3; iz <= cz + 3; iz++)
        for (let ix = cx - 3; ix <= cx + 3; ix++) {
          const i = iz * g.nx + ix;
          if (most[i] > NARROW && rises(g, i)) most[i] = NARROW;
        }
    }
  const cell = (v: number, from: number, last: number) =>
    clamp(Math.round((v - from) / g.step), 0, last);
  for (const s of solids) {
    const reach = Math.hypot(s.hx, s.hz) + REACH;
    const x2 = cell(s.x + reach, g.x0, g.nx - 1),
      z2 = cell(s.z + reach, g.z0, g.nz - 1);
    for (let iz = cell(s.z - reach, g.z0, g.nz - 1); iz <= z2; iz++)
      for (let ix = cell(s.x - reach, g.x0, g.nx - 1); ix <= x2; ix++) {
        const i = iz * g.nx + ix;
        const d = fromSolid(s, g.x0 + ix * g.step, g.z0 + iz * g.step) + 1;
        if (d < most[i]) most[i] = d;
      }
  }
  return most;
}
/** Room to drive on one state of the floor. */
function freeRoom(edge: Float32Array, most: Float32Array): Float32Array {
  const free = edge.slice();
  for (let i = 0; i < free.length; i++) {
    const room = most[i];
    // Next to an edge the ledge makes no difference.
    if (free[i] >= 0 && room < free[i] && (room !== NARROW || free[i] > 3))
      free[i] = room;
  }
  return free;
}

type Floors = { most: Float32Array; list: Floor[] };
const cache = new Map<Arena, Floors>();
function floorsOf(arena: Arena): Floors {
  let floors = cache.get(arena);
  if (!floors) {
    floors = { most: roomBetween(builtOf(arena).stage), list: [] };
    cache.set(arena, floors);
  }
  return floors;
}
/** One state of the floor. Made on the spot if nobody has prepared it. */
function floorOf(arena: Arena, fallen: number): Floor {
  const { most, list } = floorsOf(arena);
  return (list[fallen] ??= (() => {
    const built = builtOf(arena),
      { edge } = floorAfter(built, fallen),
      free = freeRoom(edge, most);
    return { edge, free, nav: createNav(built.stage.grid, free) };
  })());
}

/** Ways off the part that falls in collapse `n`, to places with some room. */
function exitOf(arena: Arena, n: number): Field {
  const now = floorOf(arena, n - 1),
    { edge } = floorOf(arena, n),
    { nav } = now;
  return (now.exit ??= fieldToAny(
    nav,
    nav.knots.filter(
      (k) => blend(nav.grid, edge, knotX(nav, k), knotZ(nav, k)) > 6,
    ),
  ));
}

/**
 * Works out the floor after every collapse ahead of time, in small steps, so that no
 * collapse costs a frame. Whatever is not ready in time is made on the spot.
 */
export function* prepareFloors({ config }: Game): Generator<void> {
  const { arena, walls } = config,
    built = builtOf(arena),
    count = walls ? 0 : (built.stage.collapse?.count ?? 0);
  for (let n = 1; n <= count; n++) {
    floorAfter(built, n);
    yield;
    floorOf(arena, n);
    yield;
    exitOf(arena, n);
    yield;
  }
}

export function groundOf(game: Game): Ground {
  const { arena } = game.config,
    { stage } = builtOf(arena),
    { fallen, warning } = floorState(game);
  const s = stateOf(game),
    old = s.ground;
  if (old?.stage === stage && old.fallen === fallen && old.warning === warning)
    return old;
  if (warning) exitOf(arena, warning);
  return (s.ground = {
    stage,
    grid: stage.grid,
    now: floorOf(arena, fallen),
    next: floorOf(arena, warning || fallen),
    fallen,
    warning,
  });
}

const inward = { x: 0, z: 0 };
/** Direction to more room. Shared result: read it before the next call. */
export function towardRoom(g: Grid, field: Float32Array, x: number, z: number) {
  const dx = blend(g, field, x + 0.7, z) - blend(g, field, x - 0.7, z),
    dz = blend(g, field, x, z + 0.7) - blend(g, field, x, z - 0.7);
  const l = Math.sqrt(dx * dx + dz * dz);
  inward.x = l > 0.01 ? dx / l : 0;
  inward.z = l > 0.01 ? dz / l : 0;
  return inward;
}

type Place = { x: number; z: number };
/** A solid stands between two places. */
export function hiddenFrom(stage: Stage, a: Place, b: Place): boolean {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    l = Math.max(0.01, Math.hypot(dx, dz));
  for (const s of stage.solids) {
    const reach = Math.hypot(s.hx, s.hz);
    // Where the line passes closest to the middle of the solid.
    const t = clamp(((s.x - a.x) * dx + (s.z - a.z) * dz) / l, 0, l);
    const gap = Math.hypot(a.x + (dx * t) / l - s.x, a.z + (dz * t) / l - s.z);
    if (gap > reach) continue;
    for (let u = Math.max(0, t - reach); u <= Math.min(l, t + reach); u += 0.4)
      if (fromSolid(s, a.x + (dx * u) / l, a.z + (dz * u) / l) < 0) return true;
  }
  return false;
}
