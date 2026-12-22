import * as T from "three";
import { edgeAfter, heightAt, outlinesAfter } from "../../../game";
import type { Outline, Point, Solid, Stage } from "../../../sim/stage";
import { random } from "../../paint";

/**
 * Turns a stage into meshes and lines: the floor, the drops between two levels, and the edges
 * with everything the drawing code needs to know about each place. Pure geometry, no colours.
 */

/** A vertical difference above this between two grid points may be a ledge. */
const JUMP = 0.35;
/** The slope changes by more than this, per metre: a small crease where a ledge runs out. It is painted as level. */
const CREASE = 0.27;
/** Distances further than this do not matter to any pattern. */
const FAR = 12;

/** One corner of a floor piece. The numbers after the place are blended when a piece is cut. */
type Corner = number[];
const X = 0,
  Y = 1,
  Z = 2,
  /** Distance to the edge after 0, 1, 2, 3 and 4 collapses. */
  EDGE = 3,
  /** Slope towards x and z. */
  GX = 8,
  GZ = 9,
  /** Metres to the nearest wall, sun shadow 0..1, and how sharply the ground bends (ridge above 0). */
  WALL = 10,
  SHADE = 11,
  CREST = 12,
  SIZE = 13;
type Piece = { poly: Corner[]; phase: number };

const mix = (a: Corner, b: Corner, t: number) => {
  const c = new Array<number>(SIZE);
  for (let i = 0; i < SIZE; i++) c[i] = a[i] + (b[i] - a[i]) * t;
  return c;
};
/** The part of a convex piece where `f` is above zero. */
function clip(poly: Corner[], f: (c: Corner) => number): Corner[] {
  const out: Corner[] = [],
    v = poly.map(f);
  if (v.every((d) => d >= 0)) return poly;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    if (v[i] >= 0) out.push(poly[i]);
    if (v[i] >= 0 !== v[j] >= 0)
      out.push(mix(poly[i], poly[j], v[i] / (v[i] - v[j])));
  }
  return out;
}
function area(poly: Corner[]) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    s += a[X] * b[Z] - b[X] * a[Z];
  }
  return Math.abs(s) / 2;
}

/**
 * A line on the floor that something stands along: an edge of the platform or a ledge.
 * Walked with the high or solid side on the left. `out` points away from it, mitred at corners.
 */
export type Line = {
  closed: boolean;
  pit: boolean;
  x: number[];
  z: number[];
  /** Height of the floor at the line, and of the lower level for a ledge. */
  y: number[];
  low: number[];
  /** Metres walked. One more entry than points when closed. */
  s: number[];
  ox: number[];
  oz: number[];
  length: number;
  /** The line shows after this many collapses, and falls with this phase (0 = never). */
  born: number;
  dies: number;
};
export type Shard = {
  x: number;
  y: number;
  z: number;
  phase: number;
  seed: number;
  outline: [x: number, y: number, z: number][];
};
export type Land = {
  stage: Stage;
  floor: T.BufferGeometry;
  edges: Line[];
  ledges: Line[];
  shards: Shard[];
  /** Open places for a big painted sign: x, z, radius, turn. */
  spots: [number, number, number, number][];
  /** Lowest and highest point of the floor. */
  low: number;
  high: number;
  phases: number;
};

/** Everything a vertex needs beyond its place. See floor.ts for the meaning. */
class Sheet {
  private room = 1 << 14;
  n = 0;
  position = new Float32Array(this.room * 3);
  normal = new Int16Array(this.room * 4);
  land = new Float32Array(this.room * 4);
  more = new Float32Array(this.room * 4);
  fix = new Float32Array(this.room * 4);
  index: number[] = [];
  private grow() {
    this.room *= 2;
    const wider = <A extends Float32Array | Int16Array>(old: A, k: number): A => {
      const next = new (old.constructor as new (n: number) => A)(this.room * k);
      next.set(old as never);
      return next;
    };
    this.position = wider(this.position, 3);
    this.normal = wider(this.normal, 4);
    this.land = wider(this.land, 4);
    this.more = wider(this.more, 4);
    this.fix = wider(this.fix, 4);
  }
  add(
    c: Corner,
    lane: number,
    run: number,
    border: number,
    falls: number,
    fix: readonly number[],
  ) {
    if (this.n >= this.room) this.grow();
    const i = this.n++,
      j = i * 4;
    this.position.set([c[X], c[Y], c[Z]], i * 3);
    const l = 32767 / Math.hypot(c[GX], 1, c[GZ]);
    this.normal.set([-c[GX] * l, l, -c[GZ] * l, 0], j);
    this.land.set([c[EDGE], lane, run, c[WALL]], j);
    this.more.set([c[SHADE], c[CREST], border, falls], j);
    this.fix.set(fix as number[], j);
    return i;
  }
  geometry() {
    const g = new T.BufferGeometry(),
      n = this.n;
    const put = (name: string, a: Float32Array | Int16Array, k: number) =>
      g.setAttribute(
        name,
        new T.BufferAttribute(a.slice(0, n * k), k, a instanceof Int16Array),
      );
    put("position", this.position, 3);
    put("normal", this.normal, 4);
    put("aLand", this.land, 4);
    put("aMore", this.more, 4);
    put("aFix", this.fix, 4);
    g.setIndex(
      n > 65535
        ? new T.BufferAttribute(new Uint32Array(this.index), 1)
        : new T.BufferAttribute(new Uint16Array(this.index), 1),
    );
    return g;
  }
}

/** Height and random number of a loose part in one float: whole part = height, rest = random. */
export const packSeed = (y: number, seed: number) =>
  Math.round((y + 16) * 16) + Math.min(0.99, Math.max(0.001, seed));

