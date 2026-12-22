import type { Arena } from "../../../sim/types";
import type { Solid } from "../../../sim/stage";
import { random } from "../../paint";
import { at, Kit, TAU } from "../kit";
import type { Look } from "../looks";
import type { Land } from "./land";
import { packSeed } from "./land";

type V3 = [number, number, number];
/** Everything about one solid. Local z points backward, x to the right, y = 0 is the floor. */
type Job = {
  kit: Kit;
  look: Look;
  s: Solid;
  rand: () => number;
  /** Does work at a place inside the solid: x, y, z, turn, scale, tilt x, tilt z. */
  put(
    place: [number, number, number, number?, number?, number?, number?],
    work: () => void,
  ): void;
  n: number;
};
type Draw = (j: Job) => void;

/** A box with round corners seen from above, as a stack of [inset, height]. */
function pillow(kit: Kit, hx: number, hz: number, r: number, levels: [inset: number, y: number][], smooth = false) {
  const ring = (inset: number, y: number): V3[] => {
    const out: V3[] = [],
      c = Math.max(0.02, r - inset * 0.4);
    const x = hx - inset - c,
      z = hz - inset - c;
    for (const [sx, sz, a] of [
      [1, 1, 0],
      [1, -1, 1],
      [-1, -1, 2],
      [-1, 1, 3],
    ])
      for (let i = 0; i < 3; i++) {
        const t = (a + i / 2) * (TAU / 4);
        out.push([sx * x + Math.sin(t) * c, y, sz * z + Math.cos(t) * c]);
      }
    return out;
  };
  kit.loft(
    levels.map(([inset, y]) => ring(inset, y)),
    { smooth },
  );
}
const SKIRT = -1.1;

