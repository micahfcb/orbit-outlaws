import type { Kit } from "../kit";
import { PART } from "../slots";
import { bumper, driver, lamp, nozzle, numberOnTop, plan, ram, tailMark, target, tub, wheel } from "./parts";
import type { Model } from "./index";

/** Nova: a pearl ceramic racer slung between two rockets. */
export const nova: Model = {
  jets: [
    { x: -0.84, y: 1.2, z: 1.86, r: 0.33 },
    { x: 0.84, y: 1.2, z: 1.86, r: 0.33 },
  ],
  build(k: Kit, g: Kit) {
    k.loft("dark", [
      { z: -1.5, w: 0.8, bottom: 0.24, top: 0.5 },
      { z: 1.5, w: 0.86, bottom: 0.24, top: 0.56 },
    ], { rows: 2, around: 14 });
    const body = k.loft("paint", [
      { z: -1.62, w: 0.46, bottom: 0.44, top: 0.72, up: 2.6 },
      { z: -1.25, w: 0.66, bottom: 0.4, top: 0.88, up: 2.8 },
      { z: -0.6, w: 0.76, bottom: 0.38, top: 1.06 },
      { z: 0.1, w: 0.8, bottom: 0.38, top: 1.12 },
      { z: 0.8, w: 0.74, bottom: 0.4, top: 1.1 },
      { z: 1.42, w: 0.5, bottom: 0.46, top: 1.0 },
    ], { cap: 0.12 });
    const path = plan(1.3, 1.72, 3.1, 0.2, 0.1);
    bumper(k, path, 0.5, 0.36, [[-0.165, 0.165], [0.345, 0.655]]);
    ram(k, -1.93, 0.52, 1.3);
    k.both((s) => {
      // Skirt between the wheels.
      k.loft("paint", [
        { z: -0.52, w: 0.17, bottom: 0.3, top: 0.62, x: 1.02 },
        { z: 0.5, w: 0.2, bottom: 0.3, top: 0.72, x: 1.0 },
      ], { rows: 4, around: 14, cap: 0.05 });
      k.block("band", [1.2, 0.44, 0], [0.05, 0.08, 0.86], 0.02);
      wheel(k, s > 0 ? 2 : 1, 1.1, -0.98, 0.45, 0.42, "sport", true);
      wheel(k, s > 0 ? 4 : 3, 1.13, 1.0, 0.47, 0.46, "sport");
      // Front mudguards flow back into the skirts.
      k.moving(s > 0 ? PART.loose + 1 : PART.loose + 4, [0.8, 0.9, -0.98], () =>
        k.at(1.08, 0.46, -0.98, () => {
          k.guard("paint", [[-0.36, 0.4], [-0.3, 0.55], [-0.1, 0.61], [0.12, 0.6], [0.24, 0.55], [0.27, 0.49], [0.23, 0.49], [0.1, 0.54], [-0.3, 0.5]], 0.15, 3.35, { stretch: 0.22, drop: 0.08 });
          k.at(0, 0.6, 0.02, () => k.block("team", [0.02, 0.0, 0], [0.12, 0.05, 0.34], 0.02));
        }));
      // The rocket.
      k.at(0.84, 1.2, 0, () => {
        k.lathe("chrome", "z", [[0.2, -0.16], [0.27, -0.33], [0.33, -0.36], [0.37, -0.3]], 28);
        k.lathe("paint", "z", [[0.37, -0.3], [0.41, -0.1], [0.43, 0.25], [0.43, 0.8], [0.41, 1.1]], 28);
        k.lathe("team", "z", [[0.41, 1.1], [0.445, 1.12], [0.445, 1.3], [0.41, 1.32]], 28);
        k.lathe("dark", "z", [[0.41, 1.32], [0.39, 1.34], [0.37, 1.5], [0.34, 1.56]], 28);
        k.moving(PART.fan, [0, 0, 0], () => {
          k.lathe("team", "z", [[0.1, -0.1], [0.07, -0.26], [0, -0.32]], 14);
          for (let i = 0; i < 7; i++) k.at(0, 0, -0.14, () => k.block("dark", [0, 0.17, 0], [0.09, 0.2, 0.02], 0.006, [0, 0.5, 0]), 0, 0, (i / 7) * 6.283);
        });
        k.lathe("dark", "z", [[0.3, -0.2], [0.24, -0.06], [0, -0.05]], 20);
        k.at(0, 0, 1.86, () => nozzle(k, 0.34, 0.36, { fan: true }));
        // Cooling gills.
        for (let i = 0; i < 4; i++) k.block("dark", [0.415, 0.1, 0.2 + i * 0.13], [0.05, 0.2, 0.06], 0.015, [0.3, 0, 0]);
      });
      k.block("dark", [0.56, 0.98, 0.7], [0.4, 0.22, 0.8], 0.06);
      // Swept tail fins, the wide V that makes Nova's outline.
      k.moving(s > 0 ? PART.loose : PART.loose + 3, [0.98, 1.55, 1.1], () => {
        k.fin("team", [
          { lead: [0.94, 1.5, 0.52], trail: [0.98, 1.54, 1.5], thick: 0.1 },
          { lead: [1.16, 1.86, 1.0], trail: [1.18, 1.86, 1.74], thick: 0.07 },
          { lead: [1.27, 2.1, 1.38], trail: [1.28, 2.1, 1.88], thick: 0.04 },
        ]);
        k.block("dark", [1.28, 2.1, 1.62], [0.06, 0.07, 0.62], 0.025);
      });
      lamp(k, 0.5, 0.74, -1.62, 0.13, -0.22);
      k.block("steel", [0.3, 1.16, -0.98], [0.04, 0.03, 0.04], 0.01);
    });
    // Cockpit, driver, roll hoop.
    tub(k, 0, 1.06, 0.12, 0.42, 0.56);
    driver(k, 0, 1.2, 0.2);
    k.flag("cabin", () =>
      k.moving(PART.loose + 2, [0, 1.1, 0.6], () =>
        k.tube("chrome", [[-0.4, 1.02, 0.62], [-0.36, 1.42, 0.62], [0, 1.6, 0.64], [0.36, 1.42, 0.62], [0.4, 1.02, 0.62]], 0.045, 8, { smooth: 16 })));
    // Tail: bullseye between the rockets.
    k.loft("dark", [
      { z: 1.3, w: 0.4, bottom: 0.6, top: 1.24 },
      { z: 1.62, w: 0.4, bottom: 0.62, top: 1.18 },
    ], { rows: 2, around: 16, cap: 0.06 });
    target(k, 0, 0.98, 1.72, 0.33);
    tailMark(k, 1.02, 0.74, 1.62, 0.8);
    numberOnTop(k, body, 0, -1.08, 0.24);
    g.flag("cabin", () =>
      g.at(0, 1.1, -0.1, () =>
        g.lathe("gloss", "y", [[1, 0], [0.96, 0.14], [0.8, 0.28], [0.55, 0.37]], 24, { from: Math.PI * 1.02, to: Math.PI * 1.98, sx: 0.44, sy: 0.62 })));
  },
};
