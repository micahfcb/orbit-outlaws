/**
 * Finding the way: a coarse net over the floor. For every goal it knows the next step from
 * everywhere: round pits and solids, over bridges, up ramps and down ledges.
 */
import type { Grid } from "./stage.ts";
import { blend } from "./stages/build.ts";

/** Metres between two knots. */
const GAP = 4;
/** Room that a knot and a straight line need. */
const KNOT_ROOM = 3.4;
const LINE_ROOM = 2.8;
/** A bigger rise between two grid points is a wall. */
const WALL = 0.62;
const NEVER = 1e9;
const WAYS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

export type Field = {
  /** Length of the road to the goal. Narrow parts count more. */
  far: Float32Array;
  /** Next knot on the way, -1 = none. */
  next: Int16Array;
};
export type Nav = {
  grid: Grid;
  free: Float32Array;
  nx: number;
  nz: number;
  /** Bit k: the road from this knot in direction WAYS[k] is open. 0 = no knot. */
  open: Uint8Array;
  /** Price per metre. Narrow places cost more, so routes keep to the middle. */
  cost: Float32Array;
  /** One per goal, made when it is first needed. */
  fields: (Field | undefined)[];
  /** All knots that lead to the main floor. */
  knots: number[];
};

export const knotX = (n: Nav, i: number) => n.grid.x0 + (i % n.nx) * GAP;
export const knotZ = (n: Nav, i: number) =>
  n.grid.z0 + Math.floor(i / n.nx) * GAP;

/** A car can drive straight from a to b. It may drop down a ledge, not climb one. */
export function clearLine(
  g: Grid,
  free: Float32Array,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  room = LINE_ROOM,
): boolean {
  const dx = bx - ax,
    dz = bz - az,
    steps = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / g.step));
  let last = NEVER,
    dropped = -9;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const i =
      Math.round((az + dz * t - g.z0) / g.step) * g.nx +
      Math.round((ax + dx * t - g.x0) / g.step);
    const y = g.height[i];
    if (y > last + WALL) return false;
    if (y < last - WALL) dropped = k;
    // At its start a car may be closer to an edge than a route would lead it. Under a
    // ledge it has just come down.
    const least = k - dropped < 3 / g.step ? 1 : Math.min(room, 0.5 + k * 0.6);
    if (!(free[i] >= least)) return false;
    last = y;
  }
  return true;
}

export function createNav(grid: Grid, free: Float32Array): Nav {
  const nx = Math.floor(((grid.nx - 1) * grid.step) / GAP) + 1,
    nz = Math.floor(((grid.nz - 1) * grid.step) / GAP) + 1,
    count = nx * nz;
  const n: Nav = {
    grid,
    free,
    nx,
    nz,
    open: new Uint8Array(count),
    cost: new Float32Array(count),
    fields: new Array(count),
    knots: [],
  };
  const room = Float32Array.from({ length: count }, (_, i) =>
    blend(grid, free, knotX(n, i), knotZ(n, i)),
  );
  let best = 0;
  for (let i = 0; i < count; i++) {
    if (room[i] < KNOT_ROOM) continue;
    if (room[i] > room[best]) best = i;
    n.cost[i] = 1 + Math.max(0, 8 - room[i]) * 0.12;
    const x = knotX(n, i),
      z = knotZ(n, i);
    WAYS.forEach(([dx, dz], k) => {
      const cx = (i % nx) + dx,
        cz = Math.floor(i / nx) + dz;
      if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) return;
      if (room[cz * nx + cx] < KNOT_ROOM) return;
      const bx = x + dx * GAP,
        bz = z + dz * GAP;
      if (blend(grid, free, (x + bx) / 2, (z + bz) / 2) < LINE_ROOM) return;
      if (clearLine(grid, free, x, z, bx, bz)) n.open[i] |= 1 << k;
    });
  }
  const { far } = fieldTo(n, best);
  for (let i = 0; i < count; i++) if (far[i] < NEVER) n.knots.push(i);
  return n;
}

/** The way to one knot from everywhere. */
const fieldTo = (n: Nav, goal: number): Field =>
  (n.fields[goal] ??= fieldToAny(n, [goal]));

