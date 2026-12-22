/** Lava Loop: a big, leaning figure eight round two craters, with a volcano at the crossing. */
import { bank, highest, mount } from "./height.ts";
import { round, start, twice, type Layout } from "./layout.ts";
import { box, cut, disc, melt } from "./shape.ts";

const land = melt(
  12,
  box(-35, 8, 35, 34, -0.35, 27),
  box(35, -8, 35, 34, -0.35, 27),
);
export const lava: Layout = {
  arena: "lava",
  floor: cut(
    4,
    land,
    melt(9, disc(-39, 6, 10.5), disc(-31, 11, 9.5)),
    melt(9, disc(39, -6, 10.5), disc(31, -11, 9.5)),
  ),
  ground: highest(mount(disc(0, 0, 2), 5, 21), bank(land, 0.8, 8)),
  solids: twice("turn", [
    round(-60, 0, 2.2, 4, "rock"),
    round(-49, 30, 2.4, 5, "rock"),
  ]),
  // Down the volcano, into the open road.
  pads: twice("turn", [{ x: 18, z: -23, hx: 3.5, hz: 3, a: 1.2 }]),
  lanes: [
    [
      [0, 0],
      [-16, -14],
      [-37, -15],
      [-54, 2],
      [-51, 21],
      [-32, 28],
      [-13, 17],
      [0, 0],
      [13, -17],
      [32, -28],
      [51, -21],
      [54, -2],
      [37, 15],
      [16, 14],
      [0, 0],
    ],
  ],
  starts: twice("turn", [
    start(-28, -14, 0, -2),
    start(-42, -14, -10, -10),
    start(-26, 28, 0, 8),
    start(-40, 27, -10, 22),
  ]),
};
