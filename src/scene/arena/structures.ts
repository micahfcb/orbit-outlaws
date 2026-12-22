import type * as T from "three";
import type { Arena } from "../../sim/types";
import { random } from "../paint";
import { at, FIX, Kit, TAU, type Paint } from "./kit";
import type { Look } from "./looks";

type V3 = [number, number, number];
type Rand = () => number;
/** Draws one structure at the origin, standing on y=0. `size` is about its height in metres. */
export type Sculpt = (kit: Kit, look: Look, rand: Rand, size: number) => void;

export const between = (rand: Rand, a: number, b: number) => a + rand() * (b - a);
const arc = (r: number, from: number, to: number, n: number, y = 0): V3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [Math.cos(a) * r, y + Math.sin(a) * r, 0];
  });
/** Runs a sculpt inside a local placement, then restores the placement. */
function local(kit: Kit, m: ReturnType<typeof at>, draw: () => void) {
  const saved = kit.matrix.clone();
  kit.place(saved.clone().multiply(m));
  draw();
  kit.place(saved);
}

/** A floating island: the ground of a structure, with a ragged root below. */
export function island(kit: Kit, look: Look, rand: Rand, r: number, top?: Paint) {
  const n = 11,
    wob = Array.from({ length: n }, () => between(rand, 0.78, 1.18));
  const ring = (k: number, y: number, x = 0, z = 0) =>
    Kit.ring(n, (i) => r * k * wob[i], y, 0, x, z);
  kit.paint({
    color: look.side,
    color2: look.rock,
    y0: -r * 1.6,
    y1: 0,
    crack: 0.7,
  });
  kit.loft(
    [
      ring(0.08, -r * between(rand, 1.5, 2.1), rand() * 2, rand() * 2),
      ring(0.42, -r * 0.95, rand(), rand()),
      ring(0.8, -r * 0.42),
      ring(1, -r * 0.1),
    ],
    { top: false },
  );
  kit.paint(top ?? { color: look.rock2, crack: 0.25 });
  kit.loft([ring(1, -r * 0.1), ring(0.9, 0.05)], {});
}

/** A smooth, repeating wobble for rock outlines, about -1 to 1. */
function ripple(rand: Rand, waves: number[]) {
  const phase = waves.map(() => rand() * TAU);
  return (a: number) =>
    waves.reduce((sum, w, i) => sum + Math.sin(a * w + phase[i]) / (i + 1), 0) /
    1.6;
}
const HOT = [0xffd060, 0xffa336, 0xff7a1e, 0xff5a14, 0xf0420f, 0xc22c0c];

