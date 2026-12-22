/** Solar Flare: a rising sun. Five rays slide down from one great, high arc to the plaza. */
import type { Point } from "../stage.ts";
import { bank, mount, sum } from "./height.ts";
import { polar, round, start, twice, type Layout } from "./layout.ts";
import { cut, disc, melt, road } from "./shape.ts";

const SUN: Point = [0, 32];
const at = (degrees: number, r: number) => polar(degrees, r, ...SUN);
const RAYS = [-80, -40, 0, 40, 80];
const ARC = 61;
const arc = (from: number, to: number, r = ARC) =>
  Array.from({ length: 13 }, (_, i) => at(from + ((to - from) * i) / 12, r));

const land = melt(
  5,
  disc(...SUN, 27),
  road(arc(-80, 80), 10),
  ...RAYS.map((a) => road([SUN, at(a, ARC + 6)], 9.2)),
);
export const solar: Layout = {
  arena: "solar",
  floor: cut(0, land, disc(...SUN, 8)),
  // The arc is a high terrace. Every ray is a slide down to the sun.
  ground: sum(
    mount(cut(0, disc(...SUN, 200), disc(...SUN, 53)), 5, 27),
    bank(disc(...SUN, 70), 0.8, 10),
  ),
  solids: [
    round(0, -31, 2.6, 6, "sunstone"),
    ...twice("leftRight", [
      round(...at(-40, 59), 2.4, 5, "sunstone"),
      round(-15, 17, 2.2, 4, "sunstone"),
    ]),
  ],
  // Slingshots: up the rays and out to the arc.
  pads: [
    { x: 0, z: 5, hx: 3.5, hz: 3, a: 0 },
    ...twice("leftRight", [{ x: 20, z: 6, hx: 3.5, hz: 3, a: 0.7 }]),
  ],
  lanes: [
    [
      ...arc(-80, 80, 57),
      at(80, 40),
      at(110, 18),
      at(180, 18),
      at(250, 18),
      at(-80, 40),
      at(-80, 57),
    ],
    [at(-40, 54), at(-40, 34), at(-20, 19), at(20, 19), at(40, 34), at(40, 54)],
    [at(0, 52), at(0, 19)],
  ],
  starts: twice("leftRight", [
    start(-52, -1, -27, -5),
    start(-27, -18, -26, 7),
    start(-47, 24, -22, 21),
    start(-17, 38, -26, 14),
  ]),
};
