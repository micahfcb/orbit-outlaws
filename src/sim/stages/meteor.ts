/** Meteor Belt: a bean-shaped rock with one great crater, two bowls to swoop through and boulders. */
import { hill, mount, sum } from "./height.ts";
import { round, start, twice, type Layout } from "./layout.ts";
import { cut, disc, road, shore } from "./shape.ts";

const CRATER = [0, -11] as const;
export const meteor: Layout = {
  arena: "meteor",
  floor: shore(
    cut(
      12,
      road(
        [
          [-28, 9],
          [-13, -6],
          [13, -6],
          [28, 9],
        ],
        [27, 29, 29, 27],
      ),
      disc(0, 43, 21),
    ),
    1.6,
    7,
  ),
  ground: sum(
    hill(-34, 11, -2.4, 15),
    hill(34, 11, -2.4, 15),
    // The great crater: over its wall and through the bowl inside.
    mount(disc(...CRATER, 11), 4.2, 17.5),
    hill(...CRATER, -2.2, 12),
  ),
  solids: [
    round(0, 6, 3, 3.6, "rock"),
    ...twice("leftRight", [
      round(-15, -17, 2.8, 3, "rock"),
      round(-37, -3, 2.6, 3, "rock"),
    ]),
  ],
  // Down into a bowl, over the dune behind it.
  pads: twice("leftRight", [{ x: -33, z: 8, hx: 4.5, hz: 3, a: 0.05 }]),
  lanes: [
    [
      [0, -22],
      [-28, -20],
      [-44, 10],
      [-28, 24],
      [-12, 4],
      [0, -7],
      [12, 4],
      [28, 24],
      [44, 10],
      [28, -20],
      [0, -22],
    ],
  ],
  starts: twice("leftRight", [
    start(-40, 14, -28, -8),
    start(-29, 24, -14, 4),
    start(-27, -14, -8, -6),
    start(-20, 4, -4, -10),
  ]),
};
