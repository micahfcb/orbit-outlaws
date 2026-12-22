/**
 * Glacier Run: an S-shaped valley in three terraces, high at the top and low at the bottom.
 * Each bend has a gentle inside and a jump on the outside. Two ice bridges are short cuts.
 */
import type { Point } from "../stage.ts";
import { slope, type Height } from "./height.ts";
import { round, start, twice, type Layout } from "./layout.ts";
import { box, disc, melt, road } from "./shape.ts";

const TOP = 8,
  MIDDLE = 4;
const upper = slope([0, -37], [0, -6], TOP, MIDDLE),
  lower = slope([0, 6], [0, 37], MIDDLE, 0);
const ground: Height = (x, z) => (z < 0 ? upper(x, z) : lower(x, z));
const S: Point[] = [
  [46, -43],
  [-34, -43],
  [-56, -33],
  [-56, -21.5],
  [-56, -10],
  [-34, 0],
  [34, 0],
  [56, 10],
  [56, 21.5],
  [56, 33],
  [34, 43],
  [-46, 43],
];
export const glacier: Layout = {
  arena: "glacier",
  floor: melt(
    7,
    road(S, [13, 13, 17.5, 18, 17.5, 13, 13, 17.5, 18, 17.5, 13, 13]),
    disc(47, -43, 17),
    disc(-47, 43, 17),
    box(22, -21.5, 8, 14),
    box(-22, 21.5, 8, 14),
  ),
  ground,
  regions: [
    { shape: box(-75, -37, 20, 15), height: () => TOP },
    { shape: box(75, 6, 20, 15), height: () => MIDDLE },
  ],
  solids: [
    round(0, 0, 3, 5, "ice"),
    ...twice("turn", [
      round(-14, -43, 3, 4, "ice"),
      round(48, -44, 3, 6, "ice"),
    ]),
  ],
  // Up to the jump on the outside of each bend.
  pads: twice("turn", [{ x: -64, z: -32, hx: 4.5, hz: 3, a: 2.5 }]),
  lanes: [
    [
      [22, -40],
      [-6, -37],
      [-34, -43],
      [-50, -34],
      [-54, -20],
      [-46, -5],
      [-20, 2],
      [0, 7],
      [18, 2],
      [22, -20],
      [22, -40],
    ],
    [
      [-22, 40],
      [6, 37],
      [34, 43],
      [50, 34],
      [54, 20],
      [46, 5],
      [20, -2],
      [0, -7],
      [-18, -2],
      [-22, 20],
      [-22, 40],
    ],
  ],
  starts: twice("turn", [
    start(22, -47, -10, -46),
    start(-2, -37, -28, -37),
    start(-38, -46, -57, -26),
    start(34, -5, 4, -7),
  ]),
};