const iceBlock: Draw = ({ kit, look, s, rand, put }) => {
  const { hx, hz, h } = s;
  // A block of clear ice, sawn and stacked, with snow on top. Its foot is exactly the solid.
  kit.paint({ color: 0x1a5f9c, color2: 0x9fe6ff, y0: -0.4, y1: h, clear: 0.85, gloss: 1 });
  pillow(kit, hx, hz, 0.5, [[0, SKIRT], [0, h * 0.5], [0.16, h * 0.56], [0.16, h * 0.6]]);
  const k = 0.12 + rand() * 0.1;
  put([k, h * 0.6, -k, 0.1], () => pillow(kit, hx - 0.45, hz - 0.45, 0.45, [[0.1, 0], [0, 0.14], [0, h * 0.32], [0.16, h * 0.38]]));
  // Bright saw lines and trapped light
  kit.paint({ color: 0xd8f8ff, glow: 0.35, gloss: 1 });
  for (const y of [h * 0.17, h * 0.34]) pillow(kit, hx + 0.012, hz + 0.012, 0.5, [[0.03, y - 0.05], [0, y], [0.03, y + 0.05]]);
  kit.paint({ color: 0xcfe4f6, color2: 0xffffff, y0: 0, y1: 0.5, gloss: 0.3 });
  put([k, h * 0.96, -k, 0.1], () => pillow(kit, hx - 0.5, hz - 0.5, 0.6, [[0.12, -0.1], [-0.05, 0.06], [0.05, 0.28], [0.5, 0.44], [1.2, 0.5]], true));
  // Drifts at the foot and icicles under the snow
  for (let i = 0; i < 10; i++) {
    const side = i % 4,
      t = (rand() - 0.5) * 1.5;
    const x = side < 2 ? t * (hx - 0.6) : (side === 2 ? 1 : -1) * (hx - 0.36),
      z = side < 2 ? (side ? 1 : -1) * (hz - 0.36) : t * (hz - 0.6);
    kit.paint({ color: 0xeefaff, clear: 0.7, gloss: 1 });
    put([x + k, h * 0.96, z - k, 0, 1, Math.PI], () => kit.lathe([[0.11, 0], [0.07, 0.3], [0.01, 0.5 + rand() * 0.4]], 5));
  }
  kit.paint({ color: look.accent, glow: 0.9 });
  put([0, h * 0.42, 0], () => kit.box(hx * 0.5, h * 0.1, hz * 0.5, 0.1));
};
const iceBoulder: Draw = ({ kit, s, rand, put }) => {
  const r = s.hx,
    { h } = s;
  kit.paint({ color: 0x0f6f7a, color2: 0xa8f7ea, y0: -0.3, y1: h * 0.8, clear: 0.9, gloss: 1 });
  const jag = (k: number, a: number) => (i: number) => r * k * (1 - a * ((i * 7) % 5) * 0.05);
  kit.loft([
    Kit.ring(11, r, SKIRT),
    Kit.ring(11, jag(1, 0.3), h * 0.26, 0.05),
    Kit.ring(11, jag(0.9, 1), h * 0.52, 0.2),
    Kit.ring(11, jag(0.62, 1.2), h * 0.82, 0.32),
    Kit.ring(11, r * 0.24, h, 0.4, r * 0.12, -r * 0.1),
  ]);
  // Smaller shards lean on the big one, inside its circle
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.5;
    kit.paint({ color: 0x1c9a98, color2: 0xe2fff8, y0: 0, y1: h * 0.6, clear: 0.95, gloss: 1 });
    put([Math.sin(a) * r * 0.62, -0.2, Math.cos(a) * r * 0.62, a, 1, 0.22], () => kit.crystal(h * (0.5 + rand() * 0.35), r * 0.3, rand, 5));
  }
  kit.paint({ color: 0xd2ece6, color2: 0xffffff, y0: h * 0.5, y1: h, gloss: 0.3 });
  put([r * 0.1, h * 0.8, -r * 0.08], () => kit.lathe([[r * 0.62, -0.12], [r * 0.6, 0.1], [r * 0.36, h * 0.17], [0.05, h * 0.24]], 11));
};
const crane: Draw = ({ kit, look, s, put }) => {
  // A tower crane on a concrete foot. Its arm reaches over the whole deck, high above the cars.
  const { hx, hz, h } = s;
  kit.paint({ color: 0x4a4d55, color2: 0x7b7f88, y0: 0, y1: 1.4, gloss: 0.2 });
  pillow(kit, hx, hz, 0.3, [[0, SKIRT], [0, 0.95], [0.12, 1.1], [0.5, 1.25]]);
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    kit.paint({ color: i % 2 ? 0x17171b : 0xffc21e, gloss: 0.5, glow: i % 2 ? 0 : 0.12 });
    for (const q of [0, 1, 2, 3])
      put([0, 0.5, 0, (q * TAU) / 4], () => {
        const w = (hx * 2 - 0.6) / stripes,
          x = -hx + 0.3 + i * w,
          e = hz + 0.015;
        kit.quad([x, -0.28, e], [x + w, -0.28, e], [x + w + 0.0, 0.28, e], [x, 0.28, e]);
      });
  }
  const top = h * 1.9,
    w = 1.15;
  kit.paint({ color: 0xd9941a, color2: 0xffcf4a, y0: 0, y1: top, gloss: 0.6 });
  for (const [x, z] of [[-w, -w], [w, -w], [w, w], [-w, w]]) kit.bar([x, 1, z], [x * 0.86, top, z * 0.86], 0.2);
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const y0 = 1.2 + ((top - 1.2) * i) / steps,
      y1 = 1.2 + ((top - 1.2) * (i + 1)) / steps;
    for (const q of [0, 1, 2, 3])
      put([0, 0, 0, (q * TAU) / 4], () => {
        kit.bar([-w, y1, w * 0.95], [w, y1, w * 0.95], 0.11);
        kit.bar([i % 2 ? w : -w, y0, w * 0.96], [i % 2 ? -w : w, y1, w * 0.96], 0.1);
      });
  }
  put([0, top, 0, 0.5], () => {
    kit.paint({ color: 0xffc21e, color2: 0xffdf6a, y0: 0, y1: 3, gloss: 0.6 });
    kit.box(2.7, 0.5, 2.7, 0.12);
    const arm = 21;
    for (const [y, x] of [[0.7, -0.6], [0.7, 0.6], [1.9, 0]]) kit.bar([x, y, 8], [x * 0.7, y - (y > 1 ? 0.5 : 0), -arm], 0.16);
    for (let i = 0; i < 12; i++) {
      const z = 7 - i * 2.3;
      kit.bar([-0.6, 0.7, z], [0, 1.75, z - 1.1], 0.08);
      kit.bar([0.6, 0.7, z], [0, 1.75, z - 1.1], 0.08);
      kit.bar([-0.6, 0.7, z], [0.6, 0.7, z - 2.3], 0.07);
    }
    kit.bar([0, 1.6, 0], [0, 5.2, 0], 0.26);
    kit.paint({ color: 0x23242a });
    kit.bar([0, 5.1, 0], [0, 1.9, 7.4], 0.06);
    kit.bar([0, 5.1, 0], [0, 1.5, -15], 0.06);
    kit.paint({ color: 0x3a3c44, color2: 0x5c606a, y1: 2, gloss: 0.3 });
    put([0, -0.7, 7], () => kit.box(2, 1.7, 1.7, 0.15));
    // The driver's cabin, lit
    kit.paint({ color: 0xffc21e, gloss: 0.7 });
    put([1.5, -0.6, -0.9], () => kit.box(1.2, 1.5, 1.6, 0.12));
    kit.paint({ color: 0xfff0b0, glow: 0.95 });
    put([1.5, -0.25, -1.0], () => kit.box(1.24, 0.75, 1.5, 0.05));
    // A hanging crate, far above every roof
    kit.paint({ color: 0x23242a });
    kit.bar([0, 0.6, -14], [0, -4, -14], 0.07);
    kit.paint({ color: look.accent, color2: 0xffb070, y0: -6, y1: -4, gloss: 0.5 });
    put([0, -6, -14, 0.4], () => kit.box(2.6, 1.9, 2.6, 0.12));
    kit.paint({ color: 0xff3b2e, glow: 1, pulse: 0.5 });
    for (const z of [8, -arm]) put([0, 1.2, z], () => kit.box(0.4, 0.4, 0.4, 0.1));
    put([0, 5.2, 0], () => kit.box(0.4, 0.45, 0.4, 0.1));
  });
};
const container: Draw = ({ kit, s, n, put }) => {
  const { hx, hz, h } = s;
  const one = (color: number, y: number, tall: number, inset: number, long: number) => {
    const x = hx - inset,
      z = long;
    kit.paint({ color, color2: color, gloss: 0.5 });
    // Corrugated sides
    const ribs = Math.round(z * 3.2);
    for (const side of [0, 1])
      put([0, 0, 0, side * Math.PI], () => {
        for (let i = 0; i < ribs; i++) {
          const a = -z + 0.22 + ((z * 2 - 0.44) * i) / ribs,
            b = a + (z * 2 - 0.44) / ribs,
            m = (b - a) * 0.28;
          const o = [x - 0.13, x - 0.03];
          kit.quad([o[0], y + 0.2, a + m], [o[0], y + 0.2, a], [o[0], y + tall - 0.2, a], [o[0], y + tall - 0.2, a + m]);
          kit.quad([o[1], y + 0.2, a + m * 1.6], [o[0], y + 0.2, a + m], [o[0], y + tall - 0.2, a + m], [o[1], y + tall - 0.2, a + m * 1.6]);
          kit.quad([o[1], y + 0.2, b - m * 0.6], [o[1], y + 0.2, a + m * 1.6], [o[1], y + tall - 0.2, a + m * 1.6], [o[1], y + tall - 0.2, b - m * 0.6]);
          kit.quad([o[0], y + 0.2, b], [o[1], y + 0.2, b - m * 0.6], [o[1], y + tall - 0.2, b - m * 0.6], [o[0], y + tall - 0.2, b]);
        }
      });
    put([0, y + 0.1, 0], () => kit.box((x - 0.14) * 2, tall - 0.14, (z - 0.06) * 2, 0.04));
    // Frame, corner castings and doors
    kit.paint({ color: 0x24262c, color2: 0x3c4048, y0: y, y1: y + tall, gloss: 0.5 });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) put([sx * (x - 0.13), y, sz * (z - 0.13)], () => kit.box(0.26, tall, 0.26, 0.03));
    for (const yy of [y, y + tall - 0.2])
      for (const sx of [-1, 1]) put([sx * (x - 0.1), yy, 0], () => kit.box(0.2, 0.2, z * 2 - 0.4, 0.02));
    kit.paint({ color: 0xe9edf5, gloss: 0.6 });
    for (const sz of [-1, 1])
      for (const px of [-0.9, -0.3, 0.3, 0.9]) put([px * x * 0.8, y + 0.25, sz * (z - 0.01)], () => kit.box(0.08, tall - 0.5, 0.06));
    kit.paint({ color: 0xfff3d8, glow: 0.25 });
    for (const side of [0, 1])
      put([0, 0, 0, side * Math.PI], () => {
        const e = x + 0.005,
          c = y + tall * 0.55;
        kit.quad([e, c - 0.4, 1.4], [e, c - 0.4, -1.4], [e, c + 0.4, -1.1], [e, c + 0.4, 1.7]);
      });
  };
  kit.paint({ color: 0x1c1d22 });
  put([0, SKIRT, 0], () => kit.box(hx * 2 - 0.2, 0.9, hz * 2 - 0.2));
  one(n % 2 ? 0x2b7fb8 : 0xd4512c, 0.05, h - 0.05, 0, hz);
  // Half a container more on top gives the stack a friendly outline
  put([0, h, n % 2 ? -hz * 0.3 : hz * 0.28, 0.06], () => one(n % 2 ? 0xf2b71e : 0x2fa58a, 0, h * 0.62, 0.35, hz * 0.55));
  kit.paint({ color: 0xffc21e, glow: 1, pulse: 0.5 });
  for (const z of [-1, 1]) put([hx - 0.3, h, z * (hz - 0.3)], () => kit.box(0.22, 0.3, 0.22, 0.05));
};
const sunstone: Draw = ({ kit, look, s, rand, put }) => {
  // A standing sun: a thick bronze disc on a carved foot, with a burning stone in it. Good cover, so nothing is hollow
  const r = s.hx,
    { h } = s;
  kit.paint({ color: 0x3a2c5e, color2: look.rock2, y0: 0, y1: h * 0.4, gloss: 0.6 });
  kit.lathe([[r, SKIRT], [r, 0.55], [r * 0.86, 0.75], [r * 0.86, 1.05], [r * 0.62, 1.25], [r * 0.42, h * 0.78 - r * 0.66]], 16, { smooth: false });
  kit.paint({ color: look.rim, glow: 0.8 });
  kit.lathe([[r * 0.865, 0.8], [r * 0.9, 0.9], [r * 0.865, 1.0]], 16, { top: false });
  kit.paint({ color: 0x8a5a1c, color2: 0xffd873, y0: 1, y1: h * 1.4, gloss: 1 });
  const c = h * 0.78,
    ring = (R: number, w: number) =>
      kit.tube(
        Array.from({ length: 28 }, (_, i): V3 => [Math.sin((i / 28) * TAU) * R, c + Math.cos((i / 28) * TAU) * R, 0]),
        w,
        6,
        true,
      );
  put([0, c, 0, 0.4, 1, Math.PI / 2], () => {
    kit.paint({ color: 0x4a2f6a, color2: 0x7a4a2c, y0: c - r, y1: c + r, gloss: 0.8 });
    kit.lathe([[r * 0.9, -0.17], [r * 0.9, 0.17]], 24, { smooth: false });
    kit.paint({ color: 0xffc34a, gloss: 1, glow: 0.35 });
    // An inlaid ring and rays on both faces
    for (const y of [-0.19, 0.19])
      for (let i = 0; i < 12; i++) {
        const a = ((i + 0.5) / 12) * TAU;
        kit.bar([Math.sin(a) * r * 0.52, y, Math.cos(a) * r * 0.52], [Math.sin(a) * r * 0.76, y, Math.cos(a) * r * 0.76], 0.07);
      }
  });
  kit.paint({ color: 0x8a5a1c, color2: 0xffd873, y0: 1, y1: h * 1.4, gloss: 1 });
  put([0, 0, 0, 0.4], () => {
    ring(r * 0.92, 0.24);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      kit.bar([Math.sin(a) * r * 1.0, c + Math.cos(a) * r * 1.0, 0], [Math.sin(a) * r * (i % 2 ? 1.22 : 1.4), c + Math.cos(a) * r * (i % 2 ? 1.22 : 1.4), 0], 0.17);
    }
  });
  kit.paint({ color: 0xff9a1e, glow: 1 });
  put([0, c, 0], () => kit.rock([r * 0.46, r * 0.46, r * 0.46], 2, rand, 0.05, true));
};
const tank: Draw = ({ kit, look, s, put }) => {
  const r = s.hx,
    { h } = s;
  kit.paint({ color: 0x2c2b3d, color2: 0x4a4862, y0: 0, y1: 0.8, gloss: 0.5 });
  kit.lathe([[r, SKIRT], [r, 0.35], [r * 0.93, 0.45]], 20, { smooth: false, top: false });
  kit.paint({ color: 0x9a97b8, color2: 0xe6e4f4, y0: 0, y1: h, gloss: 0.9 });
  kit.lathe([[r * 0.93, 0.4], [r * 0.93, h * 0.3]], 20, { top: false });
  kit.lathe([[r * 0.93, h * 0.62], [r * 0.93, h * 0.78], [r * 0.78, h * 0.92], [r * 0.42, h * 0.99], [0.1, h * 1.01]], 20);
  // A glass band shows what is inside
  kit.paint({ color: 0x2f8a18, color2: look.rim, y0: h * 0.3, y1: h * 0.62, glow: 0.75, pulse: 0.3 });
  kit.lathe([[r * 0.86, h * 0.3], [r * 0.86, h * 0.62]], 20, { top: false });
  kit.paint({ color: 0x3b394f, color2: 0x6b6888, y0: 0, y1: h, gloss: 0.8 });
  for (const y of [0.3, 0.62]) kit.lathe([[r * 0.93, h * y - 0.12], [r * 0.985, h * y - 0.06], [r * 0.985, h * y + 0.06], [r * 0.93, h * y + 0.12]], 20, { smooth: false, top: false });
  for (let i = 0; i < 8; i++) put([0, 0, 0, (i / 8) * TAU], () => put([0, h * 0.28, r * 0.9], () => kit.box(0.16, h * 0.36, 0.14, 0.02)));
  // Hazard ring, valve and hoses
  for (let i = 0; i < 20; i++) {
    kit.paint({ color: i % 2 ? 0x16151d : look.paint, gloss: 0.5 });
    const a = (i / 20) * TAU,
      b = ((i + 1) / 20) * TAU,
      q = r * 0.94;
    const p = (t: number, y: number): V3 => [Math.sin(t) * q, y, Math.cos(t) * q];
    kit.quad(p(a, 0.55), p(b, 0.55), p(b, 1.05), p(a, 1.05));
  }
  kit.paint({ color: look.accent, color2: look.accent, gloss: 0.8 });
  put([0, h * 1.0, 0], () => {
    kit.lathe([[0.3, -0.1], [0.3, 0.45], [0.42, 0.5], [0.42, 0.62], [0.1, 0.66]], 10, { smooth: false });
  });
  for (const a of [0.7, 3.6]) {
    kit.paint({ color: 0x55526e, color2: 0x8f8bb0, y0: 0, y1: h, gloss: 0.8 });
    const p = (k: number, y: number): V3 => [Math.sin(a) * r * k, y, Math.cos(a) * r * k];
    kit.tube([p(0.5, h * 1.02), p(0.8, h * 1.06), p(0.96, h * 0.95), p(0.96, h * 0.6), p(0.96, 0.2)], 0.13, 6);
  }
};
const pipe: Draw = ({ kit, look, s, put }) => {
  // Two fat pipes in a cradle, exactly as long and wide as the solid
  const { hx, hz, h } = s;
  kit.paint({ color: 0x2c2b3d, color2: 0x4f4d6a, y0: 0, y1: h, gloss: 0.5 });
  pillow(kit, hx, hz, 0.12, [[0, SKIRT], [0, 0.3], [0.1, 0.4]]);
  for (const x of [-hx + 0.3, 0, hx - 0.3]) put([x, 0, 0], () => kit.box(0.5, h * 0.7, hz * 2 - 0.02, 0.08));
  const r = hz * 0.5;
  const lay = (z: number, y: number, rr: number, c1: number, c2: number) =>
    put([-hx + 0.02, y, z, 0, 1, 0, -Math.PI / 2], () => {
      kit.paint({ color: c1, color2: c2, y0: 0, y1: hx * 2, gloss: 0.9 });
      kit.lathe([[rr * 0.8, 0], [rr, 0.06], [rr, hx * 2 - 0.1], [rr * 0.8, hx * 2 - 0.04]], 14, { bottom: true });
      for (const k of [0.2, 0.5, 0.8]) {
        kit.paint({ color: look.paint, gloss: 0.6 });
        kit.lathe([[rr, hx * 2 * k - 0.18], [rr + 0.05, hx * 2 * k - 0.14], [rr + 0.05, hx * 2 * k + 0.14], [rr, hx * 2 * k + 0.18]], 14, { smooth: false, top: false });
      }
      kit.paint({ color: look.rim, glow: 1, pulse: 0.4 });
      for (const k of [0.35, 0.65]) kit.lathe([[rr, hx * 2 * k - 0.07], [rr + 0.03, hx * 2 * k], [rr, hx * 2 * k + 0.07]], 14, { top: false });
    });
  lay(-r, 0.4 + r, r, 0x6d6a8c, 0xb7b3d6);
  lay(r, 0.4 + r, r, 0x6d6a8c, 0xb7b3d6);
  lay(0, 0.4 + r * 2.35, r * 0.72, 0x4f6b46, 0x9fd06a);
};
const bumper: Draw = ({ kit, look, s, put }) => {
  // A pinball bumper: fat rubber ring, bright cap, light that says "boing"
  const r = s.hx,
    { h } = s;
  kit.paint({ color: 0x1b1226, color2: 0x3a2a50, y0: 0, y1: 0.4, gloss: 0.6 });
  kit.lathe([[r * 0.94, SKIRT], [r * 0.94, 0.12], [r * 0.8, 0.24]], 24, { top: false });
  kit.paint({ color: 0xff3f8e, color2: 0xff9ac8, y0: 0.2, y1: 0.95, gloss: 0.8, glow: 0.22 });
  kit.lathe([[r * 0.8, 0.2], [r * 0.95, 0.3], [r, 0.52], [r * 0.95, 0.78], [r * 0.8, 0.88]], 24, { top: false });
  kit.paint({ color: 0xffffff, glow: 0.8 });
  kit.lathe([[r * 0.995, 0.46], [r * 1.004, 0.52], [r * 0.995, 0.58]], 24, { top: false });
  // Springs between ring and cap
  kit.paint({ color: 0xc9cfe8, gloss: 1 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    put([Math.sin(a) * r * 0.66, 0.8, Math.cos(a) * r * 0.66], () => kit.lathe([[0.13, 0], [0.2, 0.09], [0.12, 0.18], [0.2, 0.27], [0.13, 0.36]], 7, { top: false }));
  }
  kit.paint({ color: 0x40206a, color2: 0x7c3fc0, y0: 1, y1: h, gloss: 0.9 });
  kit.lathe([[r * 0.55, 1.05], [r * 0.8, 1.12], [r * 0.82, 1.26], [r * 0.7, 1.4]], 24, { top: false });
  const seg = 12;
  for (let i = 0; i < seg; i++) {
    kit.paint({ color: i % 2 ? 0xffe04a : look.rim, glow: 1, pulse: Math.max(0.01, (i % 4) / 4) });
    const a = (i / seg) * TAU,
      b = ((i + 0.86) / seg) * TAU;
    const p = (t: number, k: number, y: number): V3 => [Math.sin(t) * r * k, y, Math.cos(t) * r * k];
    kit.quad(p(a, 0.7, 1.4), p(b, 0.7, 1.4), p(b, 0.42, 1.56), p(a, 0.42, 1.56));
  }
  kit.paint({ color: 0xffffff, color2: 0xffe04a, y0: 1.5, y1: h + 0.2, glow: 0.85 });
  kit.lathe([[r * 0.42, 1.5], [r * 0.34, h + 0.06], [0.05, h + 0.2]], 16);
};
const dome: Draw = ({ kit, look, s, put }) => {
  // An observatory with an open slit, its telescope on the black sun
  const r = s.hx,
    { h } = s;
  kit.paint({ color: 0x2a2346, color2: 0x5d4f92, y0: 0, y1: h * 0.4, gloss: 0.6 });
  kit.lathe([[r, SKIRT], [r, h * 0.3], [r * 0.94, h * 0.36]], 20, { smooth: false });
  kit.paint({ color: look.accent, glow: 1 });
  for (let i = 0; i < 10; i++) put([0, 0, 0, (i / 10) * TAU], () => {
    kit.quad([-0.22, h * 0.1, r * 1.002], [0.22, h * 0.1, r * 1.002], [0.22, h * 0.22, r * 1.002], [-0.22, h * 0.22, r * 1.002]);
  });
  kit.paint({ color: look.rim, glow: 0.9 });
  kit.lathe([[r * 0.95, h * 0.335], [r * 0.99, h * 0.36], [r * 0.95, h * 0.385]], 20, { top: false });
  kit.paint({ color: 0x6d5fa8, color2: 0xd6c8ff, y0: h * 0.35, y1: h, gloss: 0.9 });
  const rows = 5,
    seg = 18,
    p = (i: number, j: number, k = 1): V3 => {
      const a = (i / seg) * TAU,
        b = (j / rows) * (TAU / 4);
      return [Math.sin(a) * Math.cos(b) * r * 0.93 * k, h * 0.37 + Math.sin(b) * h * 0.63 * k, Math.cos(a) * Math.cos(b) * r * 0.93 * k];
    };
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < rows; j++) {
      if (i < 2 && j < rows - 1) continue;
      kit.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1));
    }
  kit.paint({ color: 0xffe9b8, glow: 0.7 });
  put([0, h * 0.4, 0], () => kit.lathe([[r * 0.6, 0], [r * 0.55, h * 0.4]], 12));
  kit.paint({ color: 0x23203a, color2: 0x8d86b8, y0: 0, y1: 3, gloss: 1 });
  put([0.3, h * 0.55, r * 0.35, 0.35, 1, 0.85], () => kit.lathe([[0.42, 0], [0.42, 1.6], [0.55, 1.65], [0.55, 2.3]], 12, { smooth: false }));
};
const crystal: Draw = ({ kit, look, s, rand, put }) => {
  const r = s.hx,
    { h } = s;
  kit.paint({ color: look.rock, color2: look.rock2, y0: 0, y1: 1, gloss: 0.4 });
  kit.lathe([[r, SKIRT], [r, 0.3], [r * 0.88, 0.62], [r * 0.6, 0.75]], 13, { smooth: false });
  kit.paint({ color: look.rim, glow: 0.7 });
  kit.lathe([[r * 0.96, 0.34], [r * 1.0, 0.42], [r * 0.95, 0.5]], 13, { top: false });
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4,
      d = i ? r * (0.3 + 0.36 * rand()) : 0,
      tall = i ? h * (0.4 + 0.45 * rand()) : h * 1.15;
    kit.paint({ color: i % 3 === 2 ? look.accent : 0xb02a80, color2: 0xffe0f4, y0: 0, y1: tall, clear: 1, gloss: 1, glow: 0.18 });
    put([Math.sin(a) * d, 0.5, Math.cos(a) * d, a, 1, i ? 0.3 : 0], () => kit.crystal(tall, r * (i ? 0.2 : 0.36), rand, 6));
  }
};
const rock: Draw = ({ kit, look, s, rand, put }) => {
  // A crown of broken slabs that lean out of a wide foot, with ore glowing in the middle
  const r = s.hx,
    { h } = s;
  const layer = (k: number, y: number, wob: number, turn: number) =>
    Kit.ring(11, (i) => r * k * (1 - wob * (((i * 5) % 7) / 7)), y, turn);
  const stone = { color: look.rock, color2: look.rock2, gloss: 0.15 };
  kit.paint({ ...stone, y0: -0.2, y1: h * 0.5, crack: 0.8 });
  kit.loft([layer(1, SKIRT, 0, 0), layer(1, h * 0.14, 0, 0), layer(0.95, h * 0.24, 0.12, 0.05), layer(0.62, h * 0.36, 0.2, 0.12)]);
  const slabs = 7;
  for (let i = 0; i < slabs; i++) {
    const a = ((i + rand() * 0.4) / slabs) * TAU,
      tall = h * (i % 3 === 0 ? 1.05 : 0.55 + rand() * 0.25),
      w = r * (0.24 + rand() * 0.07),
      cut = tall * (0.14 + rand() * 0.16);
    kit.paint({ ...stone, y0: 0, y1: tall, crack: 0.45 });
    put([Math.sin(a) * r * 0.68, h * 0.08, Math.cos(a) * r * 0.68, a, 1, -0.12 - rand() * 0.14], () => {
      const ring = (k: number, y: number, slope = 0) =>
        Kit.ring(6, (n) => w * k * (n % 2 ? 1 : 0.84), y, 0.4).map(([x, , z]): [number, number, number] => [x, y + z * slope, z]);
      kit.loft([ring(1.05, 0), ring(1.12, tall * 0.35), ring(0.94, tall - cut, 0.5), ring(0.7, tall, 0.75)]);
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + 0.4,
      d = i ? r * 0.34 : 0,
      tall = h * (i ? 0.6 + 0.25 * rand() : 1.05);
    kit.paint({ color: look.accent, color2: 0xffffff, y0: 0, y1: tall * 1.3, clear: 1, gloss: 1, glow: 0.45 });
    put([Math.sin(a) * d, h * 0.3, Math.cos(a) * d, a, 1, i ? 0.3 : 0], () => kit.crystal(tall, r * (i ? 0.16 : 0.24), rand, 5));
  }
};
const cottage: Draw = ({ kit, look, s, n, rand, put }) => {
  const { hx, hz, h } = s;
  // Stone foot, timber walls, lit windows, and a deep roof under fresh snow
  kit.paint({ color: 0x4a4568, color2: 0x7a7499, y0: 0, y1: 0.7, gloss: 0.2 });
  pillow(kit, hx, hz, 0.16, [[0, SKIRT], [0, 0.5], [0.12, 0.62]]);
  const wall = h * 0.56,
    x = hx - 0.22,
    z = hz - 0.22;
  const plaster = [0xc9573f, 0x3f7fae, 0xd89a3c, 0x5a9a6a][n % 4];
  kit.paint({ color: plaster, color2: plaster, gloss: 0.25 });
  put([0, 0.5, 0], () => kit.box(x * 2, wall - 0.5, z * 2));
  kit.paint({ color: 0xf0e2c8, gloss: 0.2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put([sx * x, 0.5, sz * z], () => kit.box(0.28, wall - 0.5, 0.28));
  for (const sz of [-1, 1]) put([0, wall - 0.22, sz * z], () => kit.box(x * 2, 0.22, 0.2));
  for (const sx of [-1, 1]) put([sx * x, wall - 0.22, 0], () => kit.box(0.2, 0.22, z * 2));
  const roof = h * 1.12;
  kit.paint({ color: plaster, gloss: 0.25 });
  kit.tri([x, wall, z], [x, wall, -z], [x, roof - 0.15, 0]);
  kit.tri([-x, wall, -z], [-x, wall, z], [-x, roof - 0.15, 0]);
  const window = (w: number, t: number) => {
    kit.paint({ color: 0xf0e2c8, gloss: 0.3 });
    put([0, -0.1, 0], () => kit.box(w + 0.24, t + 0.24, 0.12, 0.03));
    kit.paint({ color: 0xffb648, color2: 0xffe9a0, y0: 0, y1: t, glow: 1 });
    put([0, 0.02, 0.05], () => kit.box(w, t, 0.08));
    kit.paint({ color: 0x6a4a36 });
    put([0, 0.02, 0.1], () => kit.box(0.07, t, 0.05));
    put([0, t * 0.5, 0.1], () => kit.box(w, 0.07, 0.05));
    kit.paint({ color: 0xf6f8ff, gloss: 0.3 });
    put([0, -0.2, 0.08], () => kit.box(w + 0.34, 0.12, 0.24, 0.04));
  };
  for (const side of [0, 1]) {
    put([0, 0, 0, side * Math.PI], () => {
      for (const wx of [-0.55, 0.55]) put([wx * x, wall * 0.42, z], () => window(0.75, 0.72));
    });
    put([0, 0, 0, side * Math.PI + Math.PI / 2], () => {
      if (side) put([0, wall * 0.42, x], () => window(0.9, 0.75));
      else {
        kit.paint({ color: 0x5a3a2c, color2: 0x8a5a40, y0: 0, y1: 1.5, gloss: 0.3 });
        put([0, 0.5, x], () => kit.box(0.95, 1.5, 0.12, 0.05));
        kit.paint({ color: 0xffd98a, glow: 1 });
        put([0.75, 1.5, x + 0.05], () => kit.box(0.2, 0.3, 0.2, 0.05));
      }
      put([0, wall + 0.28, x], () => window(0.5, 0.45));
    });
  }
  // Roof: dark shingles, then a thick rounded quilt of snow that hangs over the eaves
  const slope = (o: number, up: number, over: number, end: number, color: number, color2: number, gloss: number) => {
    kit.paint({ color, color2, y0: wall, y1: roof + up, gloss });
    const ridge: V3 = [0, roof + up, 0],
      e = hx + end,
      ez = hz + over,
      ey = wall - (over * (roof - wall)) / z + up;
    for (const sz of [-1, 1]) {
      const a: V3 = [-e, ey, sz * ez],
        b: V3 = [e, ey, sz * ez],
        c: V3 = [e * 0.98, ridge[1], 0],
        d: V3 = [-e * 0.98, ridge[1], 0];
      const low = (v: V3): V3 => [v[0], v[1] - o, v[2]];
      const f = (p: V3, q: V3, r: V3, t: V3) => (sz > 0 ? kit.quad(p, q, r, t) : kit.quad(q, p, t, r));
      f(a, b, c, d);
      f(low(a), low(b), b, a);
      f(low(d), low(c), low(b), low(a));
      for (const [p, q, side] of [[a, d, -1], [b, c, 1]] as [V3, V3, number][])
        if (side * sz > 0) kit.quad(low(p), low(q), q, p);
        else kit.quad(low(q), low(p), p, q);
    }
  };
  slope(0.16, 0.05, 0.1, -0.02, 0x3a2f5a, 0x57487f, 0.4);
  slope(0.3, 0.36, 0.0, -0.08, 0xc6cdf0, 0xffffff, 0.35);
  kit.paint({ color: 0x5f587c, color2: 0x8a83aa, y0: roof - 1, y1: roof + 0.8, gloss: 0.2 });
  put([x * 0.5, roof - 0.9, -z * 0.35], () => kit.box(0.7, 1.7, 0.7, 0.06));
  kit.paint({ color: 0xffffff, gloss: 0.3 });
  put([x * 0.5, roof + 0.78, -z * 0.35], () => kit.box(0.84, 0.22, 0.84, 0.09));
  // A string of coloured lights under the eaves
  for (let i = 0; i < 9; i++)
    for (const sz of [-1, 1]) {
      kit.paint({ color: [0xff5a5a, 0xffd84a, 0x5affa0, 0x5ac8ff][(i + n) % 4], glow: 1, pulse: 0.05 + rand() * 0.9 });
      put([(-0.88 + (i / 8) * 1.76) * hx, wall - 0.02 - 0.12 * Math.sin((i / 8) * Math.PI * 4) ** 2, sz * (hz - 0.02)], () => kit.box(0.13, 0.17, 0.13, 0.04));
    }
  void look;
};
const tree: Draw = ({ kit, look, s, rand, put }) => {
  // The village fir: round stone planter, snowy tiers, lights and a star
  const r = s.hx,
    h = s.h * 1.25;
  kit.paint({ color: 0x565080, color2: 0x9a94c4, y0: 0, y1: 0.8, gloss: 0.3 });
  kit.lathe([[r, SKIRT], [r, 0.55], [r * 0.93, 0.68], [r * 0.8, 0.68]], 16, { smooth: false });
  kit.paint({ color: 0xffffff, gloss: 0.3 });
  kit.lathe([[r * 0.9, 0.6], [r * 0.6, 0.86], [0.2, 0.95]], 16);
  kit.paint({ color: 0x5a3a2c });
  kit.lathe([[0.42, 0.6], [0.3, 1.6]], 8);
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const q = r * (1.0 - i * 0.2),
      y = 1.15 + (h - 1.4) * (i / tiers) * 0.92,
      t = (h - 1.4) * 0.42,
      sides = 14;
    const wave = (k: number) => (j: number) => q * k * (j % 2 ? 1 : 0.8);
    const turn = i * 0.3;
    kit.paint({ color: 0x1f5a52, color2: 0x4fae86, y0: y, y1: y + t, gloss: 0.3 });
    kit.loft([Kit.ring(sides, wave(1), y, turn), Kit.ring(sides, wave(0.62), y + t * 0.42, turn), Kit.ring(sides, 0.08, y + t, turn)], { bottom: true });
    kit.paint({ color: 0xb9c0ee, color2: 0xffffff, y0: y, y1: y + t * 0.6, gloss: 0.35 });
    kit.loft([Kit.ring(sides, (j) => wave(0.97)(j) * (j % 2 ? 0.92 : 0.72), y + t * 0.1, turn), Kit.ring(sides, wave(0.68), y + t * 0.46, turn), Kit.ring(sides, 0.1, y + t + 0.08, turn)], { top: false });
    for (let k = 0; k < 7; k++) {
      const a = turn + ((k * 2 + 1) / sides) * TAU;
      kit.paint({ color: [0xff6a5a, 0xffd84a, 0x7ad8ff, look.rim][(k + i) % 4], glow: 1, pulse: 0.05 + rand() * 0.9 });
      put([Math.sin(a) * q * 0.99, y - 0.06, Math.cos(a) * q * 0.99], () => kit.box(0.24, 0.26, 0.24, 0.07));
    }
  }
  kit.paint({ color: 0xffe27a, color2: 0xfff6d0, glow: 1 });
  put([0, h + 0.55, 0, 0.6], () => {
    const pts = Array.from({ length: 10 }, (_, i): V3 => {
      const a = (i / 10) * TAU,
        d = i % 2 ? 0.3 : 0.75;
      return [Math.sin(a) * d, Math.cos(a) * d, 0];
    });
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % 10];
      kit.tri(q, p, [0, 0, 0.22]);
      kit.tri(p, q, [0, 0, -0.22]);
    });
  });
};
const tower: Draw = ({ kit, look, s, rand, put }) => {
  // The heart of Void Collapse: a broken signal tower that still holds its light
  const r = s.hx,
    { h } = s;
  kit.paint({ color: 0x262b3c, color2: 0x5a6484, y0: 0, y1: 2.4, gloss: 0.4, crack: 0.25 });
  kit.lathe([[r, SKIRT], [r, 1.1], [r * 0.94, 1.3], [r * 0.94, 1.9], [r * 0.8, 2.3]], 12, { smooth: false });
  kit.paint({ color: look.rim, glow: 1 });
  kit.lathe([[r * 0.945, 1.45], [r * 0.97, 1.6], [r * 0.945, 1.75]], 12, { top: false });
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU,
      tall = h * [0.95, 0.62, 0.82, 0.5, 1.0, 0.7][i];
    put([Math.sin(a) * r * 0.66, 1.6, Math.cos(a) * r * 0.66, a + Math.PI], () => {
      kit.paint({ color: 0x2b3146, color2: 0x8d98c4, y0: 0, y1: h, gloss: 0.5, crack: 0.35 });
      const ring = (y: number, w: number, d: number, back: number): V3[] => [
        [-w, y, d + back],
        [w, y, d + back],
        [w, y, -d + back],
        [-w, y, -d + back],
      ];
      kit.loft([ring(0, 1.0, 0.72, 0), ring(tall * 0.5, 0.78, 0.55, 0.5), ring(tall * 0.94, 0.55, 0.4, 1.2), ring(tall + rand(), 0.2, 0.2, 1.35)]);
      kit.paint({ color: look.accent, glow: 1, pulse: Math.max(0.02, i / 6) });
      kit.quad([0.12, 0.6, -0.74], [-0.12, 0.6, -0.74], [-0.1, tall * 0.48, -0.08], [0.1, tall * 0.48, -0.08]);
    });
  }
  // The light itself, held by two rings
  const c = h * 0.72;
  kit.paint({ color: 0xff2f4a, color2: 0xffc0c8, y0: c - 2, y1: c + 2, glow: 1 });
  put([0, c - 2.4, 0], () => kit.loft([Kit.ring(6, 0.05, 0), Kit.ring(6, 1.25, 1.7), Kit.ring(6, 1.05, 2.9), Kit.ring(6, 0.05, 5.2)]));
  for (const [q, tx, tz, w] of [[2.4, 0.35, 0.2, 0.13], [3.0, -0.5, 0.3, 0.09]]) {
    kit.paint({ color: look.accent, glow: 0.85, pulse: 0.5 });
    put([0, c, 0, 0, 1, tx, tz], () =>
      kit.tube(Array.from({ length: 24 }, (_, i): V3 => [Math.sin((i / 24) * TAU) * q, 0, Math.cos((i / 24) * TAU) * q]), w, 5, true),
    );
  }
};

