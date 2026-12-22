import { PART } from "../slots";
import { bumper, driver, lamp, nozzle, numberOnTop, onSides, plan, tailMark, target, tub, wheel } from "./parts";
import type { Model } from "./index";

/** Comet: a long yellow teardrop with a dorsal rocket and three great tail fins. */
export const comet: Model = {
  jets: [{ x: 0, y: 1.27, z: 1.72, r: 0.42 }],
  build(k, g) {
    const body = k.loft("paint", [
      { z: -1.66, w: 0.17, bottom: 0.42, top: 0.68, up: 2.1, down: 2.1 },
      { z: -1.2, w: 0.4, bottom: 0.33, top: 0.86, up: 2.2, down: 2.3 },
      { z: -0.5, w: 0.6, bottom: 0.27, top: 1.04, up: 2.4, down: 2.6 },
      { z: 0.3, w: 0.68, bottom: 0.27, top: 1.1, up: 2.5, down: 2.6 },
      { z: 1.0, w: 0.64, bottom: 0.32, top: 1.02, up: 2.4, down: 2.6 },
      { z: 1.52, w: 0.46, bottom: 0.44, top: 0.94, up: 2.3, down: 2.4 },
    ], { rows: 22, cap: 0.1 });
    // Chrome nose spike.
    k.at(0, 0.55, -1.72, () => k.lathe("chrome", "z", [[0, -0.34], [0.05, -0.29], [0.1, -0.15], [0.14, 0], [0.13, 0.05]], 18));
    const path = plan(1.24, 1.66, 2.6, 0.32, 0.1);
    bumper(k, path, 0.44, 0.32, [[-0.13, 0.13], [0.35, 0.65]]);
    k.both((s) => {
      wheel(k, s > 0 ? 2 : 1, 1.12, -0.92, 0.42, 0.34, "disc", true);
      wheel(k, s > 0 ? 4 : 3, 1.14, 0.98, 0.44, 0.38, "disc");
      // Teardrop spats over the wheels, tied to the hull by blades.
      k.moving(s > 0 ? PART.loose + 1 : PART.loose + 4, [0.9, 0.8, -0.9], () => {
        k.loft("paint", [
          { z: -1.4, w: 0.08, bottom: 0.52, top: 0.68, x: 1.08, up: 2.2 },
          { z: -1.05, w: 0.25, bottom: 0.56, top: 0.95, x: 1.1, up: 2.6, belt: 0.2 },
          { z: -0.6, w: 0.23, bottom: 0.56, top: 0.88, x: 1.1, up: 2.6, belt: 0.2 },
          { z: 0.05, w: 0.05, bottom: 0.6, top: 0.7, x: 1.04, up: 2.2 },
        ], { rows: 10, around: 16, cap: 0.03 });
        k.block("team", [1.1, 0.94, -0.86], [0.1, 0.04, 0.4], 0.02);
      });
      k.loft("paint", [
        { z: 0.42, w: 0.06, bottom: 0.5, top: 0.68, x: 1.06, up: 2.2 },
        { z: 0.85, w: 0.27, bottom: 0.56, top: 1.0, x: 1.12, up: 2.6, belt: 0.2 },
        { z: 1.25, w: 0.24, bottom: 0.56, top: 0.92, x: 1.12, up: 2.6, belt: 0.2 },
        { z: 1.72, w: 0.05, bottom: 0.6, top: 0.72, x: 1.1, up: 2.2 },
      ], { rows: 10, around: 16, cap: 0.03 });
      k.fin("dark", [
        { lead: [0.4, 0.6, -1.12], trail: [0.5, 0.62, -0.66], thick: 0.08 },
        { lead: [0.95, 0.62, -1.02], trail: [0.95, 0.64, -0.7], thick: 0.06 },
      ]);
      // Comet-tail wings: long roots, tips swept far back.
      k.moving(s > 0 ? PART.loose : PART.loose + 3, [0.6, 0.95, 0.9], () => {
        k.fin("team", [
          { lead: [0.5, 0.94, 0.05], trail: [0.42, 0.98, 1.5], thick: 0.1 },
          { lead: [0.95, 1.16, 0.85], trail: [0.9, 1.2, 1.72], thick: 0.07 },
          { lead: [1.38, 1.52, 1.5], trail: [1.4, 1.56, 2.02], thick: 0.035 },
        ], { rows: 7 });
        k.block("band", [1.4, 1.54, 1.78], [0.05, 0.06, 0.5], 0.02, [0.08, 0, 0.3]);
      });
      lamp(k, 0.3, 0.72, -1.42, 0.1, -0.35);
      k.block("dark", [0.655, 0.72, 0.35], [0.05, 0.16, 0.5], 0.02, [0, 0, 0.1]);
      for (let i = 0; i < 3; i++) k.block("chrome", [0.67, 0.72, 0.18 + i * 0.17], [0.05, 0.13, 0.03], 0.01);
    });
    // Dorsal rocket with a tall fin.
    k.at(0, 1.27, 0, () => {
      k.lathe("dark", "z", [[0, 0.62], [0.2, 0.6], [0.3, 0.52]], 26);
      k.lathe("chrome", "z", [[0.3, 0.52], [0.38, 0.46], [0.42, 0.52]], 26);
      k.lathe("paint", "z", [[0.42, 0.52], [0.46, 0.75], [0.47, 1.05], [0.45, 1.3]], 28);
      k.lathe("dark", "z", [[0.45, 1.3], [0.43, 1.33], [0.41, 1.45], [0.38, 1.5]], 28);
      k.at(0, 0, 1.72, () => nozzle(k, 0.42, 0.34, { slot: "chrome", fan: true }));
    });
    k.moving(PART.loose + 2, [0, 1.7, 1.1], () => {
      k.fin("team", [
        { lead: [0, 1.62, 0.66], trail: [0, 1.66, 1.42], thick: 0.11 },
        { lead: [0, 2.0, 1.14], trail: [0, 2.0, 1.66], thick: 0.075 },
        { lead: [0, 2.28, 1.56], trail: [0, 2.28, 1.86], thick: 0.04 },
      ], { rows: 6 });
    });
    tub(k, 0, 1.06, -0.12, 0.35, 0.5);
    driver(k, 0, 1.18, -0.06, 0.95);
    // Bullseye below the rocket.
    k.loft("dark", [
      { z: 1.35, w: 0.42, bottom: 0.34, top: 0.94 },
      { z: 1.72, w: 0.38, bottom: 0.36, top: 0.9 },
    ], { rows: 2, around: 16, cap: 0.05 });
    target(k, 0, 0.65, 1.84, 0.27, 0.4);
    tailMark(k, 0.82, 0.68, 1.6, 0.8);
    numberOnTop(k, body, 0, -0.95, 0.22);
    onSides(k, "star", (y, z) => body.side(y, z), 0.7, -0.35, 0.16);
    g.flag("cabin", () =>
      g.at(0, 1.05, -0.3, () =>
        g.lathe("gloss", "y", [[1, 0], [0.96, 0.13], [0.82, 0.26], [0.6, 0.35]], 24, { from: Math.PI, to: Math.PI * 2, sx: 0.36, sy: 0.62 })));
  },
};
