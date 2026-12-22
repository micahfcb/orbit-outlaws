import * as T from "three";
import type { Arena } from "../../../sim/types";
import { Kit } from "../kit";
import type { Look } from "../looks";
import { toSolid, type Land, type Line } from "./land";
import { fixOf } from "./shared";

type P2 = [offset: number, y: number];
type P3 = [number, number, number];
/** How a line is described while building: x = metres along, y = height above it, z = metres out. */

/**
 * Lets the kit build beside a line as if it were straight. `mark` sets which collapse brings a
 * piece out or takes it away, for the piece around `along`.
 */
function follow(kit: Kit, line: Line, base: number[] = line.y) {
  const n = line.x.length,
    { s } = line;
  const place = (along: number) => {
    if (line.closed) along = ((along % line.length) + line.length) % line.length;
    let lo = 0,
      hi = s.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (s[m] <= along) lo = m;
      else hi = m;
    }
    const j = (lo + 1) % n,
      t = Math.max(-0.5, Math.min(1.5, (along - s[lo]) / (s[lo + 1] - s[lo] || 1)));
    const mix = (a: number[]) => a[lo] + (a[j] - a[lo]) * t;
    return { x: mix(line.x), z: mix(line.z), y: mix(base), ox: mix(line.ox), oz: mix(line.oz) };
  };
  kit.place(new T.Matrix4());
  kit.bend = (p, normal) => {
    const o = place(p.x),
      l = Math.hypot(o.ox, o.oz) || 1,
      ux = o.ox / l,
      uz = o.oz / l;
    const { x, z } = normal;
    // Along = out turned back by a quarter.
    normal.set(uz * x + ux * z, normal.y, -ux * x + uz * z);
    p.set(o.x + o.ox * p.z, o.y + p.y, o.z + o.oz * p.z);
  };
  return {
    place,
    mark(along: number, seed = 0.5, lamp = false) {
      const o = place(along);
      kit.move(...fixOf(line, o.x, o.y, o.z, seed, lamp));
    },
    done() {
      kit.bend = null;
      kit.move(0, 0, 0, 0);
    },
  };
}
const seedAt = (i: number) => ((i * 0.618034) % 1) * 0.9 + 0.05;

/** White means "you can drop here". The line round the floor is warm and means "stop". */
const LEDGE = 0xeef8ff;

/** Height of the glowing line round the floor. Tall enough to be the clearest line 30 m away. */
const LIP = 0.42;