const DRAW: Record<string, Draw> = {
  crane,
  container,
  sunstone,
  rock,
  tank,
  pipe,
  bumper,
  dome,
  crystal,
  tree,
  cottage,
  tower,
};

/** All solids of a stage. Each is as wide as the physics says, stands on the floor, and falls with it. */
export function* buildSolids(kit: Kit, arena: Arena, look: Look, land: Land, height: (x: number, z: number) => number): Generator<void> {
  const { stage } = land;
  for (const [n, s] of stage.solids.entries()) {
    const rand = random(301 + n * 17 + arena.length);
    const y = height(s.x, s.z),
      g = stage.grid;
    const phase = land.phases
      ? g.phase[Math.round((s.z - g.z0) / g.step) * g.nx + Math.round((s.x - g.x0) / g.step)]
      : 0;
    const base = at(s.x, y, s.z, -s.a);
    kit.place(base).move(s.x, s.z, phase, packSeed(y, 0.4));
    const put: Job["put"] = (place, work) => {
      const saved = kit.matrix.clone();
      kit.place(saved.clone().multiply(at(...place)));
      work();
      kit.place(saved);
    };
    const draw =
      DRAW[s.style] ?? (s.style === "ice" ? (s.shape === "box" ? iceBlock : iceBoulder) : s.shape === "box" ? container : rock);
    draw({ kit, look, s, rand, put, n });
    yield;
  }
  kit.move(0, 0, 0, 0);
}
