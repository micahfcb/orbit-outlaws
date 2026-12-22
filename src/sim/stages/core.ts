/** Star Core: a clover of three islands and three bridges round the burning core. */
import type { Point } from "../stage.ts";
import { deck, hill, sum, type Region } from "./height.ts";
import {
  bumper,
  polar,
  round,
  start,
  turned,
  twice,
  type Layout,
} from "./layout.ts";
import { both, box, disc, melt, road } from "./shape.ts";

const ISLANDS = [0, 120, 240];
const OUT = 46.5,
  R = 30;
const home = ISLANDS.map((h) => polar(h, OUT));
const ground = sum(hill(...home[0], 2.6, 24));

/** The outer half of an island is a high terrace with a ramp at each end. */
function terrace(h: number): Region[] {
  const a = (h * Math.PI) / 180;
  const p = (along: number, side: number): Point => {
    const [x, z] = polar(h, OUT + along),
      [sx, sz] = polar(h + 90, side);
    return [x + sx, z + sz];
  };
  return deck(
    ground,
    both(disc(...polar(h, OUT), R + 4), box(...p(26, 0), 40, 20, a)),
    2.8,
    [-22, 22].map((side) => ({
      foot: p(-9, side),
      lip: p(6, side),
      // Reaches past the edge: a strip beside the ramp would catch cars that slide off it.
      width: 17,
    })),
  );
}
export const core = turned(26, {
  arena: "core",
  floor: melt(
    6,
    ...home.map((p) => disc(...p, R)),
    ...home.map((p, i) => road([p, home[(i + 1) % 3]], 9)),
  ),
  ground,
  regions: [...terrace(120), ...terrace(240)],
  solids: [
    ...[0, 120, 240].map((h) => bumper(...polar(h, 11.5, ...home[0]), 2.4)),
    ...twice("leftRight", [round(...polar(240, OUT + 17), 2.6, 5, "crystal")]),
  ],
  lanes: [
    [
      polar(0, 34),
      polar(30, 30),
      polar(60, 23),
      polar(90, 30),
      polar(120, 33),
      polar(150, 30),
      polar(180, 23),
      polar(210, 30),
      polar(240, 33),
      polar(270, 30),
      polar(300, 23),
      polar(330, 30),
      polar(0, 34),
    ],
    [
      polar(-24, 48),
      polar(-14, 64),
      polar(14, 64),
      polar(24, 48),
      polar(0, 36),
      polar(-24, 48),
    ],
  ],
  starts: twice("leftRight", [
    start(...polar(-18, 58), ...polar(-28, 34)),
    start(...polar(-26, 32), ...polar(-64, 24)),
    start(...polar(-110, 32), ...polar(-60, 24)),
    start(...polar(-140, 34), ...polar(180, 23)),
  ]),
});
