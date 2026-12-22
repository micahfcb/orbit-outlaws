import { PART } from "../slots";
import { bumper, driver, nozzle, numberOnTop, plan, tailMark, target, tub, wheel } from "./parts";
import type { Model } from "./index";

/** Viper: a wedge pressed flat to the floor, with fangs in front and a broad wing behind. */
export const viper: Model = {
  jets: [
    { x: -0.62, y: 0.66, z: 1.8, r: 0.21 },
    { x: 0.62, y: 0.66, z: 1.8, r: 0.21 },
  ],
  build(k, g) {
    const body = k.loft("paint", [
      { z: -1.68, w: 0.6, bottom: 0.26, top: 0.42, up: 3.4, down: 4, tuck: 0.8 },
      { z: -1.1, w: 0.78, bottom: 0.22, top: 0.62, up: 3.6, down: 4, tuck: 0.78 },
      { z: -0.4, w: 0.84, bottom: 0.2, top: 0.82, up: 3.6, down: 4, tuck: 0.76 },
      { z: 0.4, w: 0.86, bottom: 0.2, top: 0.9, up: 3.8, down: 4, tuck: 0.78 },
      { z: 1.5, w: 0.84, bottom: 0.3, top: 0.84, up: 4, down: 4, tuck: 0.84 },
    ], { rows: 20, cap: 0.08 });
    const path = plan(1.28, 1.68, 3.4, 0.2, 0.05);
    bumper(k, path, 0.4, 0.28, [[-0.15, 0.15], [0.355, 0.645]]);
    k.both((s) => {
      wheel(k, s > 0 ? 2 : 1, 1.12, -0.98, 0.38, 0.38, "sport", true);
      wheel(k, s > 0 ? 4 : 3, 1.12, 1.0, 0.45, 0.48, "sport");
      // Muscular haunches.
      k.moving(s > 0 ? PART.loose + 1 : PART.loose + 4, [0.8, 0.7, -0.98], () =>
        k.at(1.08, 0.39, -0.98, () =>
          k.guard("paint", [[-0.42, 0.3], [-0.32, 0.45], [-0.12, 0.52], [0.1, 0.5], [0.22, 0.45], [0.25, 0.4], [0.2, 0.41], [0.08, 0.45], [-0.3, 0.4]], 0.3, 3.3, { stretch: 0.7, drop: 0.12 })));
      k.at(1.06, 0.46, 1.0, () =>
        k.guard("paint", [[-0.42, 0.36], [-0.34, 0.54], [-0.12, 0.62], [0.14, 0.6], [0.28, 0.54], [0.31, 0.48], [0.26, 0.48], [0.12, 0.54], [-0.32, 0.48]], -0.1, 2.8, { stretch: 0.1 }));
      // Side pods with deep intakes.
      k.loft("paint", [
        { z: -0.42, w: 0.12, bottom: 0.24, top: 0.52, x: 1.0, up: 3 },
        { z: 0.5, w: 0.26, bottom: 0.24, top: 0.8, x: 1.0, up: 3.4 },
      ], { rows: 6, around: 14, cap: 0.05 });
      k.block("dark", [1.04, 0.62, 0.02], [0.24, 0.2, 0.36], 0.05, [0, -0.2, 0]);
      k.block("band", [1.24, 0.34, 0.05], [0.05, 0.06, 0.8], 0.02);
      // Fangs.
      k.tube("chrome", [[0.4, 0.44, -1.74], [0.42, 0.34, -1.95], [0.38, 0.12, -1.97]], (t) => 0.105 * (1 - t * 0.9), 10);
      k.block("dark", [0.4, 0.46, -1.8], [0.3, 0.12, 0.16], 0.04);
      // Slit eyes.
      k.block("dark", [0.44, 0.585, -1.4], [0.42, 0.07, 0.2], 0.03, [0.2, -0.32, -0.12]);
      k.block("head", [0.44, 0.61, -1.43], [0.34, 0.045, 0.1], 0.02, [0.2, -0.32, -0.12]);
      // Wing struts and end plates.
      k.fin("dark", [
        { lead: [0.62, 0.8, 1.12], trail: [0.62, 0.8, 1.5], thick: 0.07 },
        { lead: [0.62, 1.42, 1.3], trail: [0.62, 1.42, 1.62], thick: 0.06 },
      ]);
      k.moving(s > 0 ? PART.loose : PART.loose + 3, [0.62, 1.45, 1.4], () => {
        k.fin("team", [
          { lead: [0.0, 1.46, 1.18], trail: [0.0, 1.55, 1.66], thick: 0.1 },
          { lead: [0.7, 1.46, 1.18], trail: [0.7, 1.55, 1.68], thick: 0.1 },
          { lead: [1.34, 1.42, 1.3], trail: [1.34, 1.5, 1.74], thick: 0.06 },
        ]);
        k.fin("dark", [
          { lead: [1.35, 1.24, 1.2], trail: [1.35, 1.3, 1.76], thick: 0.05 },
          { lead: [1.36, 1.66, 1.4], trail: [1.36, 1.72, 1.86], thick: 0.04 },
        ]);
      });
      k.at(0.62, 0.66, 1.8, () => nozzle(k, 0.21, 0.3));
    });
    // Louvred engine cover.
    for (let i = 0; i < 5; i++) k.block("dark", [0, body.top(0, 0.78 + i * 0.15) + 0.02, 0.78 + i * 0.15], [0.86 - i * 0.05, 0.05, 0.09], 0.02, [0.35, 0, 0]);
    k.moving(PART.loose + 2, [0, 0.8, -1.0], () => {
      const y = (z: number) => body.top(0.0, z);
      k.block("team", [0, y(-1.0) + 0.005, -1.0], [0.16, 0.03, 0.7], 0.014, [0.27, 0, 0]);
    });
    tub(k, 0, 0.86, 0.02, 0.36, 0.52);
    driver(k, 0, 0.97, 0.08, 0.95);
    k.loft("dark", [
      { z: 1.4, w: 0.84, bottom: 0.38, top: 0.86, up: 5, down: 5 },
      { z: 1.64, w: 0.82, bottom: 0.4, top: 0.84, up: 5, down: 5 },
    ], { rows: 2, around: 18, cap: 0.05 });
    target(k, 0, 0.68, 1.76, 0.29, 0.42);
    tailMark(k, 1.0, 0.92, 1.42, 0.72);
    numberOnTop(k, body, 0.0, -0.72, 0.2);
    g.flag("cabin", () =>
      g.at(0, 0.84, -0.14, () =>
        g.lathe("gloss", "y", [[1, 0], [0.96, 0.14], [0.8, 0.28], [0.55, 0.36]], 24, { from: Math.PI, to: Math.PI * 2, sx: 0.38, sy: 0.7 })));
  },
};