export const volcano: Sculpt = (kit, look, rand, h) => {
  const n = 34,
    w = h * between(rand, 0.56, 0.66);
  const broad = ripple(rand, [2, 3, 5]),
    gully = ripple(rand, [11, 17]);
  const profile: [number, number][] = [
    [1.12, 0],
    [0.88, 0.16],
    [0.7, 0.32],
    [0.55, 0.47],
    [0.43, 0.61],
    [0.335, 0.74],
    [0.26, 0.85],
    [0.205, 0.94],
    [0.18, 1],
  ];
  const lip = (a: number, y: number) =>
    y > 0.9 ? h * 0.045 * broad(a * 1 + 2) * ((y - 0.9) / 0.1) : 0;
  const point = (a: number, k: number, y: number, out = 0): V3 => {
    const r =
      w * k * (1 + 0.13 * broad(a) + 0.075 * gully(a + y * 0.5) * (1.1 - y)) +
      out;
    return [Math.sin(a) * r, y * h + lip(a, y), Math.cos(a) * r];
  };
  const ring = (k: number, y: number) =>
    Array.from({ length: n }, (_, i) => point((i / n) * TAU, k, y));
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: h * 0.45,
    y1: h * 1.02,
    crack: 0.14,
    gloss: 0.12,
    tall: 5,
  });
  kit.loft(
    profile.map(([k, y]) => ring(k, y)),
    { smooth: true, top: false },
  );
  kit.paint({
    color: 0x8a1c0a,
    color2: 0xffb040,
    y0: h * 1.02,
    y1: h * 0.93,
    glow: 0.9,
  });
  kit.loft([ring(0.18, 1), ring(0.12, 0.93)], { top: false });
  kit.paint({ color: 0xffcf5a, glow: 1 });
  kit.loft([ring(0.12, 0.93), ring(0.115, 0.932)], {});
  // Lava that finds its way down the gullies, thin and bright above, broad and dull below
  const rivers = 5;
  for (let q = 0; q < rivers; q++) {
    const start = (q / rivers) * TAU + rand() * 0.7,
      reach = q % 2 ? between(rand, 0.35, 0.6) : 0,
      steps = 16;
    let a = start;
    const path = Array.from({ length: steps + 1 }, (_, i) => {
      const y = 1 - (i / steps) * (1 - reach);
      let s = 0;
      while (s < profile.length - 2 && profile[s + 1][1] < y) s++;
      const [k0, y0] = profile[s],
        [k1, y1] = profile[s + 1];
      const k = k0 + ((k1 - k0) * (y - y0)) / (y1 - y0);
      a += (rand() - 0.5) * 0.13;
      const half =
        (h *
          (0.007 + 0.012 * (1 - y)) *
          (reach ? 1 - (i / steps) ** 3 * 0.9 : 1)) /
        (w * k);
      return [
        point(a + half, k, y, h * 0.006),
        point(a - half, k, y, h * 0.006),
        y,
      ] as const;
    });
    for (let i = 0; i < steps; i++) {
      const [r0, l0, y] = path[i],
        [r1, l1] = path[i + 1];
      kit.paint({
        color: HOT[Math.min(5, Math.floor((1 - y) * 7))],
        glow: 0.92,
        pulse: (i % 8) / 8 + 0.03,
      });
      kit.quad(l1, r1, r0, l0);
    }
  }
  // A fountain at the mouth, and a column of ash that leans with the wind
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rand(),
      reach = h * between(rand, 0.02, 0.09),
      top = h * between(rand, 0.06, 0.15);
    const p = Array.from({ length: 6 }, (_, k): V3 => {
      const t = k / 5;
      return [
        Math.sin(a) * reach * t,
        h * 0.93 + top * Math.sin(t * 2.6),
        Math.cos(a) * reach * t,
      ];
    });
    kit.paint({
      color: 0xff5a14,
      color2: 0xffd060,
      y0: h * 0.95,
      y1: h * 1.08,
      glow: 1,
      pulse: (i + 1) / 10,
    });
    kit.tube(p, (t) => h * 0.009 * (1 - t * 0.8), 4);
  }
  const wind = rand() * TAU;
  for (let i = 0; i < 6; i++) {
    const t = i / 5,
      s = h * (0.055 + 0.075 * t),
      o = h * 0.3 * t * t;
    kit.paint({
      color: i < 2 ? 0xa03c22 : 0x4a3040,
      color2: i < 2 ? 0x553040 : 0x6a5468,
      y0: -s,
      y1: s * 0.8,
      gloss: 0,
    });
    local(
      kit,
      at(
        Math.sin(wind) * o,
        h * (1.08 + 0.42 * t),
        Math.cos(wind) * o,
        rand() * TAU,
      ),
      () => kit.rock([s * 1.15, s, s], 2, rand, 0.16, true),
    );
  }
};
/** A torn cliff with lava falling over its edge into the sea. */
export const mesa: Sculpt = (kit, look, rand, h) => {
  const n = 30,
    edge = ripple(rand, [3, 5, 8]),
    fine = ripple(rand, [9, 14]);
  const levels: [number, number][] = [
    [1.12, -1.6],
    [1.06, -0.5],
    [1, 0.2],
    [0.95, 0.3],
    [0.9, 0.62],
    [0.82, 0.72],
    [0.78, 0.94],
    [0.72, 1],
  ];
  const point = (a: number, k: number, y: number, out = 0): V3 => {
    const r = h * 0.95 * k * (1 + 0.16 * edge(a) + 0.07 * fine(a + y)) + out;
    const top = y > 0.6 ? h * 0.13 * edge(a * 1 + 4) : 0;
    return [Math.sin(a) * r * 1.5, y * h + top, Math.cos(a) * r * 0.85];
  };
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: -h * 0.6,
    y1: h * 1.05,
    crack: 0.22,
    gloss: 0.15,
    tall: 4,
  });
  kit.loft(
    levels.map(([k, y]) =>
      Array.from({ length: n }, (_, i) => point((i / n) * TAU, k, y)),
    ),
  );
  // The falls face the arena
  for (const middle of [between(rand, -0.75, -0.4), between(rand, 0.25, 0.7)]) {
    const half = between(rand, 0.045, 0.07);
    for (let l = levels.length - 1; l > 0; l--) {
      const [k1, y1] = levels[l],
        [k0, y0] = levels[l - 1];
      kit.paint({
        color: HOT[Math.min(5, levels.length + 1 - l)],
        color2: HOT[Math.min(5, levels.length - l)],
        y0: y0 * h,
        y1: y1 * h,
        glow: 0.9,
        pulse: (levels.length - l) / 8,
      });
      for (let s = 0; s < 3; s++) {
        const a = middle + half * ((s / 3) * 2 - 1),
          b = middle + half * (((s + 1) / 3) * 2 - 1);
        const o = h * 0.03;
        kit.quad(
          point(a, k0, y0, o),
          point(b, k0, y0, o),
          point(b, k1, y1, o),
          point(a, k1, y1, o),
        );
      }
    }
  }
  bloom(kit, look, rand, h * 0.32, h * 0.55, h * 0.8, h * 0.45);
};
/** A cluster of crystals in the contrast colour of the place. */
function bloom(
  kit: Kit,
  look: Look,
  rand: Rand,
  size: number,
  x: number,
  y: number,
  z: number,
) {
  for (let i = 0; i < 5; i++) {
    const s = size * (i ? between(rand, 0.4, 0.75) : 1);
    kit.paint({
      color: look.accent,
      color2: 0xf2e8ff,
      y0: s * 0.3,
      y1: s * 1.3,
      clear: 0.9,
      gloss: 1,
      glow: 0.12,
    });
    local(
      kit,
      at(
        x,
        y,
        z,
        (i / 5) * TAU + rand(),
        1,
        i ? between(rand, 0.35, 0.75) : 0.1,
      ),
      () => kit.crystal(s, s * 0.14, rand, 6),
    );
  }
}
/** A natural bridge of rock, still dripping. */
export const stoneArch: Sculpt = (kit, look, rand, h) => {
  const wob = ripple(rand, [3, 5, 9]);
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: 0,
    y1: h,
    crack: 0.6,
    gloss: 0.15,
  });
  const path = arc(h * 0.72, -0.35, Math.PI + 0.35, 20).map(
    ([x, y], i): V3 => [
      x * 1.15 + wob(i * 0.4) * h * 0.04,
      y * 1.25,
      wob(i * 0.3 + 2) * h * 0.07,
    ],
  );
  kit.tube(
    path,
    (t) => h * (0.1 + 0.2 * Math.abs(t - 0.5) ** 1.2 * 2 + 0.022 * wob(t * 9)),
    9,
  );
  for (let i = 0; i < 4; i++) {
    const p = path[7 + i * 2],
      long = h * between(rand, 0.12, 0.34);
    kit.paint({
      color: HOT[2],
      color2: HOT[0],
      y0: p[1] - long,
      y1: p[1],
      glow: 1,
      pulse: (i + 1) / 5,
    });
    kit.tube(
      [
        [p[0], p[1] - h * 0.07, p[2]],
        [p[0], p[1] - h * 0.07 - long, p[2]],
      ],
      (t) => h * 0.012 * (1.4 - t),
      5,
    );
  }
  bloom(kit, look, rand, h * 0.26, h * 0.62, -h * 0.05, h * 0.3);
};
export const spire: Sculpt = (kit, look, rand, h) => {
  const n = 7,
    lean = between(rand, -0.16, 0.16) * h,
    turn = rand() * TAU;
  kit.paint({ color: look.rock, color2: look.rock2, y0: 0, y1: h, crack: 0.6 });
  const wob = Array.from({ length: n }, () => between(rand, 0.7, 1.25));
  const r = h * 0.17;
  kit.loft(
    [
      [1.3, 0],
      [0.95, 0.25],
      [0.72, 0.5],
      [0.5, 0.78],
      [0.12, 1],
    ].map(([k, y]) =>
      Kit.ring(
        n,
        (i) => r * k * wob[i],
        y * h,
        turn + y * 0.9,
        lean * y * y,
        lean * 0.6 * y,
      ),
    ),
  );
};
export const columns: Sculpt = (kit, look, rand, h) => {
  // Basalt organ pipes
  const s = h * 0.13;
  bloom(kit, look, rand, h * 0.36, h * 0.3, h * 0.02, h * 0.36);
  for (let q = -2; q <= 2; q++)
    for (let r = -2; r <= 2; r++) {
      const d = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (d > 2 || rand() < 0.12) continue;
      const y = h * (1 - d * 0.27) * between(rand, 0.75, 1.05);
      kit.paint({
        color: look.rock,
        color2: look.rock2,
        y0: 0,
        y1: h,
        crack: 0.5,
      });
      const x = s * 1.74 * (q + r / 2),
        z = s * 1.5 * r;
      kit.loft([
        Kit.ring(6, s * 0.97, -1, 0, x, z),
        Kit.ring(6, s * 0.97, y - 0.1 * s, 0, x, z),
        Kit.ring(6, s * 0.8, y, 0, x, z),
      ]);
    }
};
const ice = (look: Look): Paint => ({
  color: look.rock,
  color2: look.rock2,
  y0: 0,
  y1: 12,
  clear: 0.85,
  gloss: 1,
});
export const crystals: Sculpt = (kit, look, rand, h) => {
  const n = 6 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const main = i === 0,
      a = (i / n) * TAU + rand(),
      d = main ? 0 : h * between(rand, 0.1, 0.22);
    const size = main ? h : h * between(rand, 0.28, 0.66);
    kit.paint({ ...ice(look), y1: size });
    local(
      kit,
      at(
        Math.sin(a) * d,
        -0.4,
        Math.cos(a) * d,
        a,
        1,
        main ? 0.05 : between(rand, 0.18, 0.5),
      ),
      () => kit.crystal(size, size * between(rand, 0.09, 0.14), rand, 6),
    );
  }
};
export const cathedral: Sculpt = (kit, look, rand, h) => {
  // A nave of paired crystals that lean together, under one great spire
  for (let i = 0; i < 4; i++)
    for (const s of [-1, 1]) {
      const z = (i - 1.5) * h * 0.24,
        tall = h * (0.62 + 0.1 * Math.sin(i * 1.4));
      kit.paint({ ...ice(look), y1: tall });
      local(kit, at(s * h * 0.23, -0.3, z, 0, 1, 0, s * 0.34), () =>
        kit.crystal(tall, h * 0.055, rand, 6),
      );
    }
  kit.paint({ ...ice(look), y1: h });
  local(kit, at(0, -0.3, -h * 0.62), () =>
    kit.crystal(h * 1.12, h * 0.1, rand, 6),
  );
  for (const s of [-1, 1])
    local(kit, at(s * h * 0.17, -0.3, -h * 0.58, 0, 1, 0, -s * 0.12), () =>
      kit.crystal(h * 0.72, h * 0.06, rand, 6),
    );
  kit.paint({ color: 0xd8fbff, glow: 0.8 });
  local(kit, at(0, h * 0.3, -h * 0.3), () =>
    kit.rock([h * 0.04, h * 0.08, h * 0.04], 0, rand, 0),
  );
};
export const crane: Sculpt = (kit, look, rand, h) => {
  const w = h * 0.055,
    steel: Paint = {
      color: look.rock,
      color2: look.rock2,
      y0: 0,
      y1: h,
      gloss: 0.4,
    };
  const lattice = (length: number, half: number, bays: number) => {
    const c: [number, number][] = [
      [-half, half],
      [half, half],
      [half, -half],
      [-half, -half],
    ];
    kit.paint(steel);
    for (const [x, z] of c) kit.bar([x, 0, z], [x, length, z], half * 0.24);
    for (let i = 0; i < bays; i++) {
      const y0 = (i / bays) * length,
        y1 = ((i + 1) / bays) * length;
      c.forEach(([x, z], k) => {
        const [u, v] = c[(k + 1) % 4];
        const flip = (i + k) % 2;
        kit.bar(
          flip ? [x, y0, z] : [u, y0, v],
          flip ? [u, y1, v] : [x, y1, z],
          half * 0.13,
        );
      });
    }
  };
  kit.paint({ color: 0x2c2a2c, color2: 0x4a4644, y1: 2 });
  kit.box(w * 6, 1.2, w * 6, 0.2);
  lattice(h * 0.86, w, 7);
  // Slewing ring, cab, jib and counterweight
  local(kit, at(0, h * 0.86, 0, rand() * TAU), () => {
    kit.paint({ color: 0x2c2a2c, gloss: 0.5 });
    kit.box(w * 3, w * 0.9, w * 3, w * 0.15);
    kit.paint({ color: look.rock2, gloss: 0.5 });
    local(kit, at(w * 2, w * 0.6, w * 1.2), () =>
      kit.box(w * 1.8, w * 2, w * 1.8, w * 0.25),
    );
    kit.paint({ color: 0xffe9a0, glow: 0.8 });
    local(kit, at(w * 2, w * 1.3, w * 2.13), () =>
      kit.box(w * 1.3, w * 0.8, 0.1),
    );
    local(kit, at(0, w * 1.6, 0, 0, 1, 0, -Math.PI / 2), () =>
      lattice(h * 0.72, w * 0.75, 7),
    );
    local(kit, at(0, w * 1.6, 0, 0, 1, 0, Math.PI / 2), () =>
      lattice(h * 0.24, w * 0.75, 2),
    );
    kit.paint({ color: 0x3a3638 });
    local(kit, at(-h * 0.23, -w * 1.2, 0), () =>
      kit.box(w * 3, w * 3, w * 2.6, w * 0.3),
    );
    kit.paint(steel);
    kit.bar([0, w * 2, 0], [0, h * 0.2, 0], w * 0.3);
    kit.bar([0, h * 0.2, 0], [h * 0.62, w * 2.2, 0], w * 0.1);
    kit.bar([0, h * 0.2, 0], [-h * 0.22, w * 2.2, 0], w * 0.1);
    kit.paint({ color: 0xff4a2a, glow: 1, pulse: 0.5 });
    local(kit, at(0, h * 0.2, 0), () => kit.box(w * 0.7, w * 0.7, w * 0.7));
    local(kit, at(h * 0.72, w * 2.3, 0), () =>
      kit.box(w * 0.7, w * 0.7, w * 0.7),
    );
    // Load on its cable
    const x = h * between(rand, 0.4, 0.62),
      y = -h * between(rand, 0.2, 0.42);
    kit.paint({ color: 0x1c1a1c });
    kit.bar([x, w, 0], [x, y, 0], 0.09);
    kit.paint({ color: 0x8c3d22, color2: 0xb3522c, gloss: 0.3 });
    local(kit, at(x, y - w * 3, 0, rand()), () =>
      kit.box(w * 5.5, w * 3, w * 3, w * 0.12),
    );
  });
};
export const depot: Sculpt = (kit, _look, rand, h) => {
  const shades = [0x8c3d22, 0x3d5a66, 0xb98718, 0x4a4644, 0x6b6a3a];
  const s = h * 0.3;
  for (let i = 0; i < 6; i++) {
    const level = i < 3 ? 0 : i < 5 ? 1 : 2,
      spot = i < 3 ? i - 1 : i < 5 ? i - 3.5 : 0.1;
    const c = shades[Math.floor(rand() * shades.length)];
    kit.paint({ color: c, color2: c, gloss: 0.3, crack: 0 });
    local(
      kit,
      at(
        (rand() - 0.5) * s * 0.4,
        level * s,
        spot * s * 1.12,
        (rand() - 0.5) * 0.14,
      ),
      () => {
        kit.box(s * 2.5, s * 0.97, s, s * 0.05);
        kit.paint({ color: 0x1c1a1c });
        for (const x of [-0.8, 0, 0.8]) {
          local(kit, at(x * s, s * 0.08, 0), () =>
            kit.box(s * 0.07, s * 0.8, s * 1.02),
          );
        }
      },
    );
  }
  kit.paint({ color: 0xffd04a, glow: 1, pulse: 0.25 });
  local(kit, at(0, s * 3, 0), () => kit.box(0.4, 0.5, 0.4));
};
export const arches: Sculpt = (kit, look, rand, h) => {
  // Prominences: ropes of light that leave the surface and return
  for (let i = 0; i < 3; i++) {
    const r = h * (0.95 - i * 0.24),
      tilt = (i - 1) * 0.3 + (rand() - 0.5) * 0.2;
    local(
      kit,
      at(
        (rand() - 0.5) * 3,
        -1,
        (rand() - 0.5) * 3,
        i * 0.5 + rand() * 0.4,
        1,
        tilt,
      ),
      () => {
        for (let k = 0; k < 3; k++) {
          // Each prominence is three strands twisted together
          kit.paint({
            color: k ? 0xff7a12 : 0xffc23a,
            color2: k ? 0xffb52e : 0xfff0b0,
            y0: 0,
            y1: r,
            glow: 1,
            pulse: k ? 0 : (i + 1) / 4,
          });
          const path = arc(r, 0, Math.PI, 24).map(([x, y, z], j): V3 => {
            const w = j * 0.55 + k * 2.1 + i,
              o = h * 0.03 * Math.sin((j / 24) * Math.PI);
            return [
              x + Math.cos(w) * o * (x / r),
              y + Math.cos(w) * o,
              z + Math.sin(w) * o * 1.6,
            ];
          });
          kit.tube(
            path,
            (t) => h * 0.02 * (0.7 + 2 * Math.abs(t - 0.5)) * (k ? 0.8 : 1.2),
            5,
          );
        }
      },
    );
  }
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: 0,
    y1: h * 0.2,
    gloss: 0.8,
  });
  for (const s of [-1, 1])
    local(kit, at(s * h * 0.93, 0, 0), () =>
      kit.lathe(
        [
          [h * 0.16, -1],
          [h * 0.13, h * 0.04],
          [h * 0.07, h * 0.12],
          [h * 0.05, h * 0.14],
        ],
        9,
        { smooth: false },
      ),
    );
};
export const sunDial: Sculpt = (kit, look, rand, h) => {
  // Golden mirror petals around a burning heart
  const n = 16;
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: 0,
    y1: h * 0.5,
    gloss: 0.9,
  });
  kit.lathe(
    [
      [h * 0.16, -0.5],
      [h * 0.1, h * 0.1],
      [h * 0.05, h * 0.4],
      [h * 0.07, h * 0.5],
    ],
    8,
    { smooth: false },
  );
  local(kit, at(0, h * 0.62, 0, rand(), 1, 0.25), () => {
    for (let i = 0; i < n; i++)
      local(kit, at(0, 0, 0, 0, 1, 0, (i / n) * TAU), () => {
        const long = i % 2 ? 0.47 : 0.34;
        kit.paint({
          color: i % 2 ? 0xc9861f : 0xff9c1c,
          color2: 0xffe39a,
          y0: h * 0.12,
          y1: h * long,
          gloss: 1,
          glow: i % 2 ? 0 : 0.35,
        });
        const w = h * (i % 2 ? 0.045 : 0.05);
        const a: V3 = [0, h * 0.12, 0.1],
          b: V3 = [w, h * 0.28, h * 0.05],
          c: V3 = [0, h * long, h * 0.12],
          d: V3 = [-w, h * 0.28, h * 0.05],
          m: V3 = [0, h * 0.27, 0];
        kit.tri(a, b, m).tri(b, c, m).tri(c, d, m).tri(d, a, m);
        kit.tri(b, a, m).tri(c, b, m).tri(d, c, m).tri(a, d, m);
      });
    kit.paint({ color: 0xffdf80, glow: 1 });
    kit.rock([h * 0.11, h * 0.11, h * 0.11], 2, rand, 0, true);
  });
};
export const serac: Sculpt = (kit, look, rand, h) => {
  // Terraced glacier cliffs with frozen falls
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const n = 8,
      r = h * (0.5 - i * 0.1),
      y = i * h * 0.22,
      top = y + h * between(rand, 0.24, 0.36);
    const wob = Array.from({ length: n }, () => between(rand, 0.72, 1.2));
    const x = (rand() - 0.5) * h * 0.2,
      z = (rand() - 0.5) * h * 0.2;
    kit.paint({
      color: look.rock,
      color2: look.rock2,
      y0: y,
      y1: top,
      clear: 0.55,
      gloss: 0.6,
    });
    kit.loft(
      [
        Kit.ring(n, (k) => r * wob[k] * 0.93, y - 1, 0, x, z),
        Kit.ring(n, (k) => r * wob[k], top - h * 0.05, 0.08, x, z),
      ],
      { top: false },
    );
    kit.paint({ color: 0xf4fffc, gloss: 0.3 });
    kit.loft([
      Kit.ring(n, (k) => r * wob[k] * 1.03, top - h * 0.05, 0.08, x, z),
      Kit.ring(n, (k) => r * wob[k] * 0.98, top, 0.08, x, z),
      Kit.ring(n, (k) => r * wob[k] * 0.6, top + h * 0.03, 0.08, x, z),
    ]);
  }
  kit.paint({
    color: look.glow,
    color2: 0xe8fffa,
    y0: 0,
    y1: h * 0.7,
    glow: 0.5,
    clear: 1,
    pulse: 0.4,
  });
  const a = rand() * TAU;
  for (let i = 0; i < 3; i++)
    local(
      kit,
      at(
        Math.sin(a + i * 0.35) * h * 0.47,
        0,
        Math.cos(a + i * 0.35) * h * 0.47,
        a,
      ),
      () =>
        kit.loft([
          Kit.ring(5, 0.5, -3),
          Kit.ring(5, 0.3, h * 0.3),
          Kit.ring(5, 0.1, h * 0.5),
        ]),
    );
};
export const iceBridge: Sculpt = (kit, look, rand, h) => {
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: 0,
    y1: h,
    clear: 0.7,
    gloss: 0.8,
  });
  const p = arc(h * 0.85, 0, Math.PI, 14).map(
    ([x, y, z], i): V3 => [x, y * 1.05 - 1, z + Math.sin(i) * 0.4],
  );
  kit.tube(
    p,
    (t) =>
      h *
      (0.09 + 0.14 * Math.abs(t - 0.5) ** 1.5 * 2 + 0.03 * Math.sin(t * 31)),
    7,
  );
  for (let i = 3; i < 12; i++) {
    const [x, y, z] = p[i];
    kit.paint({ color: look.rock2, clear: 1, gloss: 1 });
    kit.loft(
      [
        Kit.ring(4, 0.03, y - h * between(rand, 0.18, 0.4), 0, x, z),
        Kit.ring(4, h * 0.022, y - h * 0.05, 0, x, z),
      ],
      { bottom: true },
    );
  }
};
export const boulder: Sculpt = (kit, look, rand, h) => {
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: -h * 0.5,
    y1: h * 0.6,
    crack: 0.5,
    gloss: 0.1,
  });
  kit.rock([h * 0.6, h * 0.45, h * 0.52], 5, rand, 0.2, false, 9);
};
export const mine: Sculpt = (kit, look, rand, h) => {
  // A drill rig and dish bolted to a giant asteroid
  local(kit, at(0, -h * 0.36, 0), () => boulder(kit, look, rand, h * 1.1));
  const steel: Paint = {
    color: 0x4b4f5c,
    color2: 0x9aa0b0,
    y0: 0,
    y1: h * 0.6,
    gloss: 0.6,
  };
  local(kit, at(h * 0.12, h * 0.05, 0, rand() * TAU), () => {
    kit.paint(steel);
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [0, 1.2],
    ])
      kit.bar([x * h * 0.13, 0, z * h * 0.13], [0, h * 0.52, 0], h * 0.02);
    kit.bar([0, -1, 0], [0, h * 0.6, 0], h * 0.03);
    kit.paint({ color: look.rim, glow: 1, pulse: 0.6 });
    local(kit, at(0, h * 0.6, 0), () => kit.box(0.6, 0.6, 0.6));
    kit.paint(steel);
    local(kit, at(h * 0.3, h * 0.06, 0, 0, 1, -0.7), () => {
      kit.lathe(
        [
          [h * 0.02, -h * 0.1],
          [h * 0.03, 0],
          [h * 0.11, h * 0.04],
          [h * 0.16, h * 0.1],
        ],
        12,
        { top: false },
      );
      kit.lathe(
        [
          [h * 0.16, h * 0.1],
          [h * 0.1, h * 0.045],
          [0.02, h * 0.01],
        ],
        12,
        { top: false },
      );
    });
  });
  kit.paint({ color: 0xffe2b0, glow: 1 });
  for (let i = 0; i < 5; i++) {
    const a = rand() * TAU;
    local(
      kit,
      at(
        Math.sin(a) * h * 0.5,
        -h * 0.2 + rand() * h * 0.2,
        Math.cos(a) * h * 0.45,
      ),
      () => kit.box(0.35, 0.35, 0.35),
    );
  }
};
export const coolingTower: Sculpt = (kit, look, _rand, h) => {
  const wall = (y: number) => h * (0.2 + 0.16 * (1.25 * y - 0.95) ** 2 + 0.02);
  const p: [number, number][] = Array.from({ length: 8 }, (_, i) => [
    wall(i / 7),
    (i / 7) * h * 0.85,
  ]);
  kit.paint({ color: look.rock, color2: look.rock2, y0: 0, y1: h, gloss: 0.4 });
  kit.lathe(p, 18, { top: false });
  kit.paint({ color: 0x101a14 });
  kit.lathe(
    [
      [wall(1), h * 0.85],
      [wall(1) * 0.88, h * 0.85],
      [wall(1) * 0.8, h * 0.76],
    ],
    18,
    { top: false },
  );
  kit.paint({ color: look.pitBright, glow: 0.9 });
  kit.lathe(
    [
      [wall(1) * 0.8, h * 0.76],
      [0.01, h * 0.76],
    ],
    18,
    { top: false },
  );
  for (const [i, y] of [0.16, 0.5, 0.72].entries()) {
    kit.paint({
      color: i === 1 ? look.rim : look.accent,
      glow: 1,
      pulse: (i + 1) / 4,
    });
    const r = wall(y / 0.85) + 0.12;
    kit.lathe(
      [
        [r, y * h],
        [r + 0.15, y * h + 0.18],
        [r, y * h + 0.42],
      ],
      18,
      { top: false },
    );
  }
};
export const coil: Sculpt = (kit, look, _rand, h) => {
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: 0,
    y1: h * 0.2,
    gloss: 0.5,
  });
  kit.box(h * 0.4, h * 0.12, h * 0.4, h * 0.02);
  kit.paint({ color: look.accent, color2: 0xfff0d0, glow: 0.95, y1: h * 1.6 });
  kit.lathe(
    [
      [h * 0.045, h * 0.1],
      [h * 0.045, h * 0.82],
    ],
    10,
  );
  for (let i = 0; i < 7; i++) {
    const y = h * (0.18 + i * 0.09),
      r = h * (0.15 - 0.008 * i);
    kit.paint({ color: look.rock2, gloss: 0.8 });
    kit.lathe(
      [
        [r * 0.45, y],
        [r, y + h * 0.01],
        [r, y + h * 0.035],
        [r * 0.45, y + h * 0.045],
      ],
      14,
      { top: false },
    );
  }
  kit.paint({ color: look.rock2, gloss: 1 });
  for (const s of [0, 1, 2]) {
    const a = (s / 3) * TAU;
    kit.bar(
      [Math.sin(a) * h * 0.18, h * 0.1, Math.cos(a) * h * 0.18],
      [Math.sin(a) * h * 0.12, h * 0.85, Math.cos(a) * h * 0.12],
      h * 0.018,
    );
  }
  kit.lathe(
    [
      [h * 0.13, h * 0.84],
      [h * 0.14, h * 0.87],
      [h * 0.05, h * 0.92],
      [h * 0.02, h],
    ],
    14,
  );
};
export const gate: Sculpt = (kit, look, _rand, h) => {
  // A speed gate: twin rings with racing chevrons
  local(kit, at(0, h * 0.46, 0), () => {
    kit.paint({
      color: look.rock,
      color2: look.rock2,
      y0: -h * 0.4,
      y1: h * 0.4,
      gloss: 0.9,
    });
    kit.tube(arc(h * 0.5, 0, TAU * 0.975, 40), h * 0.035, 6, true);
    kit.paint({ color: look.rim, glow: 1 });
    kit.tube(arc(h * 0.445, 0, TAU * 0.975, 40), h * 0.012, 4, true);
    for (let i = 0; i < 12; i++) {
      kit.paint({
        color: i % 2 ? 0xffe0fa : look.rim,
        glow: 1,
        pulse: (i + 1) / 13,
      });
      local(kit, at(0, 0, 0, 0, 1, 0, (i / 12) * TAU), () =>
        local(kit, at(0, h * 0.545, 0), () =>
          kit.box(h * 0.09, h * 0.02, h * 0.075, 0.03),
        ),
      );
    }
  });
};
export const comet: Sculpt = (kit, look, rand, h) => {
  // A captured comet with a banner of light
  const y = h * between(rand, 0.35, 0.6);
  local(kit, at(0, y, 0, (rand() - 0.5) * 0.7, 1, 0, 0.14), () => {
    kit.paint({ color: 0xffe6fb, glow: 0.9 });
    kit.rock([h * 0.09, h * 0.09, h * 0.1], 1, rand, 0.12, true);
    for (let i = 0; i < 4; i++) {
      kit.paint({
        color: i % 2 ? look.rim : 0xb48cff,
        glow: 0.6 - i * 0.08,
        pulse: (i + 1) / 5,
      });
      const o = (i - 1.5) * h * 0.045;
      const p = Array.from({ length: 9 }, (_, k): V3 => {
        const t = k / 8;
        return [
          t * h * (1.5 - Math.abs(i - 1.5) * 0.25),
          Math.sin(t * 5 + i) * h * 0.05 * t + o * (1 + t),
          o * (1 + t * 1.6),
        ];
      });
      kit.tube(p, (t) => h * 0.03 * (1 - t) + 0.02, 4);
    }
  });
};
export const crescent: Sculpt = (kit, look, rand, h) => {
  // A standing crescent moon, cut from obsidian, lit along the inner blade
  const turn = between(rand, -0.5, 0.5);
  local(kit, at(0, h * 0.52, 0, 0, 1, 0, turn), () => {
    const n = 18;
    const outer = Array.from({ length: n + 1 }, (_, i) => {
      const a = -Math.PI * 0.86 + (i / n) * Math.PI * 1.72;
      return [Math.cos(a) * h * 0.5, Math.sin(a) * h * 0.5];
    });
    const inner = outer.map(([, y], i) => {
      const a = -1 + (2 * i) / n;
      return [h * (0.27 - 0.42 * a * a) + 0.06 * h * (1 - a * a), y * 0.93];
    });
    const d = h * 0.05;
    kit.paint({
      color: look.rock,
      color2: look.rock2,
      y0: -h * 0.5,
      y1: h * 0.5,
      gloss: 1,
    });
    for (let i = 0; i < n; i++) {
      const [a, b] = [outer[i], outer[i + 1]],
        [p, q] = [inner[i], inner[i + 1]];
      const f = (v: number[], z: number): V3 => [v[0], v[1], z];
      kit.quad(f(p, d), f(a, d), f(b, d), f(q, d));
      kit.quad(f(a, -d), f(p, -d), f(q, -d), f(b, -d));
      kit.quad(f(a, d), f(a, -d), f(b, -d), f(b, d));
    }
    for (let i = 0; i < n; i++) {
      kit.paint({
        color: look.rim,
        color2: 0xe2ccff,
        y0: -h * 0.4,
        y1: h * 0.4,
        glow: 1,
        pulse: (i + 1) / (n + 1),
      });
      const [p, q] = [inner[i], inner[i + 1]];
      kit.quad(
        [p[0], p[1], -d],
        [p[0], p[1], d],
        [q[0], q[1], d],
        [q[0], q[1], -d],
      );
      const [a, b] = [outer[i], outer[i + 1]],
        k = 0.16;
      const mix2 = (m: number[], o: number[]): [number, number] => [
        m[0] + (o[0] - m[0]) * k,
        m[1] + (o[1] - m[1]) * k,
      ];
      const [u, v] = [mix2(p, a), mix2(q, b)];
      kit.quad(
        [p[0], p[1], d * 1.05],
        [u[0], u[1], d * 1.05],
        [v[0], v[1], d * 1.05],
        [q[0], q[1], d * 1.05],
      );
      kit.quad(
        [u[0], u[1], -d * 1.05],
        [p[0], p[1], -d * 1.05],
        [q[0], q[1], -d * 1.05],
        [v[0], v[1], -d * 1.05],
      );
    }
  });
};
export const obelisk: Sculpt = (kit, look, rand, h) => {
  const w = h * 0.1;
  kit.paint({ color: look.rock, color2: look.rock2, y0: 0, y1: h, gloss: 1 });
  kit.loft([
    Kit.ring(4, w * 1.1, -1, TAU / 8),
    Kit.ring(4, w * 0.8, h * 0.86, TAU / 8),
    Kit.ring(4, 0.02, h, TAU / 8),
  ]);
  kit.paint({ color: look.rim, glow: 1, pulse: rand() * 0.9 + 0.05 });
  for (const s of [0, 1, 2, 3])
    local(kit, at(0, 0, 0, (s / 4) * TAU), () => {
      const o = (y: number) => w * 0.79 - (w * 0.2 * y) / h;
      kit.quad(
        [-0.07, h * 0.1, o(h * 0.1)],
        [0.07, h * 0.1, o(h * 0.1)],
        [0.05, h * 0.8, o(h * 0.8)],
        [-0.05, h * 0.8, o(h * 0.8)],
      );
    });
  local(kit, at(0, h * between(rand, 0.4, 0.6), 0, 0, 1, 0.3), () => {
    kit.paint({ color: look.accent, glow: 0.9 });
    kit.tube(
      Array.from(
        { length: 24 },
        (_, i): V3 => [
          Math.sin((i / 24) * TAU) * h * 0.2,
          0,
          Math.cos((i / 24) * TAU) * h * 0.2,
        ],
      ),
      h * 0.008,
      4,
      true,
    );
  });
};
export const claws: Sculpt = (kit, look, rand, h) => {
  // Claws that hold a captive star
  kit.paint({
    color: look.rock,
    color2: look.rock2,
    y0: 0,
    y1: h * 0.3,
    gloss: 0.7,
  });
  kit.lathe(
    [
      [h * 0.24, -0.6],
      [h * 0.2, h * 0.05],
      [h * 0.09, h * 0.13],
      [h * 0.07, h * 0.26],
      [h * 0.12, h * 0.32],
    ],
    10,
    { smooth: false },
  );
  const turn = rand() * TAU;
  for (let i = 0; i < 4; i++)
    local(kit, at(0, h * 0.62, 0, turn + (i / 4) * TAU), () => {
      kit.paint({
        color: look.rock,
        color2: look.rock2,
        y0: -h * 0.3,
        y1: h * 0.3,
        gloss: 0.9,
      });
      kit.tube(
        arc(h * 0.3, -Math.PI * 0.5, Math.PI * 0.36, 9),
        (t) => h * 0.045 * (1 - t * 0.85),
        5,
      );
    });
  kit.paint({ color: look.pitBright, glow: 1 });
  local(kit, at(0, h * 0.62, 0), () =>
    kit.rock([h * 0.17, h * 0.17, h * 0.17], 2, rand, 0.03, true),
  );
  kit.paint({ color: look.accent, glow: 0.9, pulse: 0.5 });
  local(kit, at(0, h * 0.62, 0, 0, 1, 0.5), () =>
    kit.tube(
      Array.from(
        { length: 20 },
        (_, i): V3 => [
          Math.sin((i / 20) * TAU) * h * 0.24,
          0,
          Math.cos((i / 20) * TAU) * h * 0.24,
        ],
      ),
      h * 0.01,
      4,
      true,
    ),
  );
};
export const pine: Sculpt = (kit, look, rand, h) => {
  // Frost pines: crystal tiers under fresh snow
  kit.paint({ color: look.side });
  kit.lathe(
    [
      [h * 0.05, -0.5],
      [h * 0.03, h * 0.3],
    ],
    6,
    { smooth: false },
  );
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const r = h * (0.3 - i * 0.062),
      y = h * (0.16 + i * 0.19),
      turn = rand() * 2,
      n = 8;
    const jag = (k: number) => r * (k % 2 ? 1 : 0.7);
    kit.paint({
      color: look.rock,
      color2: look.glow,
      y0: y - h * 0.05,
      y1: y + h * 0.2,
      clear: 0.8,
      gloss: 0.8,
    });
    kit.loft(
      [
        Kit.ring(n, 0.05, y + h * 0.03, turn),
        Kit.ring(n, jag, y - h * 0.03, turn),
      ].reverse(),
      { top: false, bottom: false },
    );
    kit.loft(
      [
        Kit.ring(n, 0.04, y + h * 0.02, turn),
        Kit.ring(n, jag, y - h * 0.03, turn),
      ],
      { top: false },
    );
    kit.paint({
      color: 0xa9a2dd,
      color2: 0xe9e4ff,
      y0: y,
      y1: y + h * 0.2,
      gloss: 0.4,
    });
    kit.loft([
      Kit.ring(n, jag, y - h * 0.028, turn),
      Kit.ring(n, (k) => jag(k) * 0.55, y + h * 0.11, turn),
      Kit.ring(n, 0.03, y + h * 0.27, turn),
    ]);
  }
  kit.paint({ color: look.accent, glow: 1, pulse: rand() * 0.9 + 0.05 });
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + rand(),
      y = 0.2 + i * 0.15,
      d = h * (0.27 - i * 0.05);
    local(kit, at(Math.sin(a) * d, h * y, Math.cos(a) * d), () =>
      kit.box(h * 0.034, h * 0.045, h * 0.034),
    );
  }
};
export const flower: Sculpt = (kit, look, rand, h) => {
  for (let ring = 0; ring < 2; ring++)
    for (let i = 0; i < 6; i++) {
      kit.paint({
        color: ring ? look.glow : look.rock,
        color2: look.rock2,
        y0: 0,
        y1: h * 0.6,
        clear: 1,
        gloss: 1,
      });
      local(
        kit,
        at(0, -0.3, 0, ((i + ring * 0.5) / 6) * TAU, 1, ring ? 0.35 : 0.85),
        () => kit.crystal(h * (ring ? 0.85 : 0.65), h * 0.075, rand, 4),
      );
    }
  kit.paint({ color: 0xf6ecff, glow: 0.8 });
  local(kit, at(0, h * 0.2, 0), () =>
    kit.rock([h * 0.07, h * 0.12, h * 0.07], 1, rand, 0, true),
  );
};
export const portal: Sculpt = (kit, look, rand, h) => {
  // The broken frame of a gate, its pieces drifting apart
  const n = 9;
  for (let i = 0; i < n; i++) {
    if (i === 6) continue;
    const a = ((i + 0.5) / n) * TAU,
      r = h * (0.46 + (i % 3) * 0.035);
    local(
      kit,
      at(
        Math.cos(a) * r,
        h * 0.5 + Math.sin(a) * r,
        (rand() - 0.5) * h * 0.1,
        0,
        1,
        (rand() - 0.5) * 0.5,
        a + (rand() - 0.5) * 0.4,
      ),
      () => {
        kit.paint({
          color: look.rock,
          color2: look.rock2,
          crack: 0.5,
          y0: -h * 0.13,
          y1: h * 0.13,
          gloss: 0.4,
        });
        kit.box(h * 0.11, h * 0.27, h * 0.13, h * 0.02, -h * 0.135);
        kit.paint({ color: look.accent, glow: 1, pulse: (i + 1) / (n + 1) });
        local(kit, at(-h * 0.06, 0, 0), () =>
          kit.box(0.12, h * 0.2, h * 0.04, 0, -h * 0.1),
        );
      },
    );
  }
};
export const talon: Sculpt = (kit, look, rand, h) => {
  // Dark thorns that bend toward the arena
  for (let i = 0; i < 3; i++) {
    const s = h * (1 - i * 0.24),
      o = (i - 1) * h * 0.2;
    kit.paint({
      color: look.rock,
      color2: look.rock2,
      y0: 0,
      y1: s,
      crack: 0.6,
      gloss: 0.5,
    });
    const p = Array.from({ length: 8 }, (_, k): V3 => {
      const t = k / 7;
      return [
        o * (1 - t * 0.4),
        s * Math.sin(t * 1.9) - 1,
        -s * 0.45 * (1 - Math.cos(t * 1.9)) + rand() * 0.3,
      ];
    });
    kit.tube(p, (t) => s * 0.1 * (1 - t) ** 0.8 + 0.03, 6);
  }
};

