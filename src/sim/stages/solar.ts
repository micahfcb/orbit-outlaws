/** Solar Flare: a rising sun. Five rays fan out from the plaza to one great arc. */
import type { Point } from "../stage.ts";
import { bank, hill, sum } from "./height.ts";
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
  ground: sum(
    hill(...at(-40, 38), 1.8, 13),
    hill(...at(40, 38), 1.8, 13),
    hill(...at(0, 38), 2.4, 16),
    hill(...at(-80, 60), 1.2, 12),
    hill(...at(80, 60), 1.2, 12),
    bank(disc(...SUN, 70), 0.8, 10),
  ),
  solids: [...twice("leftRight", [round(...at(-40, 59), 2.4, 5, "sunstone")])],
  // The slingshot: over the hill in the middle and out to the arc.
  pads: [{ x: 0, z: 6, hx: 5, hz: 3, a: 0 }],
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
    start(...at(-68, 58), ...at(-30, 58)),
    start(...at(-22, 58), -39, -4),
    start(...at(-80, 44), ...at(-90, 10)),
    start(...at(-150, 19), ...at(-80, 26)),
  ]),
};
