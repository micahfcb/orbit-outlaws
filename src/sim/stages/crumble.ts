/** Crumble Zone: a building site in the shape of a fat Z. A high deck divides its middle. */
import { deck, flat } from "./height.ts";
import { block, start, twice, type Layout } from "./layout.ts";
import { box, join, melt } from "./shape.ts";

/** The same box and its twin after half a turn. */
const pair = (x: number, z: number, hx: number, hz: number) =>
  join(box(x, z, hx, hz), box(-x, -z, hx, hz));

export const crumble: Layout = {
  arena: "crumble",
  floor: melt(
    6,
    box(-20, -30, 50, 21, 0, 2),
    box(0, 0, 34, 50, 0, 2),
    box(20, 30, 50, 21, 0, 2),
  ),
  ground: flat,
  regions: deck(flat, box(0, 0, 12, 24), 3, [
    { foot: [-29, -16.5], lip: [-12, -16.5], width: 15 },
    { foot: [29, 16.5], lip: [12, 16.5], width: 15 },
  ]),
  solids: [
    block(0, 0, 2.5, 2.5, 0, 9, "crane"),
    ...twice("turn", [
      block(-52, -30, 2.6, 6, 0, 3, "container"),
      block(33.1, -16.5, 1.5, 4.5, 0, 3, "container"),
      block(33, -7.5, 1.5, 4.5, 0, 3, "container"),
    ]),
  ],
  lanes: [
    [
      [-60, -30],
      [-52, -42],
      [-20, -39],
      [0, -38],
      [20, -29],
      [22, 0],
      [20, 26],
      [52, 18],
      [60, 30],
      [52, 42],
      [20, 39],
      [0, 38],
      [-20, 29],
      [-22, 0],
      [-34, -18],
      [-52, -18],
      [-60, -30],
    ],
    [
      [-40, -16.5],
      [-12, -16.5],
      [6, -9],
      [7, 4],
      [12, 16.5],
      [40, 16.5],
    ],
  ],
  starts: twice("turn", [
    start(-60, -40, -20, -40),
    start(-44, -42, 0, -37),
    start(-44, -17, -12, -17),
    start(-22, 4, -21, 40),
  ]),
  falls: [
    pair(-80, -30, 21, 27),
    pair(-57, -30, 2.01, 27),
    pair(-27.5, -54, 27.51, 10),
    pair(20, -54, 20, 10),
  ],
};
