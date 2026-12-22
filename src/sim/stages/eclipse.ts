/** Eclipse: a crescent moon and a small round moon, joined by two bridges. */
import type { Point } from "../stage.ts";
import { hill, mount, sum } from "./height.ts";
import { polar, round, start, twice, type Layout } from "./layout.ts";
import { cut, disc, join, melt, road, sector } from "./shape.ts";

const at = (degrees: number, r = 50): Point => polar(degrees, r, -4, 0);
const SWEEP = 114;
const STEPS = Array.from({ length: 17 }, (_, i) => i / 8 - 1);
const bridge = (side: number, half: number) =>
  road([at(270 - 43 * side, 44), [30, 9 * side]], half);
/** Both tips of the crescent, from a heading on. */
const tips = (from: number) => {
  const upper = sector(-4, 0, from, 45),
    ring = disc(-4, 0, 30);
  return cut(
    0,
    join(upper, (x, z) => upper(x, -z)),
    ring,
    bridge(-1, 9.5),
    bridge(1, 9.5),
  );
};
export const eclipse: Layout = {
  arena: "eclipse",
  floor: melt(
    5,
    road(
      STEPS.map((t) => at(270 + t * SWEEP)),
      STEPS.map((t) => 12.5 + 9.5 * (1 - t * t)),
    ),
    disc(37, 0, 21),
    bridge(-1, 8.4),
    bridge(1, 8.4),
  ),
  ground: sum(
    // The small moon is a high table. The bridges are its ramps.
    mount(disc(37, 0, 21), 5.5, 32),
    hill(...at(270, 51), 2.6, 21, 17),
    hill(...at(325, 52), -1.8, 14),
    hill(...at(215, 52), -1.8, 14),
    hill(...at(0, 50), 1.4, 11),
    hill(...at(180, 50), 1.4, 11),
  ),
  solids: [
    round(38, 0, 3, 5, "dome"),
    ...twice("topBottom", [
      round(...at(300, 58), 2.6, 4, "rock"),
      round(...at(345, 50), 2.4, 4, "rock"),
    ]),
  ],
  // The moon shot: over either bridge to the small moon.
  pads: twice("topBottom", [{ x: 4, z: -19, hx: 6, hz: 3, a: 1.92 }]),
  lanes: [
    [
      at(270, 42),
      at(300, 46),
      at(318, 40),
      [6, -16],
      [34, -13],
      [48, 0],
      [34, 13],
      [6, 16],
      at(222, 40),
      at(240, 46),
      at(270, 42),
    ],
    [
      at(20),
      at(345, 43),
      at(318, 50),
      at(292, 50),
      at(270, 52),
      at(248, 50),
      at(222, 50),
      at(195, 43),
      at(160),
    ],
  ],
  starts: twice("topBottom", [
    start(...at(8), -20, -41),
    start(...at(326, 58), ...at(296, 48)),
    start(34, -14, 4, -16),
    start(...at(305, 42), ...at(330, 40)),
  ]),
  // The tips shrink, step by step, and then the small moon loses its far side.
  falls: [tips(14), tips(-8), tips(-24), disc(72, 0, 20)],
};