/** Distance outside a solid. */
export function toSolid(s: Solid, x: number, z: number) {
  const dx = x - s.x,
    dz = z - s.z;
  if (s.shape === "round") return Math.hypot(dx, dz) - s.hx;
  const c = Math.cos(s.a),
    n = Math.sin(s.a),
    px = Math.abs(dx * c + dz * n) - s.hx,
    pz = Math.abs(dz * c - dx * n) - s.hz;
  return (
    Math.hypot(Math.max(px, 0), Math.max(pz, 0)) + Math.min(Math.max(px, pz), 0)
  );
}

/** Lanes cut into short pieces, for "how far across, how far along" near a known piece. */
function createLanes(stage: Stage) {
  const lanes = stage.lanes.map((points) => {
    const n = points.length - 1,
      closed =
        Math.hypot(points[0][0] - points[n][0], points[0][1] - points[n][1]) <
        0.1;
    const s = [0];
    for (let i = 0; i < n; i++)
      s.push(
        s[i] +
          Math.hypot(
            points[i + 1][0] - points[i][0],
            points[i + 1][1] - points[i][1],
          ),
      );
    // Marks repeat every few metres. A closed lane is measured so that whole marks fit in.
    const unit = closed ? (Math.max(1, Math.round(s[n] / 36)) * 36) / s[n] : 1;
    return { points, n, closed, s, unit, length: s[n] };
  });
  const own: number[] = [],
    part: number[] = [];
  lanes.forEach((l, k) => {
    for (let i = 0; i < l.n; i++) {
      own.push(k);
      part.push(i);
    }
  });
  const result = { across: 0, along: 0 };
  function piece(k: number, i: number, x: number, z: number) {
    const { points, s } = lanes[k],
      a = points[i],
      b = points[i + 1];
    const ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = s[i + 1] - s[i] || 1e-6;
    const t = Math.max(
      0,
      Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (l * l)),
    );
    const qx = x - a[0] - ex * t,
      qz = z - a[1] - ez * t;
    return { d: Math.sqrt(qx * qx + qz * qz), side: ex * qz - ez * qx, t };
  }
  return {
    count: own.length,
    own,
    part,
    lanes,
    piece,
    /** Place beside the lane, measured from pieces close to number `id`. */
    near(id: number, x: number, z: number) {
      const k = own[id],
        l = lanes[k];
      let best = 1e9;
      for (let o = -4; o <= 4; o++) {
        let i = part[id] + o,
          turn = 0;
        if (i < 0 || i >= l.n) {
          if (!l.closed) continue;
          turn = i < 0 ? -1 : 1;
          i -= turn * l.n;
        }
        const p = piece(k, i, x, z);
        if (p.d < best) {
          best = p.d;
          result.across = p.side < 0 ? -p.d : p.d;
          result.along =
            (l.s[i] + p.t * (l.s[i + 1] - l.s[i]) + turn * l.length) * l.unit;
        }
      }
      return result;
    },
  };
}

type Crossing = {
  x: number;
  z: number;
  /** Heights on the side of the first and of the second grid point. */
  a: number;
  b: number;
  t: number;
};

