import * as T from "three";
import { FLAG, PART_COUNT, SLOT } from "./slots";
import type { Slot } from "./slots";

export type V3 = [number, number, number];
/** One cross-section of a lofted body, looking along Z. */
export type Section = {
  z: number;
  /** Half width at the belt line. */
  w: number;
  bottom: number;
  top: number;
  /** Height of the widest line, 0 to 1. */
  belt?: number;
  /** Squareness of the upper and lower half. 2 is round, 6 is boxy. */
  up?: number;
  down?: number;
  /** Width at the very top compared with the belt. */
  tuck?: number;
  x?: number;
};
type Full = Required<Section>;
export type Body = {
  /** Height of the upper surface. */
  top(x: number, z: number): number;
  /** Half width at a height. */
  side(y: number, z: number): number;
};
type ProfilePoint = [radius: number, along: number, slot?: Slot];
export type Outline = (u: number) => { x: number; z: number; nx: number; nz: number };

const FIELDS = ["w", "bottom", "top", "belt", "up", "down", "tuck", "x"] as const;
const sgnPow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

/** Smooth interpolation that never overshoots, so a body has no accidental bumps. */
function ease(xs: number[], ys: number[], x: number) {
  const n = xs.length;
  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;
  const slope = (k: number) => (ys[k + 1] - ys[k]) / (xs[k + 1] - xs[k]);
  const tangent = (k: number) => {
    if (k === 0) return slope(0);
    if (k === n - 1) return slope(n - 2);
    const a = slope(k - 1),
      b = slope(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = xs[i + 1] - xs[i],
    t = Math.min(1, Math.max(0, (x - xs[i]) / h)),
    t2 = t * t,
    t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * ys[i] +
    (t3 - 2 * t2 + t) * h * tangent(i) +
    (3 * t2 - 2 * t3) * ys[i + 1] +
    (t3 - t2) * h * tangent(i + 1)
  );
}

/** A closed rounded outline seen from above, for bumpers. u runs 0 to 1 clockwise from the nose. */
export function outline(
  halfWidth: number,
  halfLength: number,
  power: number,
  noseTaper = 0,
  tailTaper = 0,
): Outline {
  const at = (u: number) => {
    const a = u * Math.PI * 2;
    const z = -halfLength * sgnPow(Math.cos(a), 2 / power);
    const f = z / halfLength;
    const x =
      halfWidth *
      sgnPow(Math.sin(a), 2 / power) *
      (1 - (f < 0 ? noseTaper : tailTaper) * f * f);
    return [x, z];
  };
  return (u) => {
    const [x, z] = at(u),
      [x0, z0] = at(u - 0.002),
      [x1, z1] = at(u + 0.002);
    const dx = x1 - x0,
      dz = z1 - z0,
      l = Math.hypot(dx, dz) || 1;
    return { x, z, nx: -dz / l, nz: dx / l };
  };
}

/** Collects smooth, bevelled, attribute-tagged geometry for one vehicle. */
export class Kit {
  readonly pivots = Array.from({ length: PART_COUNT }, () => new T.Vector4());
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly tags: number[] = [];
  private readonly indices: number[] = [];
  private matrix = new T.Matrix4();
  private part = 0;
  private flags = 0;
  private shade = 1;
  private readonly p = new T.Vector3();
  private readonly n = new T.Vector3();

  /** detail: 0 far, 1 near, 2 garage hero. */
  constructor(readonly detail: 0 | 1 | 2) {}

  /** Segment count for this detail level. `n` is the count for a near car. */
  seg(n: number, min = 4) {
    return Math.max(min, Math.round(n * [0.35, 1, 1.9][this.detail]));
  }

  // ---- Scopes ----

  at(x: number, y: number, z: number, draw: () => void, rx = 0, ry = 0, rz = 0) {
    const before = this.matrix;
    this.matrix = before
      .clone()
      .multiply(
        new T.Matrix4().compose(
          new T.Vector3(x, y, z),
          new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, "YXZ")),
          new T.Vector3(1, 1, 1),
        ),
      );
    draw();
    this.matrix = before;
  }
  /** Draws the right side, then its mirror image. `side` is 1 or -1 for choices such as part ids. */
  both(draw: (side: 1 | -1) => void) {
    draw(1);
    const before = this.matrix;
    this.matrix = before.clone().scale(new T.Vector3(-1, 1, 1));
    draw(-1);
    this.matrix = before;
  }
  /** Everything drawn inside belongs to a moving part. The pivot is given in the current space. */
  moving(part: number, pivot: V3, draw: () => void, w = 0) {
    const before = this.part;
    this.part = part;
    this.p.set(...pivot).applyMatrix4(this.matrix);
    this.pivots[part].set(this.p.x, this.p.y, this.p.z, w);
    draw();
    this.part = before;
  }
  flag(name: keyof typeof FLAG, draw: () => void) {
    const before = this.flags;
    this.flags |= FLAG[name];
    draw();
    this.flags = before;
  }
  tone(shade: number, draw: () => void) {
    const before = this.shade;
    this.shade *= shade;
    draw();
    this.shade = before;
  }

  // ---- Raw patches ----

  private vertex(slot: Slot, x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, v = 0) {
    this.p.set(x, y, z).applyMatrix4(this.matrix);
    this.n.set(nx, ny, nz).transformDirection(this.matrix);
    this.positions.push(this.p.x, this.p.y, this.p.z);
    this.normals.push(this.n.x, this.n.y, this.n.z);
    this.uvs.push(u, v);
    this.tags.push(SLOT[slot], this.part, this.flags, this.shade);
    return this.positions.length / 3 - 1;
  }
  private triangle(a: number, b: number, c: number) {
    if (this.matrix.determinant() < 0) this.indices.push(a, c, b);
    else this.indices.push(a, b, c);
  }

  /**
   * A smooth sheet through a table of points. Normals are weighted by face size, so large panels stay
   * flat and small bevels carry the highlight. Two equal neighbouring rows or columns make a hard edge.
   */
  patch(
    slot: Slot,
    rows: V3[][],
    o: { closed?: boolean; flip?: boolean; uv?: [number, number, number, number] } = {},
  ) {
    const nu = rows.length,
      nv = rows[0].length;
    const normal = new Float32Array(nu * nv * 3);
    const quads: [number, number, number, number][] = [];
    const centre: V3 = [0, 0, 0];
    for (const row of rows)
      for (const q of row) for (let k = 0; k < 3; k++) centre[k] += q[k] / (nu * nv);
    let outward = 0;
    for (let i = 0; i < nu - 1; i++)
      for (let j = 0; j < nv - 1; j++) {
        const a = rows[i][j],
          b = rows[i][j + 1],
          c = rows[i + 1][j + 1],
          d = rows[i + 1][j];
        const ux = c[0] - a[0],
          uy = c[1] - a[1],
          uz = c[2] - a[2],
          vx = d[0] - b[0],
          vy = d[1] - b[1],
          vz = d[2] - b[2];
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        if (nx * nx + ny * ny + nz * nz < 1e-14) continue;
        outward +=
          nx * (a[0] + c[0] - 2 * centre[0]) +
          ny * (a[1] + c[1] - 2 * centre[1]) +
          nz * (a[2] + c[2] - 2 * centre[2]);
        for (const [r, s] of [
          [i, j],
          [i, j + 1],
          [i + 1, j + 1],
          [i + 1, j],
        ]) {
          const k = (r * nv + s) * 3;
          normal[k] += nx;
          normal[k + 1] += ny;
          normal[k + 2] += nz;
        }
        quads.push([i * nv + j, i * nv + j + 1, (i + 1) * nv + j + 1, (i + 1) * nv + j]);
      }
    const share = (list: number[]) => {
      for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (const q of list) sum += normal[q * 3 + k];
        for (const q of list) normal[q * 3 + k] = sum;
      }
    };
    if (o.closed) for (let i = 0; i < nu; i++) share([i * nv, i * nv + nv - 1]);
    for (const i of [0, nu - 1]) {
      const [a, b] = [rows[i][0], rows[i][nv >> 1]];
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6)
        share(Array.from({ length: nv }, (_, j) => i * nv + j));
    }
    const sign = outward < 0 !== !!o.flip ? -1 : 1;
    const ids: number[] = [];
    const [u0, v0, u1, v1] = o.uv ?? [0, 0, 0, 0];
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const k = (i * nv + j) * 3,
          l = Math.hypot(normal[k], normal[k + 1], normal[k + 2]) || 1;
        const q = rows[i][j];
        ids.push(
          this.vertex(
            slot, q[0], q[1], q[2],
            (sign * normal[k]) / l, (sign * normal[k + 1]) / l, (sign * normal[k + 2]) / l,
            u0 + ((u1 - u0) * j) / (nv - 1), v0 + ((v1 - v0) * i) / (nu - 1),
          ),
        );
      }
    const same = (a: number, b: number) => {
      const p = this.positions, x = ids[a] * 3, y = ids[b] * 3;
      return Math.abs(p[x] - p[y]) + Math.abs(p[x + 1] - p[y + 1]) + Math.abs(p[x + 2] - p[y + 2]) < 1e-5;
    };
    for (const [a, b, c, d] of quads) {
      const tri = (x: number, y: number, z: number) => {
        if (same(x, y) || same(y, z) || same(x, z)) return;
        if (sign > 0) this.triangle(ids[x], ids[y], ids[z]);
        else this.triangle(ids[x], ids[z], ids[y]);
      };
      tri(a, b, c);
      tri(a, c, d);
    }
  }

  // ---- Solids ----

  /** Flat panels through a table of points, like a folded-paper hull. Every quad has its own hard edge. */
  facets(slot: Slot, rows: V3[][], closed = true) {
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < rows[0].length - (closed ? 0 : 1); j++) {
        const j1 = (j + 1) % rows[0].length;
        const [a, b, c, d] = [rows[i][j], rows[i][j1], rows[i + 1][j1], rows[i + 1][j]];
        const p = new T.Vector3(...c).sub(new T.Vector3(...a)),
          q = new T.Vector3(...d).sub(new T.Vector3(...b));
        const n = p.cross(q);
        if (n.lengthSq() < 1e-12) continue;
        n.normalize();
        // Outwards means away from the middle line of the hull.
        const mid = rows[i].reduce((t, r) => t + r[1], 0) / rows[i].length;
        const out = n.x * (a[0] + b[0] + c[0] + d[0]) + n.y * ((a[1] + b[1] + c[1] + d[1]) - 4 * mid) + n.z * 0.001;
        const f = out < 0 ? -1 : 1;
        const v = [a, b, c, d].map((r) => this.vertex(slot, ...r, n.x * f, n.y * f, n.z * f));
        const tri = (x: number, y: number, z: number) => (f > 0 ? this.triangle(v[x], v[y], v[z]) : this.triangle(v[x], v[z], v[y]));
        tri(0, 1, 2);
        tri(0, 2, 3);
      }
  }

  /** A smooth hull through cross-sections, with rounded ends. */
  loft(slot: Slot, sections: Section[], o: { rows?: number; around?: number; cap?: number; capTail?: number; open?: boolean } = {}): Body {
    const full = sections.map<Full>((s) => ({
      belt: 0.45, up: 3.4, down: 3, tuck: 0.86, x: 0, ...s,
    }));
    const zs = full.map((s) => s.z);
    const at = (z: number) => {
      const s = { z } as Full;
      for (const k of FIELDS) s[k] = ease(zs, full.map((f) => f[k]), z);
      return s;
    };
    const around = this.seg(o.around ?? 28, this.detail === 0 ? 10 : 12);
    const count = this.seg(o.rows ?? 16, this.detail === 0 ? 4 : 5);
    const ring = (s: Full, inset: number, z: number): V3[] => {
      const row: V3[] = [];
      const w = Math.max(1e-4, s.w - inset),
        belt = s.bottom + (s.top - s.bottom) * s.belt,
        h = Math.max(1e-4, s.top - belt - inset),
        d = Math.max(1e-4, belt - s.bottom - inset);
      for (let j = 0; j <= around; j++) {
        const a = (j / around) * Math.PI * 2 - Math.PI / 2;
        const sin = Math.sin(a),
          cos = Math.cos(a);
        const e = 2 / (sin > 0 ? s.up : s.down);
        const y = sgnPow(sin, e) * (sin > 0 ? h : d);
        const x = sgnPow(cos, e) * w * (sin > 0 ? 1 - (1 - s.tuck) * (y / h) ** 1.4 : 1);
        row.push([s.x + x, belt + y, z]);
      }
      return row;
    };
    const rows: V3[][] = [];
    const first = full[0],
      last = full[full.length - 1];
    const capRows = this.detail === 0 ? 2 : 4;
    const cap = (s: Full, r: number, dir: number) => {
      const list: V3[][] = [];
      const belt = s.bottom + (s.top - s.bottom) * s.belt;
      list.push(Array.from({ length: around + 1 }, (): V3 => [s.x, belt, s.z + dir * r]));
      for (let i = capRows; i >= 1; i--) {
        const a = ((i / capRows) * Math.PI) / 2;
        list.push(ring(s, r * (1 - Math.cos(a)), s.z + dir * r * Math.sin(a)));
      }
      return list;
    };
    if (!o.open) rows.push(...cap(first, o.cap ?? 0.08, -1));
    for (let i = 0; i <= count; i++) {
      const z = first.z + ((last.z - first.z) * i) / count;
      rows.push(ring(at(z), 0, z));
    }
    if (!o.open) rows.push(...cap(last, o.capTail ?? o.cap ?? 0.08, 1).reverse());
    this.patch(slot, rows, { closed: true });
    const clampZ = (z: number) => Math.min(last.z, Math.max(first.z, z));
    return {
      top(x, z) {
        const s = at(clampZ(z)),
          belt = s.bottom + (s.top - s.bottom) * s.belt,
          h = s.top - belt;
        let lo = 0,
          hi = 1;
        for (let i = 0; i < 18; i++) {
          const y = (lo + hi) / 2;
          const reach = s.w * (1 - y ** s.up) ** (1 / s.up) * (1 - (1 - s.tuck) * y ** 1.4);
          if (reach > Math.abs(x - s.x)) lo = y;
          else hi = y;
        }
        return belt + lo * h;
      },
      side(y, z) {
        const s = at(clampZ(z)),
          belt = s.bottom + (s.top - s.bottom) * s.belt;
        const f = Math.min(1, y > belt ? (y - belt) / (s.top - belt) : (belt - y) / (belt - s.bottom));
        const e = y > belt ? s.up : s.down;
        return s.w * (1 - f ** e) ** (1 / e) * (y > belt ? 1 - (1 - s.tuck) * f ** 1.4 : 1);
      },
    };
  }

  /** Spins a profile around an axis through the current origin. Points may switch the slot. */
  lathe(
    slot: Slot, axis: "x" | "y" | "z", profile: ProfilePoint[], segments = 24,
    o: { sx?: number; sy?: number; from?: number; to?: number; flip?: boolean; ripple?: (angle: number, along: number) => number } = {},
  ) {
    const n = this.seg(segments, 8),
      from = o.from ?? 0,
      to = o.to ?? Math.PI * 2;
    let run: ProfilePoint[] = [];
    let current = profile[0][2] ?? slot;
    const flush = () => {
      if (run.length > 1) {
        const rows = run.map(([r, a]) =>
          Array.from({ length: n + 1 }, (_, j): V3 => {
            const t = from + ((to - from) * j) / n;
            const q = r * (o.ripple?.(t, a) ?? 1);
            const c = Math.cos(t) * q * (o.sx ?? 1),
              s = Math.sin(t) * q * (o.sy ?? 1);
            return axis === "x" ? [a, c, s] : axis === "y" ? [c, a, s] : [c, s, a];
          }),
        );
        this.patch(current, rows, { closed: to - from > 6.28, flip: o.flip });
      }
    };
    for (const q of profile) {
      run.push(q);
      if (q[2] && q[2] !== current) {
        flush();
        run = [q];
        current = q[2];
      }
    }
    flush();
  }

  /** A box with soft edges: 44 triangles, normals that keep the faces flat. Far cars get plain boxes. */
  box(slot: Slot, w: number, h: number, d: number, bevel = 0.03, taper: [number, number] = [1, 1], plain = false) {
    if (this.detail === 0) {
      // Bolts and slats are smaller than a pixel from far away.
      const size = [w, h, d].sort((a, b) => a - b);
      if (size[1] * size[2] < 0.012) return;
      plain = true;
    }
    const b = plain ? 0 : Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
    const size: V3 = [w / 2, h / 2, d / 2];
    const place = (q: V3): V3 => {
      const f = (q[1] / h + 0.5) as number;
      return [q[0] * (1 + (taper[0] - 1) * f), q[1], q[2] * (1 + (taper[1] - 1) * f)];
    };
    const id = new Map<string, number>();
    const corner = (axis: number, s: V3) => {
      const key = axis + "," + s;
      let v = id.get(key);
      if (v === undefined) {
        const q = place([0, 1, 2].map((k) => s[k] * (size[k] - (k === axis ? 0 : b))) as V3);
        const n: V3 = [0, 1, 2].map((k) => s[k] * (k === axis ? 1 : 0.12)) as V3;
        v = this.vertex(slot, ...q, ...n);
        id.set(key, v);
      }
      return v;
    };
    const face = (ids: number[], out: V3) => {
      const q = (i: number) => new T.Vector3().fromArray(this.positions, ids[i] * 3);
      const a = q(0),
        n = q(1).sub(a).cross(q(2).sub(a));
      const flip = n.dot(new T.Vector3(...out).transformDirection(this.matrix)) < 0;
      for (let i = 2; i < ids.length; i++)
        if (flip) this.indices.push(ids[0], ids[i], ids[i - 1]);
        else this.indices.push(ids[0], ids[i - 1], ids[i]);
    };
    const signs = [-1, 1];
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const s of signs) {
        const at = (a: number, c: number) => {
          const q: V3 = [0, 0, 0];
          q[axis] = s; q[u] = a; q[v] = c;
          return q;
        };
        const out: V3 = [0, 0, 0];
        out[axis] = s;
        face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => corner(axis, at(a, c))), out);
        for (const e of signs) {
          if (plain) break;
          // The bevel between this face and the next axis.
          const edge: V3 = [0, 0, 0];
          edge[axis] = s; edge[u] = e;
          face([corner(axis, at(e, -1)), corner(axis, at(e, 1)), corner(u, at(e, 1)), corner(u, at(e, -1))], edge);
        }
      }
    }
    if (!plain) for (const x of signs) for (const y of signs) for (const z of signs) {
      const s: V3 = [x, y, z];
      face([corner(0, s), corner(1, s), corner(2, s)], s);
    }
  }
  /** Shorthand for a placed box. */
  block(slot: Slot, c: V3, s: V3, bevel = 0.03, r: V3 = [0, 0, 0], taper: [number, number] = [1, 1]) {
    this.at(...c, () => this.box(slot, ...s, bevel, taper), ...r);
  }

  /** A round pipe along a path. radius may change from start to end. */
  tube(slot: Slot, path: V3[], radius: number | ((t: number) => number), around = 8, o: { closed?: boolean; smooth?: number } = {}) {
    const curve = new T.CatmullRomCurve3(path.map((q) => new T.Vector3(...q)), o.closed, "centripetal");
    const steps = this.seg(o.smooth ?? path.length * 3, path.length);
    const frames = curve.computeFrenetFrames(steps, o.closed);
    const n = this.seg(around, 5);
    const rows: V3[][] = [];
    const r = (t: number) => (typeof radius === "number" ? radius : radius(t));
    const ring = (i: number, scale: number) => {
      const c = curve.getPointAt(i / steps),
        a = frames.normals[i],
        b = frames.binormals[i];
      return Array.from({ length: n + 1 }, (_, j): V3 => {
        const t = (j / n) * Math.PI * 2,
          x = Math.cos(t) * r(i / steps) * scale,
          y = Math.sin(t) * r(i / steps) * scale;
        return [c.x + a.x * x + b.x * y, c.y + a.y * x + b.y * y, c.z + a.z * x + b.z * y];
      });
    };
    if (!o.closed) rows.push(ring(0, 0), ring(0, 0.8));
    for (let i = 0; i <= steps; i++) rows.push(ring(i, 1));
    if (!o.closed) rows.push(ring(steps, 0.8), ring(steps, 0));
    this.patch(slot, rows, { closed: true });
  }

  /** Sweeps a profile of [outward, height] points along a plan outline. */
  band(slot: Slot, path: Outline, profile: [number, number][], from = 0, to = 1, steps = 48, o: { closedProfile?: boolean; ends?: boolean } = {}) {
    const n = this.seg(steps, 8);
    const points = o.closedProfile ? [...profile, profile[0]] : profile;
    const rows: V3[][] = [];
    const mid = profile.reduce((s, q) => [s[0] + q[0] / profile.length, s[1] + q[1] / profile.length], [0, 0]);
    const ring = (u: number, scale: number) => {
      const c = path(u);
      return points.map(([out, y]): V3 => {
        const q = mid[0] + (out - mid[0]) * scale;
        return [c.x + c.nx * q, mid[1] + (y - mid[1]) * scale, c.z + c.nz * q];
      });
    };
    const whole = Math.abs(to - from) >= 0.999;
    if (o.ends && !whole) rows.push(ring(from, 0), ring(from, 0.75));
    for (let i = 0; i <= n; i++) rows.push(ring(from + ((to - from) * i) / n, 1));
    if (o.ends && !whole) rows.push(ring(to, 0.75), ring(to, 0));
    const columns = rows[0].map((_, j) => rows.map((r) => r[j]));
    if (whole) this.patch(slot, columns, { closed: true });
    else this.patch(slot, rows, { closed: o.closedProfile });
  }

  /** A wing, fin or blade: an aerofoil stretched through sections from root to tip. */
  fin(slot: Slot, sections: { lead: V3; trail: V3; thick: number }[], o: { rows?: number } = {}) {
    const chord = this.detail === 0 ? [0, 0.12, 0.6, 1] : [0, 0.03, 0.14, 0.4, 0.8, 1];
    const shape = (c: number) => (c === 0 || c === 1 ? 0.12 : Math.min(1, Math.sqrt(c / 0.3)) * (c > 0.4 ? 1 - ((c - 0.4) / 0.6) * 0.6 : 1));
    const v = sections.map((s) => ({ l: new T.Vector3(...s.lead), t: new T.Vector3(...s.trail), h: s.thick }));
    const span = v[v.length - 1].l.clone().add(v[v.length - 1].t).sub(v[0].l).sub(v[0].t);
    const up = v[0].t.clone().sub(v[0].l).cross(span).normalize();
    const n = this.seg(o.rows ?? sections.length * 2 - 1, sections.length - 1);
    const ks = v.map((_, i) => i / (v.length - 1));
    const get = (f: (s: (typeof v)[0]) => number, t: number) => ease(ks, v.map(f), t);
    const ring = (t: number, scale: number): V3[] => {
      const l = new T.Vector3(get((s) => s.l.x, t), get((s) => s.l.y, t), get((s) => s.l.z, t)),
        e = new T.Vector3(get((s) => s.t.x, t), get((s) => s.t.y, t), get((s) => s.t.z, t)),
        h = (get((s) => s.h, t) / 2) * scale;
      const list: V3[] = [];
      const add = (c: number, side: number) => {
        const cc = 0.5 + (c - 0.5) * (0.6 + 0.4 * scale);
        const q = l.clone().lerp(e, cc).addScaledVector(up, side * h * shape(c));
        list.push([q.x, q.y, q.z]);
      };
      for (const c of chord) add(c, 1);
      for (const c of [...chord].reverse()) add(c, -1);
      list.push(list[0]);
      return list;
    };
    const rows = [ring(0, 0), ring(0, 1)];
    for (let i = 1; i <= n; i++) rows.push(ring(i / n, 1));
    rows.push(ring(1, 0));
    this.patch(slot, rows, { closed: true });
  }

  /** A curved mudguard over a wheel at the current origin. The profile is [across, radius]. */
  guard(slot: Slot, profile: [number, number][], from: number, to: number, o: { stretch?: number; drop?: number } = {}) {
    const n = this.seg(18, 7);
    const rows: V3[][] = [];
    const ring = (a: number, scale: number) =>
      profile.map(([x, r]): V3 => {
        // Angle 0 points forward, 90 degrees up. The rear flows out into the body.
        const back = Math.max(0, -Math.cos(a));
        const q = r * scale;
        return [x, Math.sin(a) * q - (o.drop ?? 0) * back * back, -Math.cos(a) * q * (1 + (o.stretch ?? 0) * back)];
      });
    for (let i = 0; i <= n; i++) rows.push(ring(from + ((to - from) * i) / n, 1));
    this.patch(slot, rows);
  }

  /** A sticker that follows a surface. uv is a tile of the atlas. */
  sticker(slot: Slot, uv: [number, number, number, number], surface: (s: number, t: number) => V3, cells = 4) {
    const n = this.detail === 0 ? 2 : cells;
    const rows = Array.from({ length: n + 1 }, (_, i) =>
      Array.from({ length: n + 1 }, (_, j) => surface(j / n, i / n)),
    );
    this.patch(slot, rows, { uv });
  }

  // ---- Finish ----

  /** Soft occlusion from a coarse volume of the car itself: creases, arches and the cockpit go dark. */
  private occlusion() {
    const cell = 0.1,
      nx = 34, ny = 26, nz = 44,
      ox = -1.7, oy = -0.1, oz = -2.2;
    const solid = new Uint8Array(nx * ny * nz);
    const { positions: p, normals: n, indices: t, tags } = this;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
      const size = Math.max(
        Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]),
        Math.hypot(p[a] - p[c], p[a + 1] - p[c + 1], p[a + 2] - p[c + 2]),
      );
      const steps = Math.min(24, Math.ceil(size / 0.09));
      for (let u = 0; u <= steps; u++)
        for (let v = 0; v <= steps - u; v++) {
          const f = u / steps, g = v / steps, h = 1 - f - g;
          const x = ((p[a] * h + p[b] * f + p[c] * g - ox) / cell) | 0,
            y = ((p[a + 1] * h + p[b + 1] * f + p[c + 1] * g - oy) / cell) | 0,
            z = ((p[a + 2] * h + p[b + 2] * f + p[c + 2] * g - oz) / cell) | 0;
          if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) solid[(z * ny + y) * nx + x] = 1;
        }
    }
    const directions: V3[] = [];
    for (let i = 0; i < 14; i++) {
      const y = 1 - (i + 0.5) / 7, r = Math.sqrt(1 - y * y), a = i * 2.399963;
      directions.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    for (let i = 0; i < p.length / 3; i++) {
      const k = i * 3;
      let hit = 0, total = 0;
      for (const [dx, dy, dz] of directions) {
        const facing = dx * n[k] + dy * n[k + 1] + dz * n[k + 2];
        if (facing < 0.1) continue;
        total += facing;
        for (const s of [0.13, 0.24, 0.38]) {
          const x = ((p[k] + n[k] * 0.1 + dx * s - ox) / cell) | 0,
            y = ((p[k + 1] + n[k + 1] * 0.1 + dy * s - oy) / cell) | 0,
            z = ((p[k + 2] + n[k + 2] * 0.1 + dz * s - oz) / cell) | 0;
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
          if (solid[(z * ny + y) * nx + x]) {
            hit += facing * (1.1 - s * 1.4);
            break;
          }
        }
      }
      tags[i * 4 + 3] *= Math.max(0.12, 1 - (hit / Math.max(0.01, total)) * 1.05);
    }
  }

  /** occlusion is off for things larger than a car. */
  finish(occlusion = true): T.BufferGeometry {
    if (occlusion) this.occlusion();
    const count = this.positions.length / 3;
    const normal = new Int8Array(count * 4),
      tag = new Uint8Array(count * 4),
      uv = new Uint16Array(count * 2);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        normal[i * 4 + k] = Math.round(this.normals[i * 3 + k] * 127);
        tag[i * 4 + k] = this.tags[i * 4 + k];
      }
      tag[i * 4 + 3] = Math.round(Math.min(1, this.tags[i * 4 + 3]) * 255);
      uv[i * 2] = this.uvs[i * 2] * 65535;
      uv[i * 2 + 1] = this.uvs[i * 2 + 1] * 65535;
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new T.BufferAttribute(normal, 4, true));
    g.setAttribute("uv", new T.BufferAttribute(uv, 2, true));
    g.setAttribute("aTag", new T.BufferAttribute(tag, 4));
    g.setIndex(count > 65535 ? new T.Uint32BufferAttribute(this.indices, 1) : new T.Uint16BufferAttribute(this.indices, 1));
    // Parts move, bodies roll and pieces fly off, so the bounds are generous and fixed.
    g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.8, 0), 3.4);
    g.boundingBox = new T.Box3(new T.Vector3(-1.9, 0, -2.3), new T.Vector3(1.9, 2.6, 2.3));
    return g;
  }
  get triangles() {
    return this.indices.length / 3;
  }
}
