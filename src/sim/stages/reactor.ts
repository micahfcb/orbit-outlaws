/** Reactor Ring: a six-sided yard with three glowing pits round a raised platform. */
import { deck, flat } from "./height.ts";
import {
  block,
  DEG,
  polar,
  round,
  start,
  twice,
  type Layout,
} from "./layout.ts";
import { cut, disc, polygon } from "./shape.ts";
import type { Point } from "../stage.ts";

/** Six corners: a short side at each of three headings. */
function yard(apothem: number, half: number, headings: number[]): Point[] {
  return headings.flatMap((h) => {
    const [x, z] = polar(h, apothem),
      [rx, rz] = polar(h + 90, half);
    return [
      [x - rx, z - rz],
      [x + rx, z + rz],
    ] as Point[];
  });
}
const PITS = [0, 120, 240],
  RAMPS = [60, 180, 300];

export const reactor: Layout = {
  arena: "reactor",
  floor: cut(
    0,
    polygon(yard(49, 14, PITS), 5),
    ...PITS.map((h) => disc(...polar(h, 32), 5.5)),
  ),
  ground: flat,
  regions: deck(
    flat,
    polygon(yard(12, 6.93, PITS)),
    2.6,
    RAMPS.map((h) => ({ foot: polar(h, 27), lip: polar(h, 12), width: 13.8 })),
  ),
  solids: twice("leftRight", [
    round(...polar(-29, 36), 2.6, 5, "tank"),
    round(...polar(-91, 36), 2.6, 5, "tank"),
    block(...polar(-150, 34.5), 4, 1.6, 122 * DEG, 2.4, "pipe"),
  ]),
  lanes: [
    [
      polar(0, 20),
      polar(60, 32),
      polar(120, 20),
      polar(180, 32),
      polar(240, 20),
      polar(300, 32),
      polar(0, 20),
    ],
    [polar(60, 30), [0, 0], polar(300, 30)],
    [polar(180, 30), [0, 0]],
  ],
  starts: twice("leftRight", [
    start(...polar(-106, 44), -22, -2),
    start(...polar(-134, 43), -10, 16),
    start(...polar(-60, 34), ...polar(-20, 22)),
    start(...polar(-14, 44), -14, -18),
  ]),
};
