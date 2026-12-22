import type { V3 } from "../kit";
import { PART } from "../slots";
import { bumper, driver, lamp, nozzle, numberOnTop, plan, tailMark, target, tub, wheel } from "./parts";
import type { Model } from "./index";

/** Blaze: a hot rod. Long nose, bare chrome engine, side pipes, huge back tyres. */
export const blaze: Model = {
  jets: [
    { x: -0.5, y: 0.6, z: 1.82, r: 0.2 },
    { x: 0.5, y: 0.6, z: 1.82, r: 0.2 },
  ],
  build(k, g) {
    const body = k.loft("paint", [
      { z: -1.38, w: 0.4, bottom: 0.4, top: 1.0, up: 3, down: 3.4, tuck: 0.8 },
      { z: -0.9, w: 0.46, bottom: 0.36, top: 1.03, up: 3, down: 3.4, tuck: 0.8 },
      { z: -0.1, w: 0.56, bottom: 0.34, top: 1.07, up: 3.2, down: 3.4, tuck: 0.84 },
      { z: 0.6, w: 0.66, bottom: 0.34, top: 1.08, up: 3, down: 3.4, tuck: 0.84 },
      { z: 1.15, w: 0.62, bottom: 0.38, top: 1.02, up: 2.6, down: 3, tuck: 0.84 },
      { z: 1.55, w: 0.42, bottom: 0.48, top: 0.8, up: 2.3, down: 2.6 },
    ], { rows: 20, cap: 0.08 });
    // Tombstone grille.
    k.at(0, 0.7, -1.46, () => {
      k.loft("chrome", [
        { z: -0.05, w: 0.39, bottom: -0.32, top: 0.35, up: 2.6, down: 4 },
        { z: 0.05, w: 0.42, bottom: -0.34, top: 0.37, up: 2.6, down: 4 },
      ], { rows: 1, cap: 0.03 });
      for (let i = -3; i <= 3; i++) k.block("dark", [i * 0.09, -0.01, -0.09], [0.045, 0.5 - Math.abs(i) * 0.05, 0.03], 0.01);
    });
    const path = plan(1.22, 1.72, 3, 0.2, 0.05);
    bumper(k, path, 0.42, 0.3, [[-0.12, 0.12], [0.36, 0.64]]);
    k.block("steel", [0, 0.44, -1.88], [0.95, 0.18, 0.12], 0.05);
    k.both((s) => {
      wheel(k, s > 0 ? 2 : 1, 1.06, -1.06, 0.42, 0.3, "chrome", true);
      wheel(k, s > 0 ? 4 : 3, 1.1, 0.96, 0.62, 0.58, "chrome");
      k.tube("chrome", [[0.3, 0.5, -1.06], [0.94, 0.44, -1.06]], 0.045, 7);
      k.tube("chrome", [[0.4, 0.62, -0.7], [0.9, 0.46, -1.0]], 0.03, 6);
      // Cycle wings on the small front wheels.
      k.moving(s > 0 ? PART.loose + 1 : PART.loose + 4, [0.9, 0.8, -1.06], () =>
        k.at(1.06, 0.43, -1.06, () =>
          k.guard("team", [[-0.2, 0.44], [-0.16, 0.5], [0, 0.53], [0.16, 0.5], [0.2, 0.44], [0.13, 0.46], [0, 0.49], [-0.13, 0.46]], 0.9, 2.9)));
      // Rear arches hug the big tyres.
      k.at(1.0, 0.63, 0.96, () =>
        k.guard("paint", [[-0.46, 0.5], [-0.4, 0.68], [-0.16, 0.76], [0.1, 0.74], [0.18, 0.69], [0.12, 0.68], [-0.14, 0.7], [-0.38, 0.62]], 0.35, 2.9, { drop: 0.1 }));
      // Four swept side pipes.
      for (let i = 0; i < 4; i++) {
        const z = -0.92 + i * 0.19;
        k.tube("chrome", [[0.4, 0.92, z], [0.68, 0.96, z + 0.06], [0.82, 1.12, z + 0.22], [0.9, 1.3, z + 0.42]] as V3[], 0.052, 8, { smooth: 10 });
        k.at(0.905, 1.31, z + 0.43, () => k.lathe("hot", "y", [[0.045, 0.02], [0, 0.0]], 10), 0.6, 0, -0.35);
      }
      lamp(k, 0.56, 0.86, -1.42, 0.14, -0.05);
      k.tube("chrome", [[0.36, 0.78, -1.34], [0.54, 0.84, -1.36]], 0.03, 6);
      k.at(0.5, 0.6, 1.82, () => nozzle(k, 0.2, 0.42, { slot: "chrome" }));
      // Engine heads.
      k.block("chrome", [0.19, 1.16, -0.72], [0.17, 0.14, 0.72], 0.035, [0, 0, -0.5]);
    });
    // The blower.
    k.moving(PART.loose + 2, [0, 1.2, -0.72], () => {
      k.block("steel", [0, 1.22, -0.72], [0.26, 0.16, 0.66], 0.03);
      k.block("chrome", [0, 1.36, -0.72], [0.34, 0.18, 0.52], 0.07);
      for (let i = 0; i < 5; i++) k.block("dark", [0, 1.36, -0.92 + i * 0.1], [0.36, 0.1, 0.02], 0.006);
      k.block("team", [0, 1.55, -0.78], [0.5, 0.2, 0.4], 0.07, [0, 0, 0], [0.92, 0.8]);
      k.both(() => k.at(0.125, 1.56, -0.99, () => k.lathe("dark", "z", [[0.085, 0], [0.095, -0.03], [0.075, -0.035], [0.06, 0.03], [0, 0.03]], 14)));
    });
    // Cockpit, chopped screen.
    tub(k, 0, 1.03, 0.34, 0.44, 0.44, { slot: "chrome" });
    driver(k, 0, 1.17, 0.36, 1);
    // Duck tail and bullseye.
    k.moving(PART.loose, [0, 1.0, 1.3], () =>
      k.fin("team", [
        { lead: [-0.66, 1.0, 1.14], trail: [-0.62, 1.2, 1.62], thick: 0.07 },
        { lead: [0, 1.04, 1.1], trail: [0, 1.26, 1.66], thick: 0.09 },
        { lead: [0.66, 1.0, 1.14], trail: [0.62, 1.2, 1.62], thick: 0.07 },
      ], { rows: 6 }));
    k.moving(PART.loose + 3, [0.3, 0.8, 1.6], () => k.block("dark", [0, 0.48, 1.62], [0.6, 0.1, 0.2], 0.04));
    target(k, 0, 0.84, 1.68, 0.3, 0.42);
    tailMark(k, 0.7, 1.14, 0.98, 0.78);
    numberOnTop(k, body, 0, 0.98, 0.18);
    g.flag("cabin", () =>
      g.at(0, 1.08, 0.02, () => {
        const w = 0.42;
        g.patch("gloss", [
          [[-w, 0, 0.12], [-w * 0.7, 0, -0.04], [0, 0, -0.1], [w * 0.7, 0, -0.04], [w, 0, 0.12]],
          [[-w * 0.92, 0.3, 0.24], [-w * 0.64, 0.32, 0.1], [0, 0.33, 0.05], [w * 0.64, 0.32, 0.1], [w * 0.92, 0.3, 0.24]],
        ]);
      }));
  },
};