/** The edge of the platform: kerb, glowing lip, hull, lamps, and the barriers of Wreck It. */
export function* buildEdges(
  kit: Kit,
  arena: Arena,
  look: Look,
  land: Land,
  walls: boolean,
): Generator<void> {
  const edge = look.edge ?? look.rim;
  for (const line of land.edges) {
    const on = follow(kit, line),
      { s } = line;
    /** The low tier takes every second point, and simpler profiles. */
    const coarse = s.filter((_, i) => !(i % 2) || i === s.length - 1);
    let points = s,
      hidden = false;
    /** Whether something that stands on the edge covers this place, `out` metres outside. */
    const under = (along: number, out: number, room: number) => {
      const o = on.place(along),
        x = o.x + o.ox * out,
        z = o.z + o.oz * out;
      return land.stage.solids.some((b) => toSolid(b, x, z) < room);
    };
    const strip = (from: P2, to: P2) => {
      for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i],
          b = points[i + 1];
        if (hidden && under(a, 0, 0.3) && under(b, 0, 0.3)) continue;
        on.mark((a + b) / 2, seedAt(i));
        kit.quad([a, from[1], from[0]], [b, from[1], from[0]], [b, to[1], to[0]], [a, to[1], to[0]]);
      }
    };
    /** A profile from bottom to top, seen from the drop. */
    const profile = (shape: P2[]) => {
      for (let i = 0; i + 1 < shape.length; i++) strip(shape[i], shape[i + 1]);
    };
    const hull = line.pit ? 0.15 : -2.2;
    points = coarse;
    kit.detail("low").paint({ color: look.groove, gloss: 0.35 });
    profile([
      [0.02, 0.05],
      [-1.22, 0.02],
    ]);
    kit.paint({ color: edge, glow: 1 });
    hidden = true;
    profile([
      [0.46, 0.06],
      [0.26, LIP],
      [-0.06, 0.02],
    ]);
    hidden = false;
    kit.paint({ color: look.side, crack: 0.8 });
    profile([
      [hull, -4.2],
      [0.4, -1.4],
      [0.55, -0.5],
      [0.42, 0.06],
    ]);
    points = s;
    kit.detail("fine");

    // The kerb on the floor speaks the same language in all arenas: dark, with bright slanted marks.
    kit.paint({ color: look.groove, gloss: 0.35 });
    profile([
      [0.02, 0.05],
      [-1.18, 0.05],
      [-1.24, -0.03],
    ]);
    // The lip: a glowing tube held by a dark metal kerb.
    kit.paint({ color: look.side, gloss: 0.5 });
    profile([
      [0.62, -0.5],
      [0.62, -0.02],
      [0.46, 0.1],
      [0.36, 0.1],
    ]);
    kit.paint({ color: edge, glow: 1 });
    hidden = true;
    profile([
      [0.42, LIP - 0.12],
      [0.22, LIP],
      [0, LIP - 0.12],
      [-0.05, 0],
    ]);
    hidden = false;
    // Fascia, a second line of light, then the hull tapering into the dark.
    kit.paint({ color: look.side, color2: look.rock2, y0: -1.4, y1: 0, crack: 0.5 });
    profile([
      [0.42, -1.25],
      [0.55, -1.1],
      [0.55, -0.5],
    ]);
    kit.paint({ color: look.rim, glow: 0.85 });
    profile([
      [0.38, -1.45],
      [0.42, -1.25],
    ]);
    kit.paint({ color: look.side, crack: 1 });
    profile([
      [hull, -4.2],
      [line.pit ? 0.35 : -0.2, -2.6],
      [0.38, -1.45],
    ]);
    kit.detail("all");
    yield;
    const marks = Math.max(1, Math.round(line.length / 1.96)),
      pitch = line.length / marks;
    for (let i = 0; i < marks; i++) {
      const a = (i + 0.5) * pitch;
      if (under(a, -0.6, 0.7)) continue;
      on.mark(a, seedAt(i));
      kit.paint({ color: edge, glow: 0.5 });
      const w = 0.42,
        k = 0.26;
      kit.quad(
        [a - w - k, 0.066, -0.24],
        [a + w - k, 0.066, -0.24],
        [a + w + k, 0.066, -0.98],
        [a - w + k, 0.066, -0.98],
      );
    }
    // Lamps outside the drop give the edge height and rhythm, and read from far away.
    const block = (
      a: number,
      w: number,
      y0: number,
      y1: number,
      o0: number,
      o1: number,
      taper = 1,
      lean = 0,
    ) => {
      const h = w / 2;
      const ring = (y: number, k: number, l: number): P3[] => {
        const m = (o0 + o1) / 2,
          d = ((o1 - o0) / 2) * k;
        const near = m + d + l,
          far = m - d + l;
        return [
          [a - h * k, y, near],
          [a + h * k, y, near],
          [a + h * k, y, far],
          [a - h * k, y, far],
        ];
      };
      kit.loft([ring(y0, 1, 0), ring(y1, taper, lean)], { bottom: false });
    };
    const posts = Math.round(line.length / (line.pit ? 6.5 : 7.5));
    for (let i = 0; i < posts; i++) {
      const a = ((i + 0.5) / posts) * line.length;
      if (under(a, 1.05, 0.6)) continue;
      on.mark(a, seedAt(i), true);
      if (walls) {
        kit.paint({ color: look.side, color2: look.rock2, y1: 1.7, gloss: 0.5 });
        block(a, 0.7, -0.3, 1.75, 0.35, 1.0, 0.7, 0.05);
        kit.paint({ color: look.rim, glow: 1 });
        block(a, 0.4, 1.75, 2.0, 0.48, 0.95, 0.6);
      } else lamp(arena, look, kit, block, a, i);
    }
    yield;
    if (walls) barrier(kit, look, edge, line.length, profile);
    on.done();
    yield;
  }
}

