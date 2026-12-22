import { PART } from "../slots";
import { driver, lamp, nozzle, plan, tailMark, target } from "./parts";
import type { Model } from "./index";

/** Orbit: a hovering saucer with a glass bubble and a ring of lights that never stops turning. */
export const orbit: Model = {
  jets: [
    { x: -0.62, y: 0.78, z: 1.62, r: 0.2 },
    { x: 0.62, y: 0.78, z: 1.62, r: 0.2 },
  ],
  build(k, g) {
    const sy = 1.1;
    k.lathe("paint", "y", [
      [0.5, 1.2], [0.7, 1.16], [0.92, 1.06], [1.1, 0.93], [1.2, 0.84],
    ], 48, { sy });
    k.lathe("dark", "y", [[1.2, 0.84], [1.18, 0.8], [1.18, 0.68], [1.2, 0.64]], 48, { sy });
    k.lathe("paint", "y", [[1.24, 0.62], [1.1, 0.5], [0.85, 0.4], [0.6, 0.35, "dark"], [0.2, 0.32], [0, 0.32]], 44, { sy });
    // Turning light ring.
    k.moving(PART.spinner, [0, 0.74, 0], () => {
      k.at(0, 0.74, 0, () => {
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          k.at(Math.cos(a) * 1.22, 0, Math.sin(a) * 1.22 * 1, () => k.box(i % 3 ? "steel" : "engine", 0.1, 0.13, 0.2, 0.035), 0, -a, 0);
        }
      });
    });
    // Round bumper with the team band.
    const path = plan(1.24, 1.38, 2);
    k.band("rubber", path, [[-0.06, 0.5], [0.08, 0.46], [0.17, 0.52], [0.2, 0.62], [0.16, 0.7], [-0.02, 0.66]], 0, 1, 56, { closedProfile: true });
    k.band("band", path, [[0.06, 0.7], [0.12, 0.735], [0.2, 0.7], [0.235, 0.62], [0.2, 0.58]], 0, 1, 56, { closedProfile: true });
    // Collar, bubble seat, driver.
    k.lathe("team", "y", [[0.48, 1.16], [0.5, 1.25], [0.56, 1.27], [0.61, 1.22], [0.62, 1.14]], 36, { sy: 1.06 });
    k.flag("cabin", () => {
      k.lathe("dark", "y", [[0.5, 1.2], [0.4, 1.14], [0, 1.12]], 26);
      k.block("suit", [0, 1.32, 0.32], [0.5, 0.4, 0.12], 0.06, [0.2, 0, 0], [0.8, 1]);
    });
    driver(k, 0, 1.34, 0.04, 1);
    g.flag("cabin", () =>
      g.at(0, 1.2, 0, () => g.lathe("gloss", "y", [[0.54, 0], [0.585, 0.16], [0.56, 0.36], [0.46, 0.55], [0.3, 0.67], [0.14, 0.72], [0, 0.735]], 30, { sy: 1.06 })));
    // Hover pads glow through the underside.
    for (const [x, z] of [[-0.62, -0.62], [0.62, -0.62], [0, 0.75]] as const)
      k.at(x, 0.4, z, () => {
        k.lathe("dark", "y", [[0.36, 0.06], [0.34, -0.08], [0.26, -0.12]], 20);
        k.lathe("engine", "y", [[0.26, -0.1], [0.14, -0.13], [0, -0.14]], 18);
      });
    k.both((s) => {
      // Scoops and little fins keep front and back apart.
      k.moving(s > 0 ? PART.loose : PART.loose + 3, [0.7, 1.05, 0.95], () =>
        k.fin("team", [
          { lead: [0.72, 0.98, 0.55], trail: [0.66, 0.98, 1.28], thick: 0.1 },
          { lead: [0.92, 1.26, 1.0], trail: [0.86, 1.28, 1.52], thick: 0.07 },
          { lead: [1.02, 1.46, 1.36], trail: [0.98, 1.47, 1.68], thick: 0.035 },
        ]));
      k.moving(s > 0 ? PART.loose + 1 : PART.loose + 4, [0.8, 1.02, -0.6], () => {
        k.loft("accent", [
          { z: -0.98, w: 0.12, bottom: 0.84, top: 0.98, x: 0.72, up: 2.4 },
          { z: -0.55, w: 0.2, bottom: 0.9, top: 1.16, x: 0.78, up: 2.6 },
          { z: 0.1, w: 0.06, bottom: 0.96, top: 1.1, x: 0.88, up: 2.2 },
        ], { rows: 7, around: 14, cap: 0.05 });
      });
      lamp(k, 0.44, 0.84, -1.22, 0.16, -0.3);
      k.at(0.62, 0.78, 1.62, () => nozzle(k, 0.2, 0.34));
    });
    k.moving(PART.loose + 2, [0, 1.1, -0.9], () => k.block("accent", [0, 1.07, -0.92], [0.34, 0.06, 0.46], 0.03, [0.42, 0, 0]));
    // Ram lip.
    k.band("steel", path, [[0.16, 0.48], [0.25, 0.5], [0.29, 0.58], [0.25, 0.66], [0.16, 0.68]], -0.085, 0.085, 14, { closedProfile: true, ends: true });
    k.loft("dark", [
      { z: 1.0, w: 0.46, bottom: 0.52, top: 1.06 },
      { z: 1.56, w: 0.4, bottom: 0.52, top: 1.0 },
    ], { rows: 2, around: 16, cap: 0.05 });
    target(k, 0, 0.78, 1.67, 0.29, 0.35);
    tailMark(k, 0.95, 0.86, 1.16, 0.8);
  },
};