type Place = {
  draw: Sculpt;
  /** How many around the arena, distance beyond the rim, height range. */
  count: number;
  from: number;
  to: number;
  low: number;
  high: number;
  island?: number;
  sink?: number;
};
/** Near pieces give rhythm along the rim. Far ones are large and stand on the horizon. */
const SETS: Record<Arena, Place[]> = {
  lava: [
    { draw: volcano, count: 5, from: 56, to: 96, low: 60, high: 72, sink: 46 },
    { draw: mesa, count: 5, from: 40, to: 58, low: 13, high: 17, sink: 6 },
    { draw: stoneArch, count: 4, from: 13, to: 17, low: 9, high: 11, sink: 2 },
    { draw: spire, count: 9, from: 14, to: 34, low: 9, high: 17, sink: 4 },
    {
      draw: columns,
      count: 7,
      from: 12,
      to: 20,
      low: 5,
      high: 8,
      island: 0.62,
      sink: 1.5,
    },
  ],
  ice: [
    {
      draw: cathedral,
      count: 4,
      from: 24,
      to: 36,
      low: 19,
      high: 24,
      island: 0.78,
      sink: 2,
    },
    {
      draw: crystals,
      count: 13,
      from: 12,
      to: 26,
      low: 8,
      high: 15,
      island: 0.4,
      sink: 2,
    },
    { draw: crystals, count: 7, from: 52, to: 86, low: 62, high: 82, sink: 46 },
  ],
  crumble: [
    {
      draw: crane,
      count: 6,
      from: 27,
      to: 48,
      low: 19,
      high: 28,
      island: 0.3,
      sink: 3,
    },
    {
      draw: depot,
      count: 7,
      from: 13,
      to: 24,
      low: 6,
      high: 9,
      island: 0.72,
      sink: 1.6,
    },
  ],
  solar: [
    { draw: arches, count: 5, from: 30, to: 58, low: 17, high: 27, sink: 4 },
    {
      draw: sunDial,
      count: 9,
      from: 13,
      to: 24,
      low: 9,
      high: 13,
      island: 0.36,
      sink: 1.5,
    },
  ],
  glacier: [
    {
      draw: serac,
      count: 9,
      from: 16,
      to: 46,
      low: 13,
      high: 24,
      island: 0.62,
      sink: 2.5,
    },
    { draw: iceBridge, count: 5, from: 16, to: 34, low: 10, high: 15, sink: 3 },
  ],
  meteor: [
    { draw: mine, count: 4, from: 20, to: 32, low: 13, high: 18, sink: -2 },
    { draw: boulder, count: 13, from: 14, to: 56, low: 6, high: 18, sink: -3 },
  ],
  reactor: [
    {
      draw: coolingTower,
      count: 5,
      from: 24,
      to: 52,
      low: 20,
      high: 30,
      island: 0.44,
      sink: 4,
    },
    {
      draw: coil,
      count: 9,
      from: 12,
      to: 20,
      low: 9,
      high: 12,
      island: 0.42,
      sink: 1.5,
    },
  ],
  comet: [
    { draw: gate, count: 8, from: 15, to: 30, low: 14, high: 19, sink: 2 },
    { draw: comet, count: 9, from: 18, to: 60, low: 14, high: 24, sink: 0 },
  ],
  eclipse: [
    {
      draw: crescent,
      count: 6,
      from: 20,
      to: 44,
      low: 18,
      high: 28,
      island: 0.3,
      sink: 3,
    },
    {
      draw: obelisk,
      count: 10,
      from: 12,
      to: 22,
      low: 9,
      high: 14,
      island: 0.28,
      sink: 1.5,
    },
  ],
  core: [
    {
      draw: claws,
      count: 7,
      from: 16,
      to: 34,
      low: 13,
      high: 20,
      island: 0.42,
      sink: 2,
    },
    {
      draw: coil,
      count: 7,
      from: 12,
      to: 20,
      low: 8,
      high: 11,
      island: 0.42,
      sink: 1.5,
    },
  ],
  frost: [
    {
      draw: pine,
      count: 24,
      from: 12,
      to: 34,
      low: 8,
      high: 15,
      island: 0.44,
      sink: 1.8,
    },
    {
      draw: flower,
      count: 6,
      from: 14,
      to: 24,
      low: 7,
      high: 11,
      island: 0.5,
      sink: 1.5,
    },
    { draw: crystals, count: 5, from: 52, to: 80, low: 60, high: 76, sink: 46 },
  ],
  void: [
    { draw: portal, count: 5, from: 20, to: 42, low: 17, high: 26, sink: 2 },
    { draw: talon, count: 12, from: 12, to: 24, low: 9, high: 15, sink: 3 },
  ],
};
export const SECTORS = 6;

