/** Comet Trail: a banked speedway bent like a boomerang, with two short cuts over humps. */
import type { Point } from "../stage.ts";
import { bank, hill, sum } from "./height.ts";
import { bumper, start, turned, twice, type Layout } from "./layout.ts";
import { join, melt, polygon, road } from "./shape.ts";
import { curve } from "./trace.ts";

const TRACK: Point[] = [
  [0, -38],
  [34, -37],
  [55, -22],
  [60, 6],
  [48, 30],
  [26, 33],
  [11, 20],
  [0, 17],
  [-11, 20],
  [-26, 33],
  [-48, 30],
  [-60, 6],
  [-55, -22],
  [-34, -37],
  [0, -38],
];
const WIDE = 14;
const line = curve(TRACK);
const hull = polygon(
  line.filter((_, i) => i % 3 === 1),
  WIDE,
);
export const comet = turned(-16, {
  arena: "comet",
  floor: melt(
    10,
    road(
      line.filter((_, i) => i % 3 === 0),
      WIDE,
    ),
    join(
      road(
        [
          [-30, -36],
          [-14, 20],
        ],
        9.5,
      ),
      road(
        [
          [30, -36],
          [14, 20],
        ],
        9.5,
      ),
    ),
  ),
  ground: sum(bank(hull, 1.2, 11), hill(-22, -9, 2, 14), hill(22, -9, 2, 14)),
  solids: [bumper(0, -38, 2.4), bumper(0, 17, 2.4)],
  pads: twice("leftRight", [
    { x: 16, z: -37, hx: 4, hz: 3, a: Math.PI / 2 },
    { x: 60, z: 6, hx: 4, hz: 3, a: 0 },
    { x: 37, z: 34, hx: 4, hz: 3, a: -Math.PI / 2 },
  ]),
  lanes: [
    TRACK,
    [
      [-32, -37],
      [-22, -8],
      [-12, 20],
    ],
    [
      [32, -37],
      [22, -8],
      [12, 20],
    ],
  ],
  starts: twice("leftRight", [
    start(-60, -8, -50, -28),
    start(-40, -33, -10, -40),
    start(-54, 20, -34, 36),
    start(-14, 24, -30, 34),
  ]),
});
