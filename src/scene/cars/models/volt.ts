import type { V3 } from "../kit";
import { PART } from "../slots";
import { bumper, driver, lamp, nozzle, numberOnTop, onSides, plan, tailMark, target, wheel } from "./parts";
import type { Model } from "./index";

/** Volt: an electric buggy. Fat knobbly tyres, open cage, coil springs and two tesla towers. */
export const volt: Model = {
  jets: [
    { x: -0.52, y: 0.72, z: 1.78, r: 0.18 },
    { x: 0.52, y: 0.72, z: 1.78, r: 0.18 },
  ],
  build(k) {
    const body = k.loft("paint", [
      { z: -1.5, w: 0.34, bottom: 0.5, top: 0.76, up: 2.8, down: 3 },
      { z: -1.0, w: 0.46, bottom: 0.42, top: 0.92, up: 3, down: 3 },
      { z: -0.4, w: 0.54, bottom: 0.38, top: 1.02, up: 3.2, down: 3 },
      { z: 0.5, w: 0.58, bottom: 0.38, top: 0.98, up: 3.4, down: 3 },
      { z: 1.3, w: 0.52, bottom: 0.46, top: 0.92, up: 3.4, down: 3 },
    ], { rows: 14, cap: 0.1 });
    const path = plan(1.0, 1.66, 2.8, 0.1, 0.05);
    bumper(k, path, 0.5, 0.32, [[-0.15, 0.15], [0.36, 0.64]]);
    k.both((s) => {
      wheel(k, s > 0 ? 2 : 1, 1.14, -1.0, 0.52, 0.42, "knob", true);
      wheel(k, s > 0 ? 4 : 3, 1.14, 1.0, 0.58, 0.48, "knob");
      // Wishbones and coil springs.
      for (const [z, y] of [[-1.0, 0.52], [1.0, 0.58]] as const) {
        k.tube("steel", [[0.4, y - 0.1, z - 0.22], [0.98, y - 0.04, z]], 0.035, 6);
        k.tube("steel", [[0.4, y - 0.1, z + 0.22], [0.98, y - 0.04, z]], 0.035, 6);
        const a: V3 = [0.5, y + 0.52, z],
          b: V3 = [0.92, y + 0.06, z];
        k.tube("steel", [a, b], 0.035, 6);
        const turns = k.detail === 0 ? 3 : 5,
          coil: V3[] = [];
        for (let i = 0; i <= turns * 8; i++) {
          const t = i / (turns * 8),
            w = t * turns * Math.PI * 2;
          coil.push([a[0] + (b[0] - a[0]) * t + Math.cos(w) * 0.075, a[1] + (b[1] - a[1]) * t + Math.cos(w) * 0.06, z + Math.sin(w) * 0.095]);
        }
        k.tube("gold", coil, 0.022, 5, { smooth: turns * 12 });
      }
      // Cage.
      k.moving(s > 0 ? PART.loose + 1 : PART.loose + 4, [0.55, 1.0, -0.4], () => {
        k.tube("team", [[0.5, 0.92, -0.72], [0.52, 1.42, -0.28], [0.5, 1.72, 0.2], [0.5, 1.7, 0.62], [0.52, 0.95, 1.12]], 0.055, 8, { smooth: 18 });
      });
      k.tube("team", [[0.54, 0.86, -0.5], [0.68, 0.92, 0.1], [0.56, 0.9, 0.85]], 0.045, 8, { smooth: 10 });
      // Small mudguards.
      k.at(1.14, 0.52, -1.0, () =>
        k.guard("paint", [[-0.25, 0.6], [-0.2, 0.66], [0, 0.69], [0.2, 0.66], [0.25, 0.6], [0.18, 0.62], [0, 0.645], [-0.18, 0.62]], 0.85, 2.5));
      k.at(1.14, 0.58, 1.0, () =>
        k.guard("paint", [[-0.28, 0.66], [-0.22, 0.73], [0, 0.76], [0.22, 0.73], [0.28, 0.66], [0.2, 0.68], [0, 0.71], [-0.2, 0.68]], 0.7, 2.4));
      // Tesla towers.
      k.moving(s > 0 ? PART.loose : PART.loose + 3, [0.52, 1.0, 1.12], () =>
        k.at(0.52, 0.94, 1.12, () => {
          k.lathe("dark", "y", [[0.2, 0], [0.19, 0.08], [0.1, 0.12]], 16);
          k.lathe("steel", "y", [[0.075, 0.1], [0.06, 0.95]], 12);
          for (let i = 0; i < 5; i++) k.at(0, 0.2 + i * 0.13, 0, () => k.lathe("gold", "y", [[0.07, -0.035], [0.15 - i * 0.014, -0.03], [0.17 - i * 0.014, 0], [0.15 - i * 0.014, 0.03], [0.07, 0.035]], 18));
          k.at(0, 0.98, 0, () => k.lathe("engine", "y", [[0, 0.15], [0.1, 0.11], [0.15, 0], [0.1, -0.11], [0.05, -0.14]], 18));
        }));
      lamp(k, 0.3, 0.86, -1.34, 0.13, -0.15);
      k.at(0.52, 0.72, 1.78, () => nozzle(k, 0.18, 0.3));
    });
    k.moving(PART.loose + 2, [0, 1.72, 0.3], () => {
      k.tube("team", [[-0.5, 1.72, 0.2], [0, 1.76, 0.2], [0.5, 1.72, 0.2]], 0.05, 8);
      k.tube("team", [[-0.5, 1.7, 0.62], [0, 1.74, 0.62], [0.5, 1.7, 0.62]], 0.05, 8);
      k.block("team", [0, 1.78, 0.41], [0.72, 0.05, 0.42], 0.025);
    });
    k.tube("steel", [[-0.42, 0.62, -1.72], [-0.3, 0.86, -1.7], [0.3, 0.86, -1.7], [0.42, 0.62, -1.72]], 0.04, 7, { smooth: 12 });
    k.block("steel", [0, 0.52, -1.82], [0.86, 0.18, 0.12], 0.05);
    // Open seat.
    k.flag("cabin", () => {
      k.at(0, 0.99, 0.12, () => k.lathe("dark", "y", [[1, 0.02], [0.85, -0.05], [0, -0.06]], 20, { sx: 0.42, sy: 0.55 }));
      k.block("suit", [0, 1.16, 0.5], [0.52, 0.5, 0.14], 0.06, [0.18, 0, 0], [0.8, 1]);
    });
    driver(k, 0, 1.12, 0.12, 1);
    // Battery box and bullseye.
    k.loft("dark", [
      { z: 1.1, w: 0.62, bottom: 0.44, top: 1.0, up: 6, down: 6 },
      { z: 1.6, w: 0.6, bottom: 0.44, top: 0.98, up: 6, down: 6 },
    ], { rows: 2, around: 18, cap: 0.05 });
    target(k, 0, 0.8, 1.74, 0.3, 0.35);
    tailMark(k, 0.84, 1.36, 1.1, 0.7);
    numberOnTop(k, body, 0, -0.86, 0.2);
    onSides(k, "star", (y, z) => body.side(y, z), 0.72, -0.05, 0.17);
  },
};