/**
 * All scenery of an arena, cut into sectors so the camera only draws what it can see.
 * It stops after each piece, so the caller can spread the work over several frames.
 */
export function* buildStructures(arena: Arena, look: Look, outer: number) {
  const rand = random(977 + arena.length * 31 + arena.charCodeAt(0) * 7);
  const kits = Array.from({ length: SECTORS }, () => new Kit());
  const kitAt = (a: number) =>
    kits[Math.floor((((a % TAU) + TAU) % TAU) / (TAU / SECTORS)) % SECTORS];
  for (const [k, set] of SETS[arena].entries()) {
    for (let i = 0; i < set.count; i++) {
      // The largest kind starts at a fixed place, so every round opens on a landmark.
      const jitter = k || i ? (rand() - 0.5) * 0.5 : 0;
      const a = ((i + 0.5 * (k % 2) + jitter) / set.count) * TAU + 1.32,
        r = outer + between(rand, set.from, set.to),
        h = between(rand, set.low, set.high);
      const kit = kitAt(a),
        y = -(set.sink ?? 0) - rand() * 1.5;
      // Structures face the arena: their +z looks at the middle.
      kit.place(
        at(
          Math.sin(a) * r,
          y,
          Math.cos(a) * r,
          a + Math.PI + (rand() - 0.5) * 0.5,
        ),
      );
      if (set.island) island(kit, look, rand, h * set.island);
      set.draw(kit, look, rand, h);
      yield;
    }
  }
  if (arena === "comet") {
    // A ribbon of light that swings around the whole speedway
    const point = (a: number, o: number, up = 0): V3 => {
      const r = outer + 15 + 4 * Math.sin(a * 2) + o;
      return [
        Math.sin(a) * r,
        5.5 + 4 * Math.sin(a * 3 + 1) + up,
        Math.cos(a) * r,
      ];
    };
    const steps = 120;
    for (let i = 0; i < steps; i += 5) {
      const kit = kitAt(((i + 2.5) / steps) * TAU);
      kit.place(at(0, 0, 0));
      const run = (o: number, up: number) =>
        Array.from({ length: 6 }, (_, k) =>
          point(((i + k) / steps) * TAU, o, up),
        );
      kit.paint({
        color: look.rock,
        color2: look.rock2,
        y0: 0,
        y1: 10,
        gloss: 1,
      });
      kit.tube(run(-1.1, 0), 0.2, 5).tube(run(1.1, 0.35), 0.2, 5);
      for (let k = 0; k < 5; k++) {
        const a = ((i + k) / steps) * TAU,
          b = ((i + k + 0.62) / steps) * TAU;
        kit.paint({
          color: (i + k) % 3 ? look.rim : 0xb48cff,
          glow: 1,
          pulse: 0.02 + (((i + k) * 3) % 40) / 41,
        });
        const q: V3[] = [
          point(a, -0.8),
          point(b, -0.8),
          point(b, 0.8, 0.26),
          point(a, 0.8, 0.26),
        ];
        kit.quad(q[0], q[1], q[2], q[3]).quad(q[3], q[2], q[1], q[0]);
      }
    }
  }
  // Floating pieces turn slowly around the platform, below and beside it.
  const icy = ["ice", "frost", "floes"].includes(look.surface);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU + rand() * 0.1,
      r = outer + between(rand, 7, 42),
      kit = kitAt(a);
    const y = i % 4 === 0 ? between(rand, 2, 11) : between(rand, -13, -2.5);
    const s = i % 4 === 0 ? between(rand, 0.4, 1.1) : between(rand, 0.8, 2.8);
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    kit.place(at(x, y, z, rand() * 6)).move(x, y, FIX.float, z);
    kit.paint({
      color: look.rock,
      color2: look.rock2,
      y0: -1,
      y1: 1,
      crack: 0.8,
      clear: icy ? 0.6 : 0,
      gloss: icy ? 0.8 : 0.2,
    });
    if (arena === "crumble" || arena === "reactor" || arena === "core")
      kit.box(s * 1.7, s * 0.5, s * 1.4, s * 0.12);
    else kit.rock([s, s * 0.75, s * 0.85], 1, rand, 0.25);
    kit.move(0, 0, FIX.none, 0);
    if (i % 8 === 7) yield;
  }
  const sectors: T.BufferGeometry[] = [];
  for (const kit of kits) {
    sectors.push(kit.geometry());
    yield;
  }
  return sectors;
}
