/** Ice Rink: a long frozen lake with bays, snowdrifts to swoop over and ice blocks to hide behind. */
import { hill, sum } from "./height.ts";
import { block, start, twice, type Layout } from "./layout.ts";
import { cut, disc, melt, shore } from "./shape.ts";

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
    hill(-24, -16, 2, 14),
    hill(24, 16, 2, 14),
    hill(0, 0, 1.4, 15, 9, 0.6),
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
