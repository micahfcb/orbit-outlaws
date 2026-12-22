/** Comet Trail: a banked speedway bent like a boomerang, with two short cuts over humps. */
import type { Point } from "../stage.ts";
import { highest, mount } from "./height.ts";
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
/** Crest across a short cut. */
const hump = (side: number): Point[] => [
  [side * 14, -6],
  [side * 30, -10],
];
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
  ground: highest(
    // Steep curves like in a bob run, and two humps to fly over.
    mount((x, z) => -hull(x, z), 3, 14),
    mount(road(hump(-1), 1), 4.5, 20),
    mount(road(hump(1), 1), 4.5, 20),
  ),
  solids: [bumper(0, -38, 2.4), bumper(0, 17, 2.4)],
  pads: twice("leftRight", [
    { x: 16, z: -37, hx: 4, hz: 3, a: Math.PI / 2 },
    { x: 60, z: 6, hx: 4, hz: 3, a: 0 },
    { x: 37, z: 34, hx: 4, hz: 3, a: -Math.PI / 2 },
    // Over a hump and through the air.
    { x: 26, z: -24, hx: 3, hz: 3, a: -2.86 },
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
    start(-56, -16, -32, -25),
    start(-31, -36, -6, -33),
    start(-56, 27, -38, 45),
    start(-22, 10, -30, 33),
  ]),
});
