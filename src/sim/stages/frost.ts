/** Frostbite: a village on a giant snowman. His arms, his head and his back break off. */
import { hill, sum } from "./height.ts";
import { block, round, start, twice, type Layout } from "./layout.ts";
import { box, cut, disc, join, melt, road } from "./shape.ts";

const arm = (side: number) =>
  road(
    [
      [10, 16 * side],
      [27, 37 * side],
      [32, 43 * side],
    ],
    [7.5, 8.5, 13.5],
  );
export const frost: Layout = {
  arena: "frost",
  floor: melt(
    5,
    disc(-39, 0, 35),
    disc(10, 0, 27),
    disc(44, 0, 20.5),
    // His hat, and two arms with mittens.
    box(67, 0, 7, 12.5, 0, 3),
    arm(-1),
    arm(1),
  ),
  ground: sum(
    hill(10, 0, -1.8, 15),
    hill(-39, 0, 2.6, 18),
    hill(-63, 0, 1.4, 11),
    hill(-36, -27, 1.2, 10),
    hill(-36, 27, 1.2, 10),
  ),
  solids: [
    round(-39, 0, 2.6, 6, "tree"),
    round(46, 0, 2.2, 5, "tree"),
    ...twice("topBottom", [
      block(-51, -16, 3.6, 3, 0.4, 4, "cottage"),
      block(-26, -16, 3.6, 3, -0.3, 4, "cottage"),
    ]),
  ],
  lanes: [
    [
      [-14, 0],
      [-18, -22],
      [-38, -27],
      [-60, -17],
      [-66, 0],
      [-60, 17],
      [-38, 27],
      [-18, 22],
      [-14, 0],
    ],
    [
      [-14, 0],
      [10, -16],
      [30, -9],
      [46, -11],
      [58, 0],
      [46, 11],
      [30, 9],
      [10, 16],
      [-14, 0],
    ],
    [
      [31, -42],
      [14, -18],
      [8, 0],
      [14, 18],
      [31, 42],
    ],
  ],
  starts: twice("topBottom", [
    start(-38, -27, -14, -20),
    start(-63, -9, -62, 20),
    start(30, -41, 14, -14),
    start(48, -11, 20, -10),
  ]),
  falls: [
    cut(
      0,
      join(box(37, -40, 24, 22, 0.59), box(37, 40, 24, 22, Math.PI - 0.59)),
      disc(44, 0, 21),
    ),
    box(83.5, 0, 21, 30),
    box(48, 0, 15, 26),
    box(-80, 0, 20, 45),
  ],
};
