import * as T from "three";

type V3 = [number, number, number];
export const TAU = Math.PI * 2;

/** Marks in `fix[2]` that tell the vertex shader how a point moves. 1 and up are collapse rings. */
export const FIX = { none: 0, outer: -1, inner: -2, float: -3 } as const;

/** Paint of the next triangles. Colours are sRGB. */
export type Paint = {
  color: number;
  /** Second colour, reached at height y1. */
  color2?: number;
  y0?: number;
  y1?: number;
  /** Emission, 0 to 1. */
  glow?: number;
  /** How much of the surface accent (magma cracks, veins) glows, 0 to 1. */
  crack?: number;
  gloss?: number;
  /** Light that passes through, for crystal and energy. */
  clear?: number;
  /** 0 = steady. Otherwise the phase of a light that runs along the part, 0.01 to 1. */
  pulse?: number;
  /** Stretches the surface pattern on steep faces: 1 = as it is, 4 = tall basalt columns. */
  tall?: number;
};

const byte = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255)));

/** Collects triangles of the shared solid material: position, normal, tint, surface, uv and motion. */
export class Kit {
  private size = 1 << 12;
  private position = new Float32Array(this.size * 3);
  private normal = new Int8Array(this.size * 4);
  private tint = new Uint8Array(this.size * 4);
  private surf = new Uint8Array(this.size * 4);
  private uv = new Float32Array(this.size * 2);
  private fix = new Float32Array(this.size * 4);
  count = 0;
  matrix = new T.Matrix4();
  private normalMatrix = new T.Matrix3();
  private motion: [number, number, number, number] = [0, 0, 0, 0];
  private a = new T.Vector3();
  private b = new T.Vector3();
  private c = new T.Vector3();
  private n = new T.Vector3();
  private e = new T.Vector3();
  private flat = new T.Vector3();
  private bent = new T.Vector3();
  private paintState: Required<Paint> = {
    color: 0,
    color2: 0,
    y0: 0,
    y1: 0,
    glow: 0,
    crack: 0,
    gloss: 0,
    clear: 0,
    pulse: 0,
    tall: 1,
  };
  private low: V3 = [0, 0, 0];
  private high: V3 = [0, 0, 0];
  /** Moves finished points, for example from a straight piece onto a curved edge. */
  bend: ((p: T.Vector3, n: T.Vector3) => void) | null = null;

