import { sticker } from "../atlas";
import type { STICKER } from "../atlas";
import { outline } from "../kit";
import type { Body, Kit, Outline, V3 } from "../kit";
import { PART } from "../slots";
import type { Slot } from "../slots";

/** Pieces every racer is made from. All are drawn around the current origin or an explicit place. */

export type WheelStyle = "sport" | "disc" | "knob" | "chrome";
/** A wheel at x, standing on the floor. index 1 to 6. The outside faces +x. */
export function wheel(k: Kit, index: number, x: number, z: number, r: number, w: number, style: WheelStyle, steer = false) {
  const y = r + 0.01;
  k.at(x, y, z, () =>
    k.moving(index, [0, 0, 0], () => {
      const h = w / 2;
      const tread = style === "knob" ? 0.07 : 0.022;
      const blocks = style === "knob" ? 11 : 14;
      const far = k.detail === 0;
      k.lathe("rubber", "x", far ? [
        [r * 0.6, -h * 0.8], [r * 0.95, -h], [r, -h * 0.6], [r, h * 0.6], [r * 0.95, h], [r * 0.66, h * 0.95],
      ] : [
        [r * 0.6, -h * 0.8], [r * 0.88, -h], [r * 0.97, -h * 0.86], [r, -h * 0.62], [r, 0], [r, h * 0.62],
        [r * 0.97, h * 0.86], [r * 0.88, h], [r * 0.7, h], [r * 0.66, h * 0.9],
      ], 28, { ripple: (a, along) => (Math.abs(along) < h * 0.9 && Math.sin(a * blocks + (along > 0 ? 1.6 : 0)) < 0 ? 1 - tread : 1) });
      if (style === "knob" && k.detail > 0)
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * Math.PI * 2;
          k.at(0, Math.cos(a) * r, Math.sin(a) * r, () => {
            const plain = k.detail < 2;
            k.at(w * 0.24, 0, 0, () => k.box("rubber", w * 0.46, 0.09, 0.11, 0.025, [0.9, 0.8], plain), 0, 0.25);
            k.at(-w * 0.24, 0, 0.09, () => k.box("rubber", w * 0.46, 0.09, 0.11, 0.025, [0.9, 0.8], plain), 0, -0.25);
          }, a);
        }
      // Rim lip, dish and brake glow.
      const metal: Slot = style === "chrome" ? "chrome" : "steel";
      k.lathe(metal, "x", far ? [[r * 0.7, h * 0.86], [r * 0.64, h * 1.06], [r * 0.56, h * 0.45, "dark"], [0, h * 0.3]] : [[r * 0.7, h * 0.86], [r * 0.7, h * 1.02], [r * 0.64, h * 1.06], [r * 0.58, h * 0.95], [r * 0.56, h * 0.45, "dark"], [r * 0.2, h * 0.3], [0, h * 0.3]], 26);
      k.lathe("band", "x", far ? [[r * 0.65, h * 1.05], [r * 0.55, h * 1.08]] : [[r * 0.63, h * 1.05], [r * 0.6, h * 1.1], [r * 0.56, h * 1.02]], 26);
      if (style === "disc") {
        k.lathe("team", "x", [[r * 0.5, h * 0.7], [r * 0.46, h * 0.98], [r * 0.18, h * 1.15], [0, h * 1.18]], 20);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          k.at(h * 1.02, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, () => k.box("dark", 0.05, 0.05, 0.05, 0.02));
        }
      } else {
        const spokes = style === "knob" ? 6 : 5;
        for (let i = 0; i < spokes; i++) {
          const a = (i / spokes) * Math.PI * 2;
          k.at(h * 0.8, Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, () =>
            k.box(metal, h * 0.34, r * 0.5, r * (style === "chrome" ? 0.13 : 0.17), 0.025, [1, 0.62]), a);
        }
        k.lathe("team", "x", far ? [[r * 0.2, h * 1.02], [0, h * 1.22]] : [[r * 0.2, h * 0.6], [r * 0.19, h * 1.02], [r * 0.12, h * 1.18], [0, h * 1.22]], 14);
      }
    }, steer ? -r : r),
  );
}

/** The thick rubber ring that makes it a bumper car, with the glowing team band on its shoulder. */
export function bumper(k: Kit, path: Outline, y: number, h: number, spans: [number, number][], o: { depth?: number; band?: number } = {}) {
  const d = o.depth ?? 0.15;
  const profile: [number, number][] = [
    [-0.16, y - h * 0.42], [d * 0.3, y - h * 0.5], [d * 0.85, y - h * 0.34], [d, y], [d * 0.85, y + h * 0.34], [d * 0.3, y + h * 0.5], [-0.16, y + h * 0.46],
  ];
  const b = o.band ?? 0.15;
  for (const [from, to] of spans) {
    const steps = Math.max(10, Math.round((to - from) * 90));
    k.band("rubber", path, profile, from, to, steps, { closedProfile: true, ends: true });
    // The band sits on the upper shoulder, where the chase camera and rivals both see it.
    const yy = y + h * 0.34, out = d * 0.8;
    k.band("band", path, [
      [out - b * 0.62, yy + b * 0.42], [out - b * 0.4, yy + b * 0.7], [out + b * 0.12, yy + b * 0.34], [out + b * 0.5, yy - b * 0.4], [out + b * 0.42, yy - b * 0.7], [out - b * 0.3, yy - b * 0.6],
    ], from + 0.004, to - 0.004, steps, { closedProfile: true, ends: true });
  }
}
export const plan = outline;

