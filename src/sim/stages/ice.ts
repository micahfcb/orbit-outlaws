/** Ice Rink: a long frozen lake with bays, snowdrifts to swoop over and ice blocks to hide behind. */
import { hill, mount, sum } from "./height.ts";
import { block, start, twice, type Layout } from "./layout.ts";
import { cut, disc, melt, road, shore } from "./shape.ts";

export const ice: Layout = {
  arena: "ice",
  floor: shore(
    cut(
      14,
      melt(
        14,
        disc(-50, 12, 23),
        disc(-22, -10, 30),
        disc(22, 10, 30),
        disc(50, -12, 23),
      ),
      disc(-24, 38, 13),
      disc(24, -38, 13),
    ),
    3,
    7,
  ),
  ground: sum(
    // A frozen wave right across the lake.
    mount(
      road(
        [
          [-8, 40],
          [8, -40],
        ],
        1.5,
      ),
      5,
      21,
    ),
    hill(-56, 14, 1.6, 12),
    hill(56, -14, 1.6, 12),
  ),
  solids: [
    block(0, 0, 5, 3.4, 0.5, 4, "ice"),
    ...twice("turn", [
      block(-39, 3, 3.4, 3.4, 0.2, 3.2, "ice"),
      block(-6, -19, 2.8, 2.8, 0.8, 2.6, "ice"),
    ]),
  ],
  lanes: [
    [
      [-52, 22],
      [-60, 6],
      [-34, -22],
      [-12, -10],
      [14, -9],
      [44, -22],
      [60, -14],
      [52, 0],
      [34, 22],
      [12, 10],
      [-14, 9],
      [-36, 14],
      [-52, 22],
    ],
  ],
  starts: twice("turn", [
    start(-58, 4, -46, -12),
    start(-50, 22, -26, 12),
    start(-21, 6, -20, -18),
    start(-30, -27, -8, -9),
  ]),
};