/** Surveys a stage in small steps, so the caller can spread the work over frames. */
export function* survey(
  stage: Stage,
  sun: T.Vector3,
  walls: boolean,
): Generator<void, Land> {
  const { grid: g } = stage,
    { nx, nz, x0, z0 } = g,
    count = nx * nz;
  const phases = walls ? 0 : (stage.collapse?.count ?? 0);
  const px = (i: number) => x0 + (i % nx),
    pz = (i: number) => z0 + Math.floor(i / nx);
  const edges = [g.edge];
  for (let k = 1; k <= phases; k++) {
    const e = new Float32Array(count);
    for (let i = 0; i < count; i++)
      if (g.edge[i] > -2) e[i] = edgeAfter(stage, k, px(i), pz(i));
      else e[i] = g.edge[i];
    edges.push(e);
    yield;
  }
  const h = g.height;

  // Ledges: where a grid line jumps from one level to the other, to a few centimetres.
  const across = new Map<number, Crossing>();
  const probe = (key: number, i: number, dx: number, dz: number) => {
    const j = i + dx + dz * nx;
    if (Math.abs(h[i] - h[j]) < JUMP || Math.max(g.edge[i], g.edge[j]) < -1.5)
      return;
    const x = px(i),
      z = pz(i);
    let lo = 0,
      hi = 1,
      yl = h[i],
      yh = h[j];
    for (let n = 0; n < 7; n++) {
      const m = (lo + hi) / 2,
        y = heightAt(stage, x + dx * m, z + dz * m);
      if (Math.abs(y - yl) < Math.abs(y - yh)) {
        lo = m;
        yl = y;
      } else {
        hi = m;
        yh = y;
      }
    }
    if (Math.abs(yl - yh) < 0.25) return;
    const t = (lo + hi) / 2;
    across.set(key, { x: x + dx * t, z: z + dz * t, a: yl, b: yh, t });
  };
  for (let iz = 0; iz < nz - 1; iz++)
    for (let ix = 0; ix < nx - 1; ix++) {
      const i = iz * nx + ix;
      probe(i * 2, i, 1, 0);
      probe(i * 2 + 1, i, 0, 1);
    }
  yield;

  /** Keys of the crossings round a cell, in the order of its corners 00, 10, 11, 01. */
  const round = (i: number) => [i * 2, (i + 1) * 2 + 1, (i + nx) * 2, i * 2 + 1];
  type Drop = { from: number; to: number };
  const drops: Drop[] = [];
  const level = (c: Crossing) => (c.a + c.b) / 2;
  if (across.size)
    for (let iz = 0; iz < nz - 1; iz++)
      for (let ix = 0; ix < nx - 1; ix++) {
        const i = iz * nx + ix,
          keys = round(i).filter((k) => across.has(k));
        if (keys.length !== 2) continue;
        // The high side is on the left of the way from one crossing to the other.
        const [p, q] = keys.map((k) => across.get(k)!);
        const tx = q.x - p.x,
          tz = q.z - p.z;
        let left = 0;
        for (const c of [i, i + 1, i + nx, i + nx + 1]) {
          const side = tz * (px(c) - p.x) - tx * (pz(c) - p.z);
          left += Math.sign(side) * (h[c] - (level(p) + level(q)) / 2);
        }
        drops.push(
          left > 0
            ? { from: keys[0], to: keys[1] }
            : { from: keys[1], to: keys[0] },
        );
      }

  // Distance to walls: solids, and ledges for the ground at their foot. Then their shadows.
  const wall = new Float32Array(count).fill(FAR),
    shade = new Float32Array(count);
  const around = (
    x: number,
    z: number,
    r: number,
    work: (i: number, x: number, z: number) => void,
  ) => {
    const a = Math.max(0, Math.ceil(x - r - x0)),
      b = Math.min(nx - 1, Math.floor(x + r - x0));
    const c = Math.max(0, Math.ceil(z - r - z0)),
      d = Math.min(nz - 1, Math.floor(z + r - z0));
    for (let iz = c; iz <= d; iz++)
      for (let ix = a; ix <= b; ix++) work(iz * nx + ix, x0 + ix, z0 + iz);
  };
  const flat = Math.hypot(sun.x, sun.z) || 1e-3,
    dx = sun.x / flat,
    dz = sun.z / flat,
    tan = sun.y / flat;
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (const s of stage.solids) {
    around(s.x, s.z, Math.max(s.hx, s.hz) * 1.5 + 6, (i, x, z) => {
      wall[i] = Math.min(wall[i], toSolid(s, x, z));
    });
    const base = heightAt(stage, s.x, s.z),
      c = Math.cos(s.a),
      n = Math.sin(s.a);
    // Half size across the light and along it.
    const half = (ax: number, az: number) =>
      s.shape === "round"
        ? s.hx
        : Math.abs(ax * c + az * n) * s.hx + Math.abs(az * c - ax * n) * s.hz;
    const wide = half(-dz, dx),
      deep = half(dx, dz) * 0.8,
      long = s.h / tan + deep + 2;
    around(s.x - (dx * long) / 2, s.z - (dz * long) / 2, long, (i, x, z) => {
      const ex = s.x - x,
        ez = s.z - z,
        t = ex * dx + ez * dz,
        off = Math.abs(ez * dx - ex * dz);
      if (t < 0) return;
      const under = base + s.h - (h[i] + (t - deep) * tan);
      shade[i] = Math.max(
        shade[i],
        smooth(wide + 0.7, wide - 0.5, off) * smooth(-0.6, 0.9, under),
      );
    });
  }
  for (const d of drops) {
    const p = across.get(d.from)!,
      q = across.get(d.to)!,
      mid = (level(p) + level(q)) / 2,
      tall = Math.abs(p.a - p.b);
    const ex = q.x - p.x,
      ez = q.z - p.z,
      e2 = ex * ex + ez * ez || 1e-6;
    const l = Math.sqrt(e2),
      ox = -ez / l,
      oz = ex / l;
    around((p.x + q.x) / 2, (p.z + q.z) / 2, 6, (i, x, z) => {
      if (h[i] > mid) return;
      const t = Math.max(
        0,
        Math.min(1, ((x - p.x) * ex + (z - p.z) * ez) / e2),
      );
      const far = Math.hypot(x - p.x - ex * t, z - p.z - ez * t);
      wall[i] = Math.min(wall[i], far);
      // A ledge that faces away from the sun throws a shadow of its own.
      const facing = -(ox * dx + oz * dz);
      if (facing > 0.1)
        shade[i] = Math.max(
          shade[i],
          smooth(tall / tan + 0.6, tall / tan - 0.5, far / facing) * 0.9,
        );
    });
  }
  yield;

  // Slopes close to a ledge are ramps that lead up to it. All other slopes are hills.
  const ramp = new Uint8Array(count);
  for (const line of stage.ledges)
    for (let k = 0; k + 1 < line.length; k++) {
      const [ax, az] = line[k],
        [bx, bz] = line[k + 1],
        n = Math.ceil(Math.hypot(bx - ax, bz - az) / 6);
      for (let j = 0; j <= n; j++)
        around(ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n, 34, (i) => (ramp[i] = 1));
    }

  // Slope and bend of the ground, blind to ledges.
  const gx = new Float32Array(count),
    gz = new Float32Array(count),
    crest = new Float32Array(count);
  const step = (i: number, by: number) => {
    const from = by < 0 ? i + by : i;
    return across.has(from * 2 + (Math.abs(by) === 1 ? 0 : 1)) ? NaN : h[i + by] - h[i];
  };
  for (let iz = 2; iz < nz - 2; iz++)
    for (let ix = 2; ix < nx - 2; ix++) {
      const i = iz * nx + ix;
      if (g.edge[i] < -2) continue;
      const e = step(i, 1),
        w = -step(i, -1),
        s = step(i, nx),
        n = -step(i, -nx);
      gx[i] = e === e ? (w === w ? (e + w) / 2 : e) : w === w ? w : 0;
      gz[i] = s === s ? (n === n ? (s + n) / 2 : s) : n === n ? n : 0;
      // A steep hill is smooth: its slope is the same on both sides. A crease is not.
      if (Math.abs(e - w) > CREASE || Math.abs(s - n) > CREASE) gx[i] = gz[i] = 0;
      let bend = 0;
      for (const o of [2, 2 * nx]) {
        const a = h[i + o] - h[i],
          b = h[i - o] - h[i];
        if (Math.abs(a + b) < 1 && Math.abs(a) < 1.3 && Math.abs(b) < 1.3) bend -= a + b;
      }
      crest[i] = Math.max(-1, Math.min(1, bend * 1.6));
    }

  // Hills throw long soft shadows, as if the sun stood low. That shows their height from far away.
  const lean = Math.min(tan, 0.24);
  for (let iz = 2; iz < nz - 2; iz++)
    for (let ix = 2; ix < nx - 2; ix++) {
      const i = iz * nx + ix;
      if (g.edge[i] < -2) continue;
      let over = 0;
      for (const t of [3, 6, 10, 15, 21]) {
        const jx = Math.round(ix + dx * t),
          jz = Math.round(iz + dz * t);
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) break;
        const j = jz * nx + jx;
        if (g.edge[j] < -1) break;
        over = Math.max(over, h[j] - h[i] - t * lean);
      }
      if (over > 0.05) shade[i] = Math.max(shade[i], 0.8 * smooth(0.05, 1.3, over));
    }
  yield;

  // Lanes: which piece passes closest to each cell, and where two of them meet.
  const lanes = createLanes(stage);
  const laneOf = new Int16Array(count).fill(-1),
    laneFar = new Float32Array(count).fill(5.5);
  const meets = new Uint8Array(count);
  const splat = (work: (i: number, id: number, d: number) => void) => {
    for (let id = 0; id < lanes.count; id++) {
      const k = lanes.own[id],
        a = lanes.lanes[k].points[lanes.part[id]],
        b = lanes.lanes[k].points[lanes.part[id] + 1];
      around((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 6.5, (i, x, z) =>
        work(i, id, lanes.piece(k, lanes.part[id], x + 0.5, z + 0.5).d),
      );
    }
  };
  splat((i, id, d) => {
    if (d < laneFar[i]) {
      laneFar[i] = d;
      laneOf[i] = id;
    }
  });
  splat((i, id, d) => {
    const near = laneOf[i];
    if (near < 0 || d > 4.2) return;
    const k = lanes.own[id];
    const gap = Math.abs(lanes.part[id] - lanes.part[near]);
    if (
      k !== lanes.own[near] ||
      Math.min(gap, lanes.lanes[k].closed ? lanes.lanes[k].n - gap : gap) > 9
    )
      meets[i] = 1;
  });
  yield;

  const corner = (i: number): Corner => {
    const c = [px(i), h[i], pz(i), 0, 0, 0, 0, 0, gx[i], gz[i], wall[i], shade[i], crest[i]];
    for (let k = 0; k < 5; k++)
      c[EDGE + k] = Math.min(FAR, (edges[k] ?? edges[0])[i]);
    return c;
  };
  /** The floor of one cell: cut at ledges, at the edge, and where one phase ends. */
  const cut = (i: number): Piece[] => {
    const ids = [i, i + 1, i + nx + 1, i + nx],
      keys = round(i);
    const c = ids.map(corner);
    let parts: Corner[][] = [c];
    const hits = across.size ? keys.map((k) => across.get(k)) : [];
    if (hits.some(Boolean)) {
      // Walk round the cell. A crossing gives one point on each level.
      const walk: Corner[] = [],
        breaks: number[] = [];
      for (let j = 0; j < 4; j++) {
        walk.push(c[j]);
        const hit = hits[j];
        if (!hit) continue;
        // The sides 2 and 3 are walked backwards.
        const back = j > 1,
          t = back ? 1 - hit.t : hit.t;
        const a = mix(c[j], c[(j + 1) % 4], t),
          b = a.slice();
        for (const f of [GX, GZ, WALL, SHADE, CREST]) {
          a[f] = c[j][f];
          b[f] = c[(j + 1) % 4][f];
        }
        a[Y] = back ? hit.b : hit.a;
        b[Y] = back ? hit.a : hit.b;
        walk.push(a);
        breaks.push(walk.length);
        walk.push(b);
      }
      if (breaks.length === 2)
        parts = [
          walk.slice(breaks[0], breaks[1]),
          [...walk.slice(breaks[1]), ...walk.slice(0, breaks[0])],
        ];
      else {
        const m = walk.reduce(
          (s, w) => s.map((v, k) => v + w[k] / walk.length),
          new Array<number>(SIZE).fill(0),
        );
        parts = walk.map((w, k) => [m, w, walk[(k + 1) % walk.length]]);
      }
    }
    const out: Piece[] = [];
    for (let poly of parts) {
      poly = clip(poly, (v) => v[EDGE]);
      for (let k = 1; k <= phases && poly.length > 2; k++) {
        const gone = clip(poly, (v) => -v[EDGE + k]);
        if (gone.length > 2 && area(gone) > 1e-3)
          out.push({ poly: gone, phase: k });
        poly = clip(poly, (v) => v[EDGE + k]);
      }
      if (poly.length > 2) out.push({ poly, phase: 0 });
    }
    return out;
  };

  const sheet = new Sheet();
  const still = [0, 0, 0, 0] as const;
  const laneAt = (cell: number) => (meets[cell] ? -1 : laneOf[cell]);
  const put = (
    c: Corner,
    lane: number,
    border = FAR,
    falls = 0,
    fix: readonly number[] = still,
  ) => {
    // Floor that stays has no line to fall behind. It says there whether a slope is a ramp.
    if (fix === still) falls = ramp[Math.round(c[Z] - z0) * nx + Math.round(c[X] - x0)];
    if (lane < 0) return sheet.add(c, 99, 0, border, falls, fix);
    const at = lanes.near(lane, c[X], c[Z]);
    return sheet.add(c, at.across, at.along, border, falls, fix);
  };
  const fan = (ids: number[]) => {
    for (let k = 1; k + 1 < ids.length; k++)
      sheet.index.push(ids[0], ids[k + 1], ids[k]);
  };

  // Sort the cells: 0 nothing, 1 plain floor that stays, 2 needs cutting, 3 plain floor that falls.
  const kind = new Uint8Array(count);
  for (let iz = 0; iz < nz - 1; iz++)
    for (let ix = 0; ix < nx - 1; ix++) {
      const i = iz * nx + ix,
        ids = [i, i + 1, i + nx, i + nx + 1];
      const on = ids.filter((c) => g.edge[c] > 0).length;
      if (!on) continue;
      let k = on === 4 ? 1 : 2;
      if (across.size && round(i).some((key) => across.has(key))) k = 2;
      for (let p = 1; p <= phases && k !== 2; p++) {
        const left = ids.filter((c) => edges[p][c] > 0).length;
        if (left === 4) continue;
        k = left ? 2 : 3;
        break;
      }
      kind[i] = k;
    }
  yield;

  // Big plain squares where every number runs straight, so flat floor costs few triangles.
  const used = new Uint8Array(count),
    blocks: [cell: number, size: number][] = [],
    taken = new Uint8Array(count);
  const even = (i: number, n: number) => {
    const at = (a: Float32Array, k: number) => a[k];
    const plane = (a: Float32Array, limit: number, ignore = 1e9) => {
      const p = at(a, i),
        q = at(a, i + n),
        r = at(a, i + n * nx),
        s = at(a, i + n * nx + n);
      if (Math.min(p, q, r, s) > ignore) return true;
      for (let v = 0; v <= n; v++)
        for (let u = 0; u <= n; u++) {
          const f = u / n,
            w = v / n;
          const want = (p + (q - p) * f) * (1 - w) + (r + (s - r) * f) * w;
          if (Math.abs(a[i + v * nx + u] - want) > limit) return false;
        }
      return true;
    };
    if (!plane(h, 0.022) || !plane(shade, 0.09) || !plane(wall, 0.12, 5))
      return false;
    if (!plane(g.edge, 0.12, 7)) return false;
    // Lanes: all cells must see the same piece of road.
    let some = false,
      none = false;
    for (let v = 0; v < n; v++)
      for (let u = 0; u < n; u++)
        if (laneAt(i + v * nx + u) < 0) none = true;
        else some = true;
    if (!some) return true;
    if (none) return false;
    const lane = laneAt(i + (n >> 1) * (nx + 1));
    const x = px(i),
      z = pz(i);
    const sum = [0, 0];
    for (const [u, v] of [
      [0, 0],
      [n, 0],
      [0, n],
      [n, n],
    ]) {
      const p = lanes.near(lane, x + u, z + v);
      sum[0] += p.across / 4;
      sum[1] += p.along / 4;
    }
    const m = lanes.near(lane, x + n / 2, z + n / 2);
    return (
      Math.abs(m.across - sum[0]) < 0.07 && Math.abs(m.along - sum[1]) < 0.12
    );
  };
  for (const n of [4, 2, 1]) {
    for (let iz = 0; iz + n < nz; iz += n)
      cells: for (let ix = 0; ix + n < nx; ix += n) {
        const i = iz * nx + ix;
        for (let v = 0; v < n; v++)
          for (let u = 0; u < n; u++)
            if (kind[i + v * nx + u] !== 1 || taken[i + v * nx + u])
              continue cells;
        if (n > 1 && !even(i, n)) continue;
        for (let v = 0; v < n; v++) taken.fill(1, i + v * nx, i + v * nx + n);
        blocks.push([i, n]);
        for (const c of [i, i + n, i + n * nx, i + n * nx + n]) used[c] = 1;
      }
    yield;
  }
  for (let i = 0; i < count; i++)
    if (kind[i] === 2)
      for (const c of [i, i + 1, i + nx, i + nx + 1]) used[c] = 1;
  let work = 0;
  for (const [i, n] of blocks) {
    const lane = laneAt(i + (n >> 1) * (nx + 1));
    // Points of finer neighbours on the border join in, so no gap can open.
    const ring: number[] = [];
    for (let k = 0; k < n; k++) if (!k || used[i + k]) ring.push(i + k);
    for (let k = 0; k < n; k++)
      if (!k || used[i + n + k * nx]) ring.push(i + n + k * nx);
    for (let k = n; k > 0; k--)
      if (k === n || used[i + n * nx + k]) ring.push(i + n * nx + k);
    for (let k = n; k > 0; k--)
      if (k === n || used[i + k * nx]) ring.push(i + k * nx);
    if (ring.length === 4) {
      const v = ring.map((c) => put(corner(c), lane));
      // The short way over a ridge keeps its shape.
      if (Math.abs(h[ring[0]] - h[ring[2]]) <= Math.abs(h[ring[1]] - h[ring[3]]))
        sheet.index.push(v[0], v[2], v[1], v[0], v[3], v[2]);
      else sheet.index.push(v[1], v[0], v[3], v[1], v[3], v[2]);
    } else {
      const m = put(corner(i + (n >> 1) * (nx + 1)), lane),
        v = ring.map((c) => put(corner(c), lane));
      for (let k = 0; k < v.length; k++)
        sheet.index.push(m, v[(k + 1) % v.length], v[k]);
    }
    if (++work % 900 === 0) yield;
  }
  const loose = new Map<number, Piece[]>();
  for (let i = 0; i < count; i++) {
    if (kind[i] !== 2) continue;
    const pieces = cut(i),
      lane = laneAt(i);
    for (const p of pieces)
      if (!p.phase) fan(p.poly.map((c) => put(c, lane)));
    if (pieces.some((p) => p.phase))
      loose.set(
        i,
        pieces.filter((p) => p.phase),
      );
    if (++work % 700 === 0) yield;
  }
  yield;

  // Floor that falls is made of loose shards, like broken stone plates.
  const shards: Shard[] = [];
  if (phases) yield* breakUp();
  function* breakUp(): Generator<void> {
    const S = 3.9,
      rand = random(4117);
    const columns = Math.ceil(nx / S) + 1,
      rows = Math.ceil(nz / S) + 1;
    const site = Array.from({ length: columns * rows }, (_, i) => ({
      x: x0 + ((i % columns) + 0.5 + (rand() - 0.5) * 0.72) * S,
      z: z0 + (Math.floor(i / columns) + 0.5 + (rand() - 0.5) * 0.72) * S,
      seed: rand(),
    }));
    const place = (x: number, z: number) => {
      const u = Math.max(0, Math.min(nx - 1.01, x - x0)),
        v = Math.max(0, Math.min(nz - 1.01, z - z0)),
        i = Math.floor(v) * nx + Math.floor(u);
      const tu = u % 1,
        tv = v % 1;
      return mix(
        mix(corner(i), corner(i + 1), tu),
        mix(corner(i + nx), corner(i + nx + 1), tu),
        tv,
      );
    };
    const phaseOf = (c: Corner) => {
      if (c[EDGE] <= 0) return -1;
      for (let k = 1; k <= phases; k++) if (c[EDGE + k] <= 0) return k;
      return 0;
    };
    for (let r = 0; r < rows; r++)
      for (let q = 0; q < columns; q++) {
        const me = site[r * columns + q];
        const u = Math.floor(me.x - x0),
          v = Math.floor(me.z - z0);
        if (u < 1 || v < 1 || u >= nx - 2 || v >= nz - 2) continue;
        let near = false;
        for (let a = -3; a <= 3 && !near; a++)
          for (let b = -3; b <= 3 && !near; b++) {
            const i = Math.max(0, Math.min(nz - 2, v + a)) * nx +
              Math.max(0, Math.min(nx - 2, u + b));
            near = kind[i] === 3 || loose.has(i);
          }
        if (!near) continue;
        // The cell of all places that are closer to this site than to any other.
        let shape: Point[] = [
          [me.x - S, me.z - S],
          [me.x + S, me.z - S],
          [me.x + S, me.z + S],
          [me.x - S, me.z + S],
        ];
        const planes: [number, number, number][] = [];
        for (let a = -2; a <= 2; a++)
          for (let b = -2; b <= 2; b++) {
            if ((!a && !b) || r + a < 0 || r + a >= rows || q + b < 0 || q + b >= columns)
              continue;
            const o = site[(r + a) * columns + q + b],
              ex = o.x - me.x,
              ez = o.z - me.z,
              l = Math.hypot(ex, ez);
            const w =
              ((o.x + me.x) / 2) * (ex / l) + ((o.z + me.z) / 2) * (ez / l);
            const d = (p: Point) => w - p[0] * (ex / l) - p[1] * (ez / l);
            if (shape.every((p) => d(p) >= 0)) continue;
            planes.push([ex / l, ez / l, w]);
            const next: Point[] = [];
            shape.forEach((p, k) => {
              const n = shape[(k + 1) % shape.length],
                f = d(p),
                t = d(n);
              if (f >= 0) next.push(p);
              if (f >= 0 !== t >= 0)
                next.push([
                  p[0] + ((n[0] - p[0]) * f) / (f - t),
                  p[1] + ((n[1] - p[1]) * f) / (f - t),
                ]);
            });
            shape = next;
          }
        if (shape.length < 3) continue;
        const border = (x: number, z: number) => {
          let d = FAR;
          for (const p of planes) d = Math.min(d, p[2] - x * p[0] - z * p[1]);
          return Math.max(0, d);
        };
        const corners = shape.map((p) => place(p[0], p[1])),
          middle = place(me.x, me.z),
          phase = phaseOf(middle);
        const whole =
          phase > 0 &&
          corners.every(
            (c) =>
              c[EDGE] > 0.6 &&
              c[EDGE + phase] < -0.6 &&
              (phase < 2 || c[EDGE + phase - 1] > 0.6),
          ) &&
          !(across.size && cellsIn(shape).some((i) => round(i).some((k) => across.has(k))));
        const fixOf = (p: number, y: number) =>
          [me.x, me.z, p, packSeed(y, me.seed)] as const;
        const lane = laneAt(v * nx + u);
        const note = (p: number, y: number) =>
          shards.push({
            x: me.x,
            y,
            z: me.z,
            phase: p,
            seed: me.seed,
            outline: tidy(corners, p),
          });
        if (whole) {
          const fix = fixOf(phase, middle[Y]);
          const m = put(middle, lane, border(me.x, me.z), -middle[EDGE + phase], fix);
          const rim: number[] = [];
          corners.forEach((c, k) => {
            const n = corners[(k + 1) % corners.length];
            for (const t of [0, 0.5]) {
              const o = t
                ? place((c[X] + n[X]) / 2, (c[Z] + n[Z]) / 2)
                : c;
              rim.push(put(o, lane, 0, -o[EDGE + phase], fix));
            }
          });
          for (let k = 0; k < rim.length; k++)
            sheet.index.push(m, rim[(k + 1) % rim.length], rim[k]);
          note(phase, middle[Y]);
          continue;
        }
        const heights: number[][] = [];
        for (const i of cellsIn(shape)) {
          const pieces =
            kind[i] === 3
              ? [
                  {
                    poly: [i, i + 1, i + nx + 1, i + nx].map(corner),
                    phase: 0,
                  },
                ]
              : loose.get(i);
          for (const p of pieces ?? []) {
            let poly = p.poly;
            const own = p.phase || phaseOf(poly[0]) || phases;
            for (const [a, b, w] of planes) {
              if (poly.length < 3) break;
              poly = clip(poly, (c) => w - c[X] * a - c[Z] * b);
            }
            if (poly.length < 3 || area(poly) < 1e-3) continue;
            const y = poly[0][Y];
            (heights[own] ??= []).push(y);
            const fix = fixOf(own, heights[own][0]);
            const road = laneAt(i);
            fan(
              poly.map((c) =>
                put(c, road, border(c[X], c[Z]), Math.max(0, -c[EDGE + own]), fix),
              ),
            );
          }
        }
        heights.forEach((list, p) => {
          if (list.length > 2) note(p, list[0]);
        });
        if (++work % 24 === 0) yield;
      }
    function cellsIn(shape: Point[]) {
      const list: number[] = [];
      const xs = shape.map((p) => p[0] - x0),
        zs = shape.map((p) => p[1] - z0);
      for (
        let b = Math.max(0, Math.floor(Math.min(...zs)));
        b <= Math.min(nz - 2, Math.floor(Math.max(...zs)));
        b++
      )
        for (
          let a = Math.max(0, Math.floor(Math.min(...xs)));
          a <= Math.min(nx - 2, Math.floor(Math.max(...xs)));
          a++
        )
          list.push(b * nx + a);
      return list;
    }
    /** The outline of a loose block, pulled in to where its floor really is. */
    function tidy(corners: Corner[], p: number) {
      let poly = clip(corners, (c) => c[EDGE]);
      if (poly.length > 2) poly = clip(poly, (c) => -c[EDGE + p]);
      if (poly.length > 2 && p > 1) poly = clip(poly, (c) => c[EDGE + p - 1]);
      return poly.map((c): [number, number, number] => [c[X], c[Y], c[Z]]);
    }
  }
  yield;

  const edgeLines: Line[] = [];
  for (let k = 0; k <= phases; k++) {
    for (const o of k ? outlinesAfter(stage, k) : stage.outlines)
      edgeLines.push(...trace(o, k));
    yield;
  }
  /** The parts of an outline that are new after `k` collapses, cut where another phase begins. */
  function trace(o: Outline, k: number): Line[] {
    const p = o.points,
      n = p.length;
    const inside = p.map((a, i): Point => {
      const l = p[(i + n - 1) % n],
        r = p[(i + 1) % n],
        tx = r[0] - l[0],
        tz = r[1] - l[1],
        d = Math.hypot(tx, tz) || 1;
      return [a[0] + (tz / d) * 0.45, a[1] - (tx / d) * 0.45];
    });
    const code = p.map((a, i) => {
      if (k && edgeAfter(stage, k - 1, a[0], a[1]) < 0.35) return -1;
      const [x, z] = inside[i];
      for (let q = k + 1; q <= phases; q++)
        if (edgeAfter(stage, q, x, z) <= 0) return q;
      return 0;
    });
    const y = inside.map(([x, z]) => heightAt(stage, x, z));
    /** Between point i and the next the line goes on without a step. */
    const on = p.map(
      (_, i) =>
        code[i] === code[(i + 1) % n] &&
        Math.abs(y[i] - y[(i + 1) % n]) < 0.5,
    );
    const start = on.indexOf(false);
    if (start < 0)
      return code[0] < 0 ? [] : [toLine(p, y, y, true, o.kind === "pit", k, code[0])];
    const out: Line[] = [];
    let run: number[] = [];
    for (let c = 1; c <= n; c++) {
      const i = (start + c) % n;
      run.push(i);
      if (on[i] && c < n) continue;
      if (code[i] >= 0 && run.length > 1) {
        // Reach over to the next part, so no gap shows.
        const points = run.map((j) => p[j]),
          ys = run.map((j) => y[j]);
        points.push(p[(i + 1) % n]);
        ys.push(y[i]);
        out.push(toLine(points, ys, ys, false, o.kind === "pit", k, code[i]));
      }
      run = [];
    }
    return out;
  }

  // Ledges: join the short drops of the cells into long lines.
  const ledgeLines: Line[] = [];
  {
    const next = new Map(drops.map((d) => [d.from, d.to])),
      ends = new Set(drops.map((d) => d.to));
    const follow = (from: number) => {
      const keys = [from];
      let to = next.get(from);
      next.delete(from);
      while (to !== undefined) {
        keys.push(to);
        const after = next.get(to);
        next.delete(to);
        if (to === from) break;
        to = after;
      }
      const all = keys.map((c) => across.get(c)!);
      // Only where there is floor on both sides.
      let run: Crossing[] = [];
      let phase = -1;
      const flush = () => {
        if (run.length > 1)
          ledgeLines.push(
            toLine(
              run.map((c): Point => [c.x, c.z]),
              run.map((c) => Math.max(c.a, c.b)),
              run.map((c) => Math.min(c.a, c.b)),
              false,
              false,
              0,
              Math.max(0, phase),
            ),
          );
        run = [];
      };
      all.forEach((c, i) => {
        const q = all[Math.min(all.length - 1, i + 1)],
          p = all[Math.max(0, i - 1)],
          tx = q.x - p.x,
          tz = q.z - p.z,
          l = Math.hypot(tx, tz) || 1;
        const ix = c.x + (tz / l) * 0.8,
          iz = c.z - (tx / l) * 0.8;
        let own = edgeAfter(stage, 0, c.x, c.z) > 0.1 ? 0 : -1;
        if (!own)
          for (let k = 1; k <= phases; k++)
            if (edgeAfter(stage, k, ix, iz) <= 0) {
              own = k;
              break;
            }
        if (own !== phase) {
          if (own >= 0 && phase >= 0) run.push(c);
          flush();
          phase = own;
        }
        if (own >= 0) run.push(c);
      });
      flush();
    };
    for (const d of drops) if (!ends.has(d.from) && next.has(d.from)) follow(d.from);
    for (const d of drops) if (next.has(d.from)) follow(d.from);
  }

  // Signs: first the hill tops and hollows, then the widest open places.
  const spots: Land["spots"] = [];
  {
    const list: { x: number; z: number; room: number; score: number }[] = [];
    for (let iz = 4; iz < nz - 4; iz += 2)
      for (let ix = 4; ix < nx - 4; ix += 2) {
        const i = iz * nx + ix,
          room = Math.min(g.edge[i], wall[i], (edges[phases] ?? g.edge)[i]);
        if (room < 5) continue;
        const top =
          Math.abs(gx[i]) + Math.abs(gz[i]) < 0.03 && Math.abs(crest[i]) > 0.05;
        // A sign lies on level floor or right on top. Half on a slope it would look broken.
        const r = Math.round(Math.min(6.5, room * 0.75)),
          round = Array.from({ length: 32 }, (_, k) => {
            const a = (k / 16) * Math.PI,
              q = k % 2 ? r : r * 0.6;
            return h[i + Math.round(Math.sin(a) * q) + Math.round(Math.cos(a) * q) * nx] - h[i];
          });
        if (!top && Math.max(...round.map(Math.abs)) > 0.05) continue;
        list.push({
          x: px(i),
          z: pz(i),
          room,
          score: room + (top ? 6 : 0) + (meets[i] ? 3 : 0),
        });
      }
    list.sort((a, b) => b.score - a.score);
    for (const s of list) {
      if (spots.length === 4) break;
      if (spots.every((o) => Math.hypot(o[0] - s.x, o[1] - s.z) > 26))
        spots.push([s.x, s.z, Math.min(6.5, s.room * 0.75), Math.atan2(s.x, -s.z)]);
    }
  }
  let low = 1e9,
    high = -1e9;
  for (let i = 0; i < count; i++)
    if (g.edge[i] > 0) {
      low = Math.min(low, h[i]);
      high = Math.max(high, h[i]);
    }
  yield;
  return {
    stage,
    floor: sheet.geometry(),
    edges: edgeLines,
    ledges: ledgeLines,
    shards,
    spots,
    low,
    high,
    phases,
  };
}