type Block = (
  a: number,
  w: number,
  y0: number,
  y1: number,
  o0: number,
  o1: number,
  taper?: number,
  lean?: number,
) => void;
function lamp(arena: Arena, look: Look, kit: Kit, block: Block, a: number, i: number) {
  const dark = { color: look.side, color2: look.rock2, y0: -0.4, y1: 1.6, gloss: 0.6 };
  if (arena === "ice" || arena === "glacier" || arena === "frost") {
    // Ice teeth in groups, tall in the middle
    for (const [da, h, w] of [
      [-0.55, 0.8, 0.45],
      [0, 1.7, 0.62],
      [0.5, 1.1, 0.5],
    ]) {
      kit.paint({ ...dark, clear: 0.9, gloss: 0.9 });
      block(a + da, w, -0.7, h, 0.75, 0.75 + w, 0.12, 0.25);
    }
    if (i % 3) return;
    // A lantern among the teeth
    kit.paint(dark);
    block(a + 1.35, 0.16, -0.5, 1.15, 0.95, 1.11);
    kit.paint({ color: look.accent, glow: 1 });
    block(a + 1.35, 0.4, 1.15, 1.55, 0.83, 1.23, 0.6);
  } else if (arena === "lava" || arena === "meteor" || arena === "void") {
    // Rock fangs leaning out over the drop
    kit.paint({ ...dark, crack: 1 });
    block(a, 1.1, -1, 1.1 + (i % 3) * 0.4, 0.7, 1.7, 0.2, 0.55);
    block(a + 0.95, 0.7, -1, 0.6, 0.75, 1.5, 0.25, 0.3);
    if (arena === "meteor") {
      kit.paint({ color: look.accent, glow: 1 });
      block(a, 0.2, 1.4, 1.75, 1.6, 1.8);
    } else {
      // A splinter of the contrast colour grows between the fangs
      kit.paint({ color: look.accent, glow: 0.3, clear: 1, gloss: 1 });
      block(a - 0.95, 0.42, -0.4, 0.75 + (i % 2) * 0.35, 0.9, 1.3, 0.1, 0.2);
    }
  } else {
    // Machined bollard with a light head
    kit.paint(dark);
    block(a, 0.75, -0.6, 0.5, 0.7, 1.45, 0.75, 0.08);
    block(a, 0.34, 0.5, 1.05, 0.98, 1.32, 0.9, 0.05);
    kit.paint({ color: look.accent, glow: 1, pulse: ((i % 8) + 1) / 8 });
    block(a, 0.42, 1.05, 1.42, 0.99, 1.41, 0.7, 0.05);
  }
}

/** Wreck It: a fat padded barrier in two tones with a light tube on top. Its face stands on the edge. */
function barrier(
  kit: Kit,
  look: Look,
  edge: number,
  length: number,
  profile: (p: P2[]) => void,
) {
  const pads = Math.max(1, Math.round(length / 2.6)),
    faces = 2;
  const shape: P2[] = [
    [0.12, 0.1],
    [-0.04, 0.4],
    [-0.03, 0.74],
    [0.4, 1.08],
  ];
  for (let i = 0; i < pads; i++) {
    const white = i % 2;
    kit.paint({ color: white ? 0xf2f4ff : edge, color2: white ? 0xffffff : edge, y1: 1, gloss: 0.7 });
    for (let f = 0; f < faces; f++) {
      const a = ((i + f / faces) / pads) * length + (f ? 0 : 0.05),
        b = ((i + (f + 1) / faces) / pads) * length - (f === faces - 1 ? 0.05 : 0);
      for (let s = 0; s + 1 < shape.length; s++) {
        const [o0, y0] = shape[s],
          [o1, y1] = shape[s + 1];
        // Faces the floor, so the winding is the reverse of the hull.
        kit.quad([b, y0, o0], [a, y0, o0], [a, y1, o1], [b, y1, o1]);
      }
    }
  }
  kit.paint({ color: edge, glow: 1 });
  profile([
    [0.7, 1.02],
    [0.66, 1.2],
    [0.38, 1.22],
    [0.36, 1.05],
  ]);
  kit.paint({ color: look.side });
  profile([
    [0.75, 0],
    [0.7, 1.02],
  ]);
}

/** Wall material of a ledge. */
const CLIFF: Record<string, "rock" | "steel" | "ice"> = {
  lava: "rock",
  ice: "ice",
  glacier: "ice",
  frost: "ice",
  meteor: "rock",
  void: "rock",
};

/**
 * Ledges. From above: a bright lip with arrows that say "you can drop here". From below: a tall
 * wall with a lit top line and a dark foot, which says "no way through".
 */