/** The rear bullseye in its housing, facing backwards and a little up. */
export function target(k: Kit, x: number, y: number, z: number, r: number, tilt = 0.32) {
  k.at(x, y, z, () => {
    k.lathe("dark", "z", [[r * 1.02, -0.16], [r * 1.24, -0.1], [r * 1.26, 0.03], [r * 1.18, 0.075]], 26);
    k.lathe("chrome", "z", [[r * 1.18, 0.07], [r * 1.12, 0.1], [r * 1.03, 0.07], [r * 1.02, 0.02]], 26);
    const [u0, v0, u1, v1] = sticker("target");
    k.sticker("target", [u0, v1, u1, v0], (s, t) => [(s - 0.5) * 2.12 * r, (t - 0.5) * 2.12 * r, 0.03 + 0.03 * (1 - 4 * ((s - 0.5) ** 2 + (t - 0.5) ** 2))], 4);
  }, -tilt);
}

/** A small driver with a big helmet. Friends wear a round antenna, rivals a pair of horns. */
export function driver(k: Kit, x: number, y: number, z: number, scale = 1) {
  k.flag("cabin", () =>
    k.at(x, y, z, () => {
      const s = scale;
      k.loft("suit", [
        { z: -0.12 * s, w: 0.2 * s, bottom: -0.34 * s, top: 0.0, up: 2.4 },
        { z: 0.1 * s, w: 0.24 * s, bottom: -0.34 * s, top: 0.02 * s, up: 2.4 },
      ], { rows: 3, around: 14, cap: 0.06 * s });
      k.both(() => k.tube("suit", [[0.2 * s, -0.08 * s, 0], [0.27 * s, -0.16 * s, -0.16 * s], [0.12 * s, -0.12 * s, -0.36 * s]], 0.06 * s, 6));
      k.moving(PART.head, [0, 0, 0], () => {
        const r = 0.265 * s;
        k.at(0, 0.24 * s, 0, () => {
          k.lathe("team", "y", [[0, r * 1.02], [r * 0.38, r * 0.96], [r * 0.72, r * 0.72], [r * 0.95, r * 0.34], [r * 1.02, -r * 0.1], [r * 0.95, -r * 0.55], [r * 0.7, -r * 0.88], [r * 0.4, -r * 0.92]], 22, { sy: 1.1 });
          // Visor: a glossy band wrapped around the front.
          k.lathe("gloss", "y", [[r * 0.9, r * 0.44], [r * 1.06, r * 0.36], [r * 1.12, r * 0.02], [r * 1.07, -r * 0.34], [r * 0.9, -r * 0.42]], 20, { from: Math.PI * 1.12, to: Math.PI * 1.88, sy: 1.12 });
          k.block("paint", [0, r * 0.98, r * 0.12], [r * 0.34, r * 0.16, r * 1.3], 0.03);
          k.flag("friend", () => {
            k.tube("steel", [[r * 0.6, r * 0.7, r * 0.3], [r * 0.7, r * 1.5, r * 0.45]], 0.014 * s, 5);
            k.at(r * 0.7, r * 1.6, r * 0.46, () => k.lathe("band", "y", [[0, 0.06 * s], [0.045 * s, 0.04 * s], [0.06 * s, 0], [0.045 * s, -0.04 * s], [0, -0.06 * s]], 10));
          });
          k.flag("rival", () =>
            k.both(() => k.tube("band", [[r * 0.6, r * 0.62, 0], [r * 1.12, r * 1.02, 0], [r * 1.22, r * 1.72, r * 0.05]], (t) => 0.075 * s * (1 - t * 0.92), 7)));
        });
      });
    }),
  );
}

/** The dark opening a driver sits in, with a padded rim. */
export function tub(k: Kit, x: number, y: number, z: number, w: number, l: number, o: { rise?: number; slot?: Slot } = {}) {
  k.flag("cabin", () =>
    k.at(x, y, z, () => {
      const path = outline(w, l, 2.6);
      k.band(o.slot ?? "rubber", path, [[-0.07, 0.02], [-0.04, 0.07], [0.02, 0.075], [0.06, 0.03], [0.07, -0.1], [-0.07, -0.1]], 0, 1, 26, { closedProfile: true });
      k.lathe("dark", "y", [[1, -0.02], [0.8, -0.09], [0, -0.1]], 22, { sx: w * 0.96, sy: l * 0.96, flip: false });
      k.block("suit", [0, 0.1, l * 0.72], [w * 1.25, 0.42, 0.14], 0.06, [0.22, 0, 0], [0.8, 1]);
    }),
  );
}