/** The way to the nearest one of some knots from everywhere. */
export function fieldToAny(n: Nav, goals: number[]): Field {
  const count = n.nx * n.nz;
  const far = new Float32Array(count).fill(NEVER),
    next = new Int16Array(count).fill(-1),
    waiting = new Uint8Array(count),
    queue = [...goals];
  for (const goal of goals) far[goal] = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    waiting[i] = 0;
    for (let k = 0; k < 8; k++) {
      const cx = (i % n.nx) + WAYS[k][0],
        cz = Math.floor(i / n.nx) + WAYS[k][1];
      if (cx < 0 || cz < 0 || cx >= n.nx || cz >= n.nz) continue;
      const j = cz * n.nx + cx;
      // The net is walked backwards: is the road from the neighbour to here open?
      if (!(n.open[j] & (1 << ((k + 4) & 7)))) continue;
      const d = far[i] + (k & 1 ? 1.414 : 1) * GAP * n.cost[j];
      if (d >= far[j] - 0.01) continue;
      far[j] = d;
      next[j] = i;
      if (!waiting[j]) {
        waiting[j] = 1;
        queue.push(j);
      }
    }
  }
  return { far, next };
}

/** The knot nearest to a place, or -1 when there is none within 10 m. */
export function knotAt(
  n: Nav,
  x: number,
  z: number,
  /** Only a knot that a car at this place can drive to. */
  open = false,
): number {
  const cx = Math.max(0, Math.min(n.nx - 1, Math.round((x - n.grid.x0) / GAP))),
    cz = Math.max(0, Math.min(n.nz - 1, Math.round((z - n.grid.z0) / GAP)));
  const at = cz * n.nx + cx;
  if (n.open[at] && !open) return at;
  let best = -1,
    least = 100;
  for (let iz = Math.max(0, cz - 2); iz <= Math.min(n.nz - 1, cz + 2); iz++)
    for (let ix = Math.max(0, cx - 2); ix <= Math.min(n.nx - 1, cx + 2); ix++) {
      const i = iz * n.nx + ix;
      if (!n.open[i]) continue;
      const d = (knotX(n, i) - x) ** 2 + (knotZ(n, i) - z) ** 2;
      if (
        d < least &&
        (!open ||
          clearLine(n.grid, n.free, x, z, knotX(n, i), knotZ(n, i), 1.5))
      ) {
        least = d;
        best = i;
      }
    }
  return best;
}

/** About how many metres it is by road. A place that cannot be reached is far away. */
export function roadLength(
  n: Nav,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const straight = Math.sqrt((ax - bx) ** 2 + (az - bz) ** 2);
  if (straight < 9) return straight;
  const from = knotAt(n, ax, az),
    to = knotAt(n, bx, bz);
  if (from < 0 || to < 0) return straight;
  const far = fieldTo(n, to).far[from];
  return far < NEVER ? Math.max(straight, far * 0.85) : straight + 60;
}

const via = { x: 0, z: 0, straight: true };
/**
 * Where to steer now on the way from a to b. `straight` = b itself is in plain view. The
 * result is shared: read it before the next call.
 */
export function route(n: Nav, ax: number, az: number, bx: number, bz: number) {
  via.x = bx;
  via.z = bz;
  via.straight = true;
  if (clearLine(n.grid, n.free, ax, az, bx, bz, 2.4)) return via;
  const to = knotAt(n, bx, bz);
  if (to < 0 || knotAt(n, ax, az) < 0) return via;
  return follow(n, fieldTo(n, to), ax, az);
}
/** Where to steer now to follow a field to its goal. Shares its result with `route`. */
export function follow(n: Nav, { next }: Field, ax: number, az: number) {
  let at = knotAt(n, ax, az, true);
  if (at < 0) at = knotAt(n, ax, az);
  via.straight = false;
  via.x = knotX(n, at);
  via.z = knotZ(n, at);
  // Look along the road as far as a straight line reaches.
  for (let k = 0; k < 8 && next[at] >= 0; k++) {
    at = next[at];
    const x = knotX(n, at),
      z = knotZ(n, at);
    if (!clearLine(n.grid, n.free, ax, az, x, z)) break;
    via.x = x;
    via.z = z;
  }
  return via;
}