export function buildLedges(kit: Kit, arena: Arena, look: Look, land: Land) {
  const kind = CLIFF[arena] ?? "steel";
  for (const line of land.ledges) {
    const { s } = line,
      tall = line.y.map((y, i) => y - line.low[i]),
      mid = tall[tall.length >> 1];
    const top = follow(kit, line);
    const strip = (from: P2, to: P2, share = 0) => {
      for (let i = 0; i + 1 < s.length; i++) {
        top.mark((s[i] + s[i + 1]) / 2, seedAt(i));
        // `share` of the full drop, so the wall always ends at the lower floor.
        const d = [tall[i], tall[Math.min(i + 1, tall.length - 1)]];
        const y = (k: number, v: number) => v - share * d[k];
        const f = (k: number): P2 => [from[0], share ? y(k, from[1]) : from[1]];
        const [a, b] = [s[i], s[i + 1]];
        kit.quad([a, f(0)[1], from[0]], [b, f(1)[1], from[0]], [b, to[1], to[0]], [a, to[1], to[0]]);
      }
    };
    // Lip: a light bar on the very edge, a dark band with arrows over the drop behind it.
    kit.paint({ color: 0x15131c, gloss: 0.4 });
    strip([-0.02, 0.05], [-1.35, 0.05]);
    strip([-1.35, 0.05], [-1.42, -0.03]);
    const n = Math.max(1, Math.round(line.length / 2.2));
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * line.length;
      top.mark(a, seedAt(i));
      kit.paint({ color: LEDGE, glow: 0.55, pulse: 0.5 });
      // An arrow head that points over the edge
      const y = 0.068;
      kit.quad([a, y, -0.22], [a + 0.62, y, -0.82], [a + 0.62, y, -1.14], [a, y, -0.56]);
      kit.quad([a - 0.62, y, -0.82], [a, y, -0.22], [a, y, -0.56], [a - 0.62, y, -1.14]);
    }
    kit.paint({ color: LEDGE, glow: 0.9 });
    strip([0.24, -0.26], [0.2, 0.18]);
    strip([0.2, 0.18], [-0.08, 0.16]);
    strip([-0.08, 0.16], [-0.1, 0]);
    // The same dark band below the lip, so the white line is as clear from the lower floor.
    kit.paint({ color: 0x15131c, gloss: 0.4 });
    strip([0.22, -0.72], [0.23, -0.26]);
    strip([0.05, -0.84], [0.22, -0.72]);
    // The wall itself, from the lower floor up.
    kit.paint(
      kind === "ice"
        ? { color: look.groove, color2: look.rock, y0: -mid, y1: -0.3, clear: 0.7, gloss: 0.8, tall: 2 }
        : kind === "rock"
          ? { color: look.rock, color2: look.rock2, y0: -mid * 1.3, y1: 0, crack: 0.7, tall: 3 }
          : { color: look.side, color2: 0x7d8296, y0: -mid * 1.6, y1: 0, gloss: 0.5 },
    );
    strip([0.1, 0], [0.05, -0.62], 1);
    // Buttresses break the long face up and show how high it is.
    const posts = Math.max(1, Math.round(line.length / 4.4));
    for (let i = 0; i < posts; i++) {
      const a = ((i + 0.5) / posts) * line.length;
      let j = 0;
      while (j + 2 < s.length && s[j + 1] < a) j++;
      const low = -(tall[j] + tall[Math.min(j + 1, tall.length - 1)]) / 2;
      if (low > -0.9) continue;
      top.mark(a, seedAt(i));
      kit.paint({ color: look.side, color2: kind === "steel" ? 0x9da2b8 : look.rock2, y0: low, y1: 0, gloss: 0.6, crack: kind === "rock" ? 0.6 : 0 });
      const ring = (y: number, w: number, d: number): P3[] => [
        [a - w, y, d],
        [a + w, y, d],
        [a + w * 1.3, y, 0],
        [a - w * 1.3, y, 0],
      ];
      kit.loft([ring(low - 0.1, 0.42, 0.42), ring(low * 0.5, 0.36, 0.34), ring(-0.45, 0.3, 0.3)], { top: true });
      if (kind !== "steel") continue;
      kit.paint({ color: look.rim, glow: 0.9 });
      kit.quad([a - 0.09, low + 0.35, 0.44], [a + 0.09, low + 0.35, 0.44], [a + 0.08, -0.75, 0.36], [a - 0.08, -0.75, 0.36]);
    }
    top.done();
  }
}