/** Drops points on straight parts, then measures the line and its outward directions. */
function toLine(
  points: Point[],
  high: number[],
  low: number[],
  closed: boolean,
  pit: boolean,
  born: number,
  dies: number,
): Line {
  const n = points.length,
    keep: number[] = [0];
  const bent = (a: number, b: number) => {
    const p = points[a],
      q = points[b % n],
      ex = q[0] - p[0],
      ez = q[1] - p[1],
      l = Math.hypot(ex, ez) || 1e-6;
    for (let i = a + 1; i < b; i++) {
      const o = points[i];
      if (Math.abs((o[0] - p[0]) * ez - (o[1] - p[1]) * ex) / l > 0.035)
        return true;
      const t = (i - a) / (b - a);
      if (Math.abs(high[a] + (high[b % n] - high[a]) * t - high[i]) > 0.03)
        return true;
    }
    return l > 4.2;
  };
  const last = closed ? n : n - 1;
  for (let a = 0; a < last; ) {
    let b = a + 1;
    while (b < last && !bent(a, b + 1)) b++;
    if (b < n) keep.push(b);
    a = b;
  }
  const x = keep.map((i) => points[i][0]),
    z = keep.map((i) => points[i][1]),
    m = keep.length;
  const s = [0],
    ox: number[] = [],
    oz: number[] = [];
  for (let i = 0; i < (closed ? m : m - 1); i++)
    s.push(s[i] + Math.hypot(x[(i + 1) % m] - x[i], z[(i + 1) % m] - z[i]));
  const dir = (i: number, j: number) => {
    const l = Math.hypot(x[j] - x[i], z[j] - z[i]) || 1;
    return [-(z[j] - z[i]) / l, (x[j] - x[i]) / l];
  };
  for (let i = 0; i < m; i++) {
    const before = closed || i ? dir((i + m - 1) % m, i) : null,
      after = closed || i < m - 1 ? dir(i, (i + 1) % m) : null;
    const a = before ?? after!,
      b = after ?? before!;
    let ux = a[0] + b[0],
      uz = a[1] + b[1];
    const l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    const k = 1 / Math.max(0.6, ux * a[0] + uz * a[1]);
    ox.push(ux * k);
    oz.push(uz * k);
  }
  return {
    closed,
    pit,
    x,
    z,
    y: keep.map((i) => high[i]),
    low: keep.map((i) => low[i]),
    s,
    ox,
    oz,
    length: s[s.length - 1],
    born,
    dies,
  };
}