/** A lamp that looks like a friendly round eye. Rivals get a slanted lid over it. */
export function lamp(k: Kit, x: number, y: number, z: number, r: number, turn = 0) {
  k.at(x, y, z, () => {
    k.lathe("dark", "z", [[r * 1.05, 0.12], [r * 1.22, 0.02], [r * 1.14, -0.05], [r * 0.98, -0.04]], 18);
    k.lathe("head", "z", [[r * 0.98, -0.02], [r * 0.8, -0.06], [r * 0.4, -0.085], [0, -0.09]], 18);
    k.flag("rival", () => k.block("dark", [0, r * 0.68, -0.07], [r * 2.4, r * 0.9, 0.16], 0.03, [0, 0, -0.42]));
  }, 0, turn, 0);
}

/** Two tail pieces that tell sides apart by shape: round beacons for friends, swept horns for rivals. */
export function tailMark(k: Kit, x: number, y: number, z: number, size = 1) {
  k.both(() =>
    k.at(x, y, z, () => {
      k.flag("friend", () => {
        k.lathe("dark", "y", [[0.085 * size, -0.06], [0.07 * size, 0.05 * size], [0.05 * size, 0.09 * size]], 12);
        k.at(0, 0.16 * size, 0, () => k.lathe("band", "y", [[0, 0.12 * size], [0.075 * size, 0.095 * size], [0.12 * size, 0.02 * size], [0.1 * size, -0.06 * size], [0.05 * size, -0.09 * size]], 14));
      });
      k.flag("rival", () =>
        k.tube("band", [[0, -0.05, 0], [0.1 * size, 0.16 * size, 0.04], [0.1 * size, 0.4 * size, 0.14 * size], [0.0, 0.6 * size, 0.3 * size]], (t) => 0.1 * size * (1 - t * 0.93), 9));
    }),
  );
}

/** A rocket or exhaust bell facing backwards, open end at the origin. */
export function nozzle(k: Kit, r: number, length: number, o: { slot?: Slot; fan?: boolean; band?: boolean } = {}) {
  const inner = r * 0.8;
  k.lathe(o.slot ?? "steel", "z", [[r * 0.82, -length], [r * 0.8, -length * 0.7], [r * 0.98, -0.04], [r * 1.0, 0], [r * 0.93, 0.025], [inner, 0]], 26);
  if (o.band !== false) k.lathe("engine", "z", [[r * 1.0, -0.13], [r * 1.09, -0.11], [r * 1.12, -0.07], [r * 1.07, -0.035], [r * 0.98, -0.03]], 26);
  k.lathe("hot", "z", [[inner, 0], [r * 0.62, -length * 0.55], [r * 0.5, -length * 0.7]], 22, { flip: true });
  k.lathe("engine", "z", [[r * 0.55, -length * 0.62], [r * 0.3, -length * 0.5], [0, -length * 0.42]], 18);
  if (o.fan) {
    for (let i = 0; i < 9; i++)
      k.at(0, 0, -length * 0.3, () => k.block("dark", [0, r * 0.52, 0], [0.028, r * 0.5, 0.11], 0.008, [0, 0.5, 0]), 0, 0, (i / 9) * Math.PI * 2);
  }
}

/** Armoured ram in front of the bumper. */
export function ram(k: Kit, z: number, y: number, w: number) {
  k.block("steel", [0, y, z], [w, 0.2, 0.12], 0.05, [0, 0, 0], [0.94, 1]);
  k.both(() => {
    k.block("dark", [w * 0.42, y, z - 0.02], [0.2, 0.34, 0.24], 0.06);
    k.block("team", [w * 0.42, y + 0.02, z - 0.16], [0.11, 0.22, 0.08], 0.035);
  });
  k.block("dark", [0, y, z - 0.055], [w * 0.52, 0.07, 0.04], 0.015);
}

/** The car's number, laid onto the body from above. `r` is half its size. */
export function numberOnTop(k: Kit, body: Body, x: number, z: number, r: number, name: keyof typeof STICKER = "number") {
  const [u0, v0, u1, v1] = sticker(name);
  k.sticker("decal", [u0, v1, u1, v0], (s, t): V3 => {
    const px = x + (s - 0.5) * 2 * r, pz = z - (t - 0.5) * 2 * r;
    return [px, body.top(px, pz) + 0.012, pz];
  });
}
/** A sticker on both flanks, readable from each side. */
export function onSides(k: Kit, name: keyof typeof STICKER, surface: (y: number, z: number) => number, y: number, z: number, r: number, slot: Slot = "decal") {
  const [u0, v0, u1, v1] = sticker(name);
  for (const side of [1, -1])
    k.sticker(slot, side > 0 ? [u1, v1, u0, v0] : [u0, v1, u1, v0], (s, t): V3 => {
      const py = y + (t - 0.5) * 2 * r, pz = z + (s - 0.5) * 2 * r;
      return [side * (surface(py, pz) + 0.014), py, pz];
    }, 3);
}
