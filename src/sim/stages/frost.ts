/**
 * Frostbite: a snowy village on a jagged leaf of ice. Five headlands of different width and
 * length reach out between the coves. Four of them lose their tips.
 */
import type { Point } from "../stage.ts";
import { hill, mount, sum } from "./height.ts";
import { block, DEG, polar, round, start, type Layout } from "./layout.ts";
import { box, disc, melt, road, type Shape } from "./shape.ts";

/** Direction, length, and half width at the foot and at the tip. */
const LANDS = [
  { to: 22, long: 50, foot: 17, tip: 12.5 },
  { to: 84, long: 62, foot: 19, tip: 15 },
  { to: 152, long: 46, foot: 16, tip: 12.5 },
  { to: 221, long: 52, foot: 21, tip: 13 },
  { to: 296, long: 60, foot: 16, tip: 14 },
] as const;
const at = (land: number, along: number, side = 0): Point => {
  const [x, z] = polar(LANDS[land].to, along),
    [sx, sz] = polar(LANDS[land].to + 90, side);
  return [x + sx, z + sz];
};
/** Everything on a headland beyond a crack. */
const beyond = (land: number, crack: number): Shape =>
  box(...at(land, crack + 30), 27, 30, LANDS[land].to * DEG);

export const frost: Layout = {
  arena: "frost",
  floor: melt(
    7,
    disc(0, 0, 31),
    ...LANDS.map((l, i) => road([at(i, 16), at(i, l.long)], [l.foot, l.tip])),
  ),
  ground: sum(
    hill(0, 0, 1.6, 18),
    // The sledge run: down from the end of the widest headland to the village.
    mount(box(...at(3, 75), 40, 27, LANDS[3].to * DEG), 5.5, 24),
    // The frozen pond, and snow drifts to hop over.
    hill(...at(1, 50), -1.8, 15),
    hill(...at(4, 48), 1.6, 12),
    hill(...at(0, 42), 1.2, 10),
  ),
  solids: [
    round(0, 0, 2.6, 6, "tree"),
    block(-15, -15, 3.6, 3, 0.5, 4, "cottage"),
    block(17, -12, 3.6, 3, -0.4, 4, "cottage"),
    block(13, 17, 3.6, 3, 0.2, 4, "cottage"),
    block(-18, 11, 3.6, 3, -0.7, 4, "cottage"),
  ],
  lanes: [
    [
      polar(0, 23),
      polar(60, 27),
      polar(100, 25),
      polar(150, 25),
      polar(200, 26),
      polar(260, 24),
      polar(310, 29),
      polar(0, 23),
    ],
    [at(1, 26), at(1, 60)],
    [at(4, 26), at(4, 58)],
    [at(0, 24), at(0, 48)],
    [at(3, 24), at(3, 50)],
    [at(2, 24), at(2, 44)],
  ],
  starts: [
    start(...at(4, 58, -5), ...at(4, 20)),
    start(...at(4, 48, 6), ...at(4, 20, 4)),
    start(...at(3, 50, -4), ...at(3, 16)),
    start(...polar(258, 28), -23, -19),
    start(...at(1, 60, 5), ...at(1, 20)),
    start(...at(1, 50, -6), ...at(1, 20, -4)),
    start(...at(2, 44, 0), ...at(2, 10, 6)),
    start(...polar(118, 28), ...polar(60, 31)),
  ],
  falls: [beyond(0, 36), beyond(4, 42), beyond(2, 34), beyond(1, 46)],
};