/** Boost strips: a dark plate in the floor with rows of arrows whose light runs forward. */
export function buildPads(
  kit: Kit,
  look: Look,
  land: Land,
  height: (x: number, z: number) => number,
) {
  for (const p of land.stage.pads) {
    const c = Math.cos(p.a),
      n = Math.sin(p.a);
    kit.place(new T.Matrix4());
    // Local x = to the right, y = up from the floor, z = forward.
    kit.bend = (v, normal) => {
      const { x, z } = v,
        m = { x: normal.x, z: normal.z };
      const wx = p.x + x * c + z * n,
        wz = p.z + x * n - z * c;
      v.set(wx, height(wx, wz) + v.y, wz);
      // The turn also mirrors, so the normal changes sides.
      normal.set(-m.x * c - m.z * n, -normal.y, -m.x * n + m.z * c);
    };
    const sheet = (x0: number, x1: number, z0: number, z1: number, y: number) => {
      // In small pieces, so a strip on a hill or in a hollow hugs the ground.
      const across = Math.ceil((x1 - x0) / 1.6);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < across; j++) {
          const a = z0 + ((z1 - z0) * i) / 4,
            b = z0 + ((z1 - z0) * (i + 1)) / 4,
            l = x0 + ((x1 - x0) * j) / across,
            r = x0 + ((x1 - x0) * (j + 1)) / across;
          kit.quad([l, y, a], [r, y, a], [r, y, b], [l, y, b]);
        }
    };
    const { hx, hz } = p;
    kit.paint({ color: 0x10131f, gloss: 0.8 });
    sheet(-hx, hx, -hz, hz, 0.05);
    kit.paint({ color: 0x46faff, glow: 1 });
    sheet(-hx - 0.16, -hx + 0.04, -hz, hz, 0.075);
    sheet(hx - 0.04, hx + 0.16, -hz, hz, 0.075);
    const rows = 4;
    for (let i = 0; i < rows; i++) {
      const z = -hz + ((i + 0.62) / rows) * hz * 2,
        t = 0.44,
        w = hx * 0.78,
        y = 0.085;
      kit.paint({ color: i % 2 ? 0xbafcff : 0x46faff, glow: 1, pulse: Math.max(0.01, (i + 0.5) / rows) });
      for (const side of [-1, 1])
        for (let j = 0; j < 2; j++) {
          const [l, r] = side > 0 ? [j, j + 1] : [-j - 1, -j],
            at = (k: number, up: number): P3 => [(k * w) / 2, y, z - Math.abs(k) * w * 0.21 + up];
          kit.quad(at(l, 0), at(r, 0), at(r, t), at(l, t));
        }
    }
    // Two fins beside the strip, so it is seen from low down and from far.
    for (const side of [-1, 1])
      for (let i = 0; i < 2; i++) {
        const z = -hz * 0.55 + i * hz * 1.1,
          x = side * (hx + 0.42);
        kit.paint({ color: look.side, color2: look.rock2, y1: 0.7, gloss: 0.8 });
        const ring = (y: number, w: number, d: number, back: number): P3[] => [
          [x - w, y, z - d - back],
          [x + w, y, z - d - back],
          [x + w, y, z + d - back],
          [x - w, y, z + d - back],
        ];
        kit.loft([ring(-0.1, 0.2, 0.75, 0), ring(0.42, 0.12, 0.42, 0.3)]);
        kit.paint({ color: 0x46faff, glow: 1, pulse: 0.25 + i * 0.5 });
        kit.loft([ring(0.42, 0.12, 0.42, 0.3), ring(0.56, 0.05, 0.3, 0.4)]);
      }
    kit.bend = null;
  }
}

/** The broken stone under a falling plate. Drawn only while something falls. */
export function buildShards(kit: Kit, look: Look, land: Land, slab: number) {
  for (const s of land.shards) {
    const o = s.outline;
    if (o.length < 3) continue;
    const depth = slab * (0.75 + s.seed * 0.7);
    kit.place(new T.Matrix4());
    kit.move(s.x, s.z, s.phase, Math.round((s.y + 16) * 16) + Math.min(0.99, Math.max(0.001, s.seed)));
    const low = (p: P3, y: number, k: number): P3 => [
      s.x + (p[0] - s.x) * k,
      p[1] + y,
      s.z + (p[2] - s.z) * k,
    ];
    kit.paint({ color: look.side, color2: look.rock2, y0: s.y - depth, y1: s.y, crack: 1 });
    for (let i = 0; i < o.length; i++) {
      const p = o[i],
        q = o[(i + 1) % o.length];
      kit.quad(low(p, -0.02, 1), low(q, -0.02, 1), low(q, -depth * 0.55, 0.94), low(p, -depth * 0.55, 0.94));
      kit.quad(low(p, -depth * 0.55, 0.94), low(q, -depth * 0.55, 0.94), low(q, -depth, 0.6), low(p, -depth, 0.6));
      kit.tri(low(p, -depth, 0.6), low(q, -depth, 0.6), [s.x, s.y - depth, s.z]);
    }
  }
  kit.move(0, 0, 0, 0);
}
