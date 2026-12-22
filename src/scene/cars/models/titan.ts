import { sticker } from "../atlas";
import { PART } from "../slots";
import { bumper, driver, lamp, nozzle, plan, tailMark, target, wheel } from "./parts";
import type { Model } from "./index";

/** Titan: a six-wheeled armoured truck, all slabs, bolts and stacks. */
export const titan: Model = {
  jets: [
    { x: -0.88, y: 0.92, z: 1.84, r: 0.2 },
    { x: 0.88, y: 0.92, z: 1.84, r: 0.2 },
  ],
  build(k, g) {
    k.loft("dark", [
      { z: -1.45, w: 0.82, bottom: 0.34, top: 0.7, up: 6, down: 6 },
      { z: 1.6, w: 0.82, bottom: 0.34, top: 0.7, up: 6, down: 6 },
    ], { rows: 2, around: 16 });
    // Hood, cab, armoured bed.
    k.loft("paint", [
      { z: -1.62, w: 0.72, bottom: 0.62, top: 1.06, up: 5, down: 6, tuck: 0.88 },
      { z: -1.2, w: 0.8, bottom: 0.62, top: 1.2, up: 5, down: 6, tuck: 0.9 },
      { z: -0.6, w: 0.86, bottom: 0.62, top: 1.28, up: 6, down: 6, tuck: 0.92 },
    ], { rows: 6, cap: 0.08 });
    k.loft("paint", [
      { z: -0.86, w: 0.8, bottom: 1.1, top: 1.46, up: 5, down: 6, tuck: 0.84 },
      { z: -0.5, w: 0.88, bottom: 0.9, top: 1.92, up: 6, down: 6, tuck: 0.8 },
      { z: 0.36, w: 0.9, bottom: 0.7, top: 1.98, up: 6, down: 6, tuck: 0.82 },
    ], { rows: 9, cap: 0.09 });
    k.loft("paint", [
      { z: 0.42, w: 0.96, bottom: 0.66, top: 1.42, up: 7, down: 7, tuck: 0.94 },
      { z: 1.56, w: 0.94, bottom: 0.66, top: 1.42, up: 7, down: 7, tuck: 0.94 },
    ], { rows: 4, cap: 0.08 });
    k.block("dark", [0, 1.44, 1.0], [1.45, 0.08, 0.95], 0.03);
    for (let i = 0; i < 4; i++) k.block("steel", [0, 1.49, 0.68 + i * 0.21], [1.3, 0.05, 0.07], 0.02);
    // Team roof plate with the car's number.
    k.block("team", [0, 1.985, 0.2], [1.12, 0.07, 0.5], 0.03);
    const [u0, v0, u1, v1] = sticker("number");
    k.sticker("decal", [u0, v1, u1, v0], (s, t) => [(s - 0.5) * 0.5, 1.21 + 0.012 - (t - 0.5) * 0.1, -1.12 - (t - 0.5) * 0.5], 2);
    k.block("gloss", [0, 1.58, -0.7], [1.36, 0.42, 0.06], 0.03, [-0.62, 0, 0], [0.9, 1]);
    k.block("dark", [0, 1.79, -0.5], [1.5, 0.08, 0.26], 0.03);
    const path = plan(1.27, 1.7, 4.4, 0.06, 0.04);
    bumper(k, path, 0.6, 0.42, [[-0.14, 0.14], [0.375, 0.625]], { band: 0.17 });
    // Bull bar.
    k.block("steel", [0, 0.62, -1.94], [1.5, 0.26, 0.13], 0.05);
    k.tube("chrome", [[-0.62, 0.68, -1.9], [-0.6, 1.1, -1.94], [0, 1.2, -1.96], [0.6, 1.1, -1.94], [0.62, 0.68, -1.9]], 0.05, 8, { smooth: 14 });
    k.both((s) => {
      wheel(k, s > 0 ? 2 : 1, 1.12, -1.08, 0.5, 0.42, "knob", true);
      wheel(k, s > 0 ? 4 : 3, 1.12, 0.12, 0.5, 0.42, "knob");
      wheel(k, s > 0 ? 6 : 5, 1.12, 1.2, 0.5, 0.42, "knob");
      // Slab mudguards.
      k.moving(s > 0 ? PART.loose + 1 : PART.loose + 4, [0.85, 1.1, -1.05], () => {
        k.block("paint", [1.1, 1.12, -1.08], [0.52, 0.09, 0.7], 0.035);
        k.block("paint", [1.1, 1.0, -1.56], [0.52, 0.09, 0.4], 0.035, [-0.7, 0, 0]);
        k.block("team", [1.36, 1.1, -1.08], [0.05, 0.1, 0.66], 0.02);
        k.block("paint", [1.1, 0.98, -0.6], [0.52, 0.09, 0.42], 0.035, [0.75, 0, 0]);
      });
      k.moving(s > 0 ? PART.loose : PART.loose + 3, [0.9, 1.1, 0.7], () => {
        k.block("paint", [1.12, 1.12, 0.66], [0.5, 0.09, 1.7], 0.035);
        k.block("team", [1.37, 1.1, 0.66], [0.05, 0.12, 1.62], 0.02);
        k.block("paint", [1.12, 0.96, 1.6], [0.5, 0.09, 0.36], 0.035, [0.8, 0, 0]);
        for (let i = 0; i < 5; i++) k.at(1.12, 1.17, 0 + i * 0.33, () => k.lathe("steel", "y", [[0.05, 0], [0.045, 0.025], [0, 0.03]], 8));
      });
      // Door window, armour rib, exhaust stack.
      k.block("gloss", [0.8, 1.6, -0.1], [0.05, 0.36, 0.62], 0.03, [0, 0, 0.2]);
      k.block("dark", [0.9, 1.3, 0.38], [0.12, 0.6, 0.1], 0.03);
      k.at(0.72, 1.3, 0.52, () => {
        k.lathe("chrome", "y", [[0.085, 0], [0.085, 0.72], [0.11, 0.76], [0.11, 0.98], [0.09, 1.02], [0.07, 0.98]], 16);
        k.lathe("hot", "y", [[0.07, 0.98], [0, 0.86]], 12);
      });
      lamp(k, 0.5, 0.9, -1.68, 0.14);
      k.at(0.88, 0.92, 1.84, () => nozzle(k, 0.2, 0.3));
      k.at(0.34, 1.84, -0.66, () => k.lathe("head", "z", [[0.1, 0.02], [0.09, -0.04], [0, -0.06]], 12));
      k.at(0.34, 1.84, -0.66, () => k.lathe("dark", "z", [[0.02, 0.08], [0.115, 0.05], [0.12, -0.03], [0.1, -0.03]], 12));
      k.block("chrome", [1.02, 1.5, -0.62], [0.06, 0.2, 0.12], 0.03);
    });
    // Grille.
    for (let i = 0; i < 4; i++) k.block("dark", [0, 0.76 + i * 0.075, -1.7], [0.62, 0.04, 0.05], 0.012);
    // The driver stands in the roof hatch.
    k.flag("cabin", () => {
      k.at(0, 1.98, -0.18, () => k.lathe("dark", "y", [[0.36, -0.02], [0.38, 0.05], [0.33, 0.09], [0.28, 0.04], [0.26, -0.05], [0, -0.05]], 22));
    });
    k.moving(PART.loose + 2, [0, 1.98, 0.14], () =>
      k.flag("cabin", () => k.at(0, 2.06, 0.24, () => k.lathe("paint", "z", [[0, -0.02], [0.3, -0.02], [0.33, 0.01], [0.3, 0.05], [0, 0.06]], 20), -0.5)));
    driver(k, 0, 2.02, -0.18, 0.92);
    // Tail gate.
    k.block("dark", [0, 1.02, 1.66], [1.24, 0.72, 0.1], 0.05);
    target(k, 0, 1.04, 1.76, 0.36, 0.3);
    const [h0, w0, h1, w1] = sticker("hazard");
    for (const x of [-0.72, 0.72]) k.sticker("decal", [h0, w0, h1, w1], (s, t) => [x + (s - 0.5) * 0.22, 1.02 + (t - 0.5) * 0.66, 1.645], 1);
    tailMark(k, 0.86, 1.46, 1.5, 0.95);
  },
};