  paint(p: Paint) {
    this.paintState = {
      color2: p.color,
      y0: 0,
      y1: 0,
      glow: 0,
      crack: 0,
      gloss: 0.2,
      clear: 0,
      pulse: 0,
      tall: 1,
      ...p,
    };
    const split = (c: number): V3 => [
      ((c >> 16) & 255) / 255,
      ((c >> 8) & 255) / 255,
      (c & 255) / 255,
    ];
    this.low = split(this.paintState.color);
    this.high = split(this.paintState.color2);
    return this;
  }
  place(m: T.Matrix4) {
    this.matrix.copy(m);
    this.normalMatrix.getNormalMatrix(m);
    return this;
  }
  /** Where each kind of triangle starts: 0 = low tier only, 1 = every tier, 2 = all but the low tier. */
  private runs: [from: number, kind: number][] = [[0, 1]];
  detail(kind: "low" | "all" | "fine") {
    this.runs.push([this.count, kind === "low" ? 0 : kind === "all" ? 1 : 2]);
    return this;
  }
  /** See FIX. For rings and floaters: centre x, centre z (or y), kind, random. */
  move(x: number, y: number, kind: number, seed: number) {
    this.motion = [x, y, kind, seed];
    return this;
  }
  private grow() {
    this.size *= 2;
    const copy = <A extends Float32Array | Int8Array | Uint8Array>(
      old: A,
      n: number,
    ): A => {
      const next = new (old.constructor as new (n: number) => A)(this.size * n);
      next.set(old as never);
      return next;
    };
    this.position = copy(this.position, 3);
    this.normal = copy(this.normal, 4);
    this.tint = copy(this.tint, 4);
    this.surf = copy(this.surf, 4);
    this.uv = copy(this.uv, 2);
    this.fix = copy(this.fix, 4);
  }
  private vertex(p: T.Vector3, n: T.Vector3, u: number, v: number, localY: number) {
    if (this.count >= this.size) this.grow();
    const i = this.count++,
      j = i * 4,
      s = this.paintState,
      { position, normal, tint, surf, uv, fix, motion, low, high } = this;
    if (this.bend) {
      p = this.bent.copy(p);
      this.bend(p, n);
    }
    position[i * 3] = p.x;
    position[i * 3 + 1] = p.y;
    position[i * 3 + 2] = p.z;
    normal[j] = n.x * 127;
    normal[j + 1] = n.y * 127;
    normal[j + 2] = n.z * 127;
    const t = s.y1 === s.y0 ? 0 : Math.max(0, Math.min(1, (localY - s.y0) / (s.y1 - s.y0)));
    for (let k = 0; k < 3; k++) tint[j + k] = byte(low[k] + (high[k] - low[k]) * t);
    tint[j + 3] = byte(s.glow);
    surf[j] = byte(s.crack);
    surf[j + 1] = byte(s.pulse);
    surf[j + 2] = byte(s.gloss);
    surf[j + 3] = byte(s.clear);
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
    for (let k = 0; k < 4; k++) fix[j + k] = motion[k];
  }
  /** A flat triangle, counter-clockwise from outside. Optional smooth normals in local space. */
  tri(p: V3, q: V3, r: V3, np?: V3, nq?: V3, nr?: V3) {
    const { a, b, c, n, e, flat } = this;
    a.set(p[0], p[1], p[2]).applyMatrix4(this.matrix);
    b.set(q[0], q[1], q[2]).applyMatrix4(this.matrix);
    c.set(r[0], r[1], r[2]).applyMatrix4(this.matrix);
    flat.subVectors(b, a).cross(e.subVectors(c, a)).normalize();
    // Box projection of the detail texture from the dominant axis of the face.
    const ax = Math.abs(flat.x),
      ay = Math.abs(flat.y),
      az = Math.abs(flat.z),
      top = ay > ax && ay > az;
    for (let k = 0; k < 3; k++) {
      const o = k === 0 ? a : k === 1 ? b : c,
        smooth = k === 0 ? np : k === 1 ? nq : nr;
      if (smooth)
        n.set(smooth[0], smooth[1], smooth[2]).applyMatrix3(this.normalMatrix).normalize();
      else n.copy(flat);
      this.vertex(
        o,
        n,
        top || ax <= az ? o.x : o.z,
        top ? o.z : o.y / this.paintState.tall,
        (k === 0 ? p : k === 1 ? q : r)[1],
      );
    }
    return this;
  }
  quad(p: V3, q: V3, r: V3, s: V3) {
    return this.tri(p, q, r).tri(p, r, s);
  }
  /**
   * Skins a stack of rings, each with the same number of points, counter-clockwise from above,
   * from bottom to top. `smooth` rounds the sides.
   */
  loft(
    rings: V3[][],
    o: { smooth?: boolean; bottom?: boolean; top?: boolean } = {},
  ) {
    const n = rings[0].length;
    const normals = o.smooth
      ? rings.map((ring, i) =>
          ring.map((_, j): V3 => {
            const l = ring[(j + n - 1) % n],
              r = ring[(j + 1) % n],
              d = rings[Math.max(0, i - 1)][j],
              u = rings[Math.min(rings.length - 1, i + 1)][j];
            const x = [r[0] - l[0], r[1] - l[1], r[2] - l[2]],
              y = [u[0] - d[0], u[1] - d[1], u[2] - d[2]];
            const m: V3 = [
              x[1] * y[2] - x[2] * y[1],
              x[2] * y[0] - x[0] * y[2],
              x[0] * y[1] - x[1] * y[0],
            ];
            const len = Math.hypot(...m) || 1;
            return [m[0] / len, m[1] / len, m[2] / len];
          }),
        )
      : null;
    for (let i = 0; i + 1 < rings.length; i++)
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        const a = rings[i][j],
          b = rings[i][k],
          c = rings[i + 1][k],
          d = rings[i + 1][j];
        if (normals) {
          this.tri(a, b, c, normals[i][j], normals[i][k], normals[i + 1][k]);
          this.tri(
            a,
            c,
            d,
            normals[i][j],
            normals[i + 1][k],
            normals[i + 1][j],
          );
        } else this.quad(a, b, c, d);
      }
    const cap = (ring: V3[], up: boolean) => {
      const m: V3 = [0, 0, 0];
      for (const p of ring) for (let k = 0; k < 3; k++) m[k] += p[k] / n;
      for (let j = 0; j < n; j++) {
        const a = ring[j],
          b = ring[(j + 1) % n];
        if (up) this.tri(a, b, m);
        else this.tri(b, a, m);
      }
    };
    if (o.top !== false) cap(rings[rings.length - 1], true);
    if (o.bottom) cap(rings[0], false);
    return this;
  }
  /** A regular ring of points. Counter-clockwise from above. */
  static ring(
    sides: number,
    r: number | ((i: number) => number),
    y: number,
    turn = 0,
    cx = 0,
    cz = 0,
  ): V3[] {
    return Array.from({ length: sides }, (_, i) => {
      const a = turn + (i / sides) * TAU,
        d = typeof r === "number" ? r : r(i);
      return [cx + Math.sin(a) * d, y, cz + Math.cos(a) * d];
    });
  }
  /** A turned shape: [radius, height] from bottom to top. */
  lathe(
    profile: [number, number][],
    sides = 12,
    o: {
      smooth?: boolean;
      bottom?: boolean;
      top?: boolean;
      turn?: number;
    } = {},
  ) {
    return this.loft(
      profile.map(([r, y]) => Kit.ring(sides, r, y, o.turn ?? 0)),
      { smooth: true, ...o },
    );
  }
  /** A box standing on y=0 with chamfered top and bottom edges. */
  box(w: number, h: number, d: number, bevel = 0, y = 0) {
    const ring = (i: number, at: number): V3[] => {
      const x = w / 2 - i,
        z = d / 2 - i;
      return [
        [-x, at, z],
        [x, at, z],
        [x, at, -z],
        [-x, at, -z],
      ];
    };
    return this.loft(
      bevel
        ? [
            ring(bevel, y),
            ring(0, y + bevel),
            ring(0, y + h - bevel),
            ring(bevel, y + h),
          ]
        : [ring(0, y), ring(0, y + h)],
      { bottom: true },
    );
  }
  /** A straight bar between two points. */
  bar(p: V3, q: V3, w: number) {
    const saved = this.matrix.clone();
    const from = new T.Vector3(...p),
      to = new T.Vector3(...q);
    const m = new T.Matrix4().compose(
      from,
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        to.clone().sub(from).normalize(),
      ),
      new T.Vector3(1, 1, 1),
    );
    this.place(saved.clone().multiply(m));
    this.loft(
      [
        Kit.ring(4, w * 0.71, 0, Math.PI / 4),
        Kit.ring(4, w * 0.71, from.distanceTo(to), Math.PI / 4),
      ],
      { bottom: true },
    );
    return this.place(saved);
  }
  /** A round tube through points. The radius may change along the way, t from 0 to 1. */
  tube(
    points: V3[],
    radius: number | ((t: number) => number),
    sides = 6,
    closed = false,
  ) {
    const p = points.map((v) => new T.Vector3(...v)),
      n = p.length;
    const side = new T.Vector3(),
      up = new T.Vector3(),
      dir = new T.Vector3(),
      hint = new T.Vector3(0, 1, 0);
    const rings: V3[][] = p.map((c, i) => {
      dir
        .copy(p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)])
        .sub(p[closed ? (i + n - 1) % n : Math.max(0, i - 1)])
        .normalize();
      if (i === 0) {
        if (Math.abs(dir.y) > 0.95) hint.set(1, 0, 0);
        side.crossVectors(hint, dir).normalize();
      } else side.addScaledVector(dir, -side.dot(dir)).normalize();
      up.crossVectors(dir, side);
      const r = typeof radius === "number" ? radius : radius(i / (n - 1));
      return Array.from({ length: sides }, (_, j): V3 => {
        const a = (j / sides) * TAU,
          x = Math.cos(a) * r,
          y = Math.sin(a) * r;
        return [
          c.x + side.x * x + up.x * y,
          c.y + side.y * x + up.y * y,
          c.z + side.z * x + up.z * y,
        ];
      });
    });
    if (closed) rings.push(rings[0]);
    return this.loft(rings, { smooth: true, top: !closed, bottom: !closed });
  }
  /** A natural boulder: a sphere pushed in and out by smooth noise. */
  rock(
    size: V3,
    detail: number,
    rand: () => number,
    rough = 0.3,
    smooth = false,
    craters = 0,
  ) {
    const g = new T.IcosahedronGeometry(1, detail);
    const p = g.getAttribute("position");
    const w = Array.from({ length: 5 }, () => [
      rand() * 4 - 2,
      rand() * 4 - 2,
      rand() * 4 - 2,
      rand() * 6,
    ]);
    const dents = Array.from({ length: craters }, () => {
      const y = rand() * 1.6 - 0.8,
        a = rand() * TAU,
        r = Math.sqrt(1 - y * y);
      return [Math.sin(a) * r, y, Math.cos(a) * r, 0.22 + rand() * 0.26];
    });
    const at = (i: number): V3 => {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      let s = 1;
      w.forEach((k, j) => {
        s +=
          (Math.sin(
            x * k[0] * (1 + j) + y * k[1] * (1 + j) + z * k[2] * (1 + j) + k[3],
          ) *
            rough) /
          (1 + j);
      });
      for (const [u, v, q, wide] of dents) {
        const d = Math.hypot(x - u, y - v, z - q) / wide;
        if (d < 1) s -= 0.2 * wide * (1 - d * d * d);
        else if (d < 1.35) s += 0.25 * wide * (1.35 - d);
      }
      return [x * s * size[0], y * s * size[1], z * s * size[2]];
    };
    for (let i = 0; i < p.count; i += 3) {
      const a = at(i),
        b = at(i + 1),
        c = at(i + 2);
      if (smooth) this.tri(a, b, c, a, b, c);
      else this.tri(a, b, c);
    }
    g.dispose();
    return this;
  }
  /** A faceted crystal standing on y=0 with an off-centre point. */
  crystal(h: number, r: number, rand: () => number, sides = 6) {
    const turn = rand() * TAU,
      k = 0.62 + rand() * 0.2;
    const ox = (rand() - 0.5) * r * 0.9,
      oz = (rand() - 0.5) * r * 0.9;
    const wide = (i: number) => r * (i % 2 ? 1 : 0.8);
    return this.loft([
      Kit.ring(sides, (i) => wide(i) * 0.7, 0, turn),
      Kit.ring(sides, wide, h * 0.3, turn),
      Kit.ring(sides, (i) => wide(i) * 0.86, h * k, turn),
      Kit.ring(sides, r * 0.03, h, turn, ox, oz),
    ]);
  }

  /** The parts of one tier lie in one row, see drawFor(). */
  geometry() {
    const g = new T.BufferGeometry(),
      n = this.count,
      parts: [number, number][] = [],
      size = [0, 0, 0];
    for (let kind = 0; kind < 3; kind++)
      this.runs.forEach(([from, k], i) => {
        const to = this.runs[i + 1]?.[0] ?? n;
        if (k !== kind || to === from) return;
        parts.push([from, to]);
        size[kind] += to - from;
      });
    const put = (
      name: string,
      from: Float32Array | Int8Array | Uint8Array,
      k: number,
      unit = false,
    ) => {
      const to = new (from.constructor as new (n: number) => typeof from)(n * k);
      let at = 0;
      for (const [a, b] of parts) {
        to.set(from.subarray(a * k, b * k), at);
        at += (b - a) * k;
      }
      g.setAttribute(name, new T.BufferAttribute(to, k, unit));
    };
    put("position", this.position, 3);
    put("normal", this.normal, 4, true);
    put("aTint", this.tint, 4, true);
    put("aSurf", this.surf, 4, true);
    put("aUv", this.uv, 2);
    put("aFix", this.fix, 4);
    g.userData.size = size;
    return g;
  }
}
/** Limits the draw to what this tier needs. */
export function drawFor(g: T.BufferGeometry, low: boolean) {
  const size = g.userData.size as number[] | undefined;
  if (size) g.setDrawRange(low ? 0 : size[0], size[1] + (low ? size[0] : size[2]));
}

/** Builds a placement: position, turn around y, tilt, and scale. */
export function at(
  x: number,
  y: number,
  z: number,
  turn = 0,
  scale = 1,
  tiltX = 0,
  tiltZ = 0,
) {
  return new T.Matrix4().compose(
    new T.Vector3(x, y, z),
    new T.Quaternion().setFromEuler(new T.Euler(tiltX, turn, tiltZ, "YXZ")),
    new T.Vector3(scale, scale, scale),
  );
}
