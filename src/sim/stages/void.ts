/** Void Collapse: five broken slabs whirl round a tower, two high, two low, one level. */
import type { Point } from "../stage.ts";
import { ease, flat, type Region } from "./height.ts";
import {
  block,
  DEG,
  polar,
  round,
  start,
  turned,
  type Layout,
} from "./layout.ts";
import {
  box,
  cut,
  disc,
  join,
  melt,
  road,
  sector,
  type Shape,
} from "./shape.ts";

const HIGH = 2,
  LOW = -1.8;
/** Middle line of each slab: it leaves the plaza beside the tower, like a propeller. */
const p = (slab: number, along: number, side: number): Point => {
  const [x, z] = polar(slab * 72, along),
    [sx, sz] = polar(slab * 72 + 90, side + 5);
  return [x + sx, z + sz];
};
const slab = (i: number, from: number, to: number, half = 14.5, side = 0) =>
  box(...p(i, (from + to) / 2, side), half, (to - from) / 2, i * 72 * DEG, 2);
/** A slanted bridge between the outer parts of two slabs. */
const bridge = (i: number, half = 7.8) =>
  road([p(i, 56, 8), p(i + 1, 54, -8)], half);
const wide = (i: number) => bridge(i, 14);

/** The near end of a slab slopes to the plaza over a width of 2 * `half`. */
const ramp = (y: number, i: number, side: number, half: number): Region => ({
  shape: box(...p(i, 33, side), half, 8, i * 72 * DEG),
  height: (x, z) => {
    const [ux, uz] = polar(i * 72, 1);
    return y * ease((x * ux + z * uz - 25) / 15);
  },
});
/** Slab i and the next one with their bridge, at their own height. */
const pair = (i: number): Shape =>
  join(slab(i, 25, 80, 17), bridge(i), slab(i + 1, 25, 80, 17));
/** Closes the corner between the two high slabs, where cars slid along the step into a hole. */
const corner = disc(...polar(108, 41), 14);
const plaza = disc(0, 0, 30);
const piece = (i: number) =>
  cut(0, sector(0, 0, i * 72 - 29, i * 72 + 43), plaza);

export const voidStage = turned(20, {
  arena: "void",
  floor: melt(
    4,
    plaza,
    slab(0, 0, 64),
    slab(1, 0, 65),
    slab(2, 0, 65),
    slab(3, 0, 65),
    slab(4, 0, 65),
    bridge(1),
    bridge(3),
    corner,
  ),
  ground: flat,
  regions: [
    // The high pair keeps a step to jump off beside each ramp.
    { shape: join(pair(1), corner), height: () => HIGH },
    ramp(HIGH, 1, -9, 9.5),
    ramp(HIGH, 2, 9, 9.5),
    // The low pair is all ramp, so that nobody is trapped below when it falls.
    { shape: pair(3), height: () => LOW },
    ramp(LOW, 3, 0, 19),
    ramp(LOW, 4, 0, 19),
  ],
  solids: [round(0, 0, 5, 14, "tower")],
  lanes: [
    [
      polar(0, 15),
      polar(72, 15),
      polar(144, 15),
      polar(216, 15),
      polar(288, 15),
      polar(0, 15),
    ],
    [
      polar(72, 16),
      p(1, 30, -6),
      p(1, 46, 2),
      p(2, 44, -2),
      p(2, 30, 6),
      polar(144, 16),
    ],
    [
      polar(216, 16),
      p(3, 30, -6),
      p(3, 46, 2),
      p(4, 44, -2),
      p(4, 30, 6),
      polar(288, 16),
    ],
    [polar(0, 16), p(0, 48, 0)],
  ],
  starts: [
    start(...p(0, 50, -6.4), ...p(0, 20, 0)),
    start(...p(1, 44, 4), 44, 20),
    start(...p(3, 50, 4), -15, 23),
    start(...polar(250, 17), ...polar(300, 16)),
    start(...p(0, 50, 6.4), ...p(0, 20, 0)),
    start(...p(2, 50, -4), 7, 29),
    start(...p(4, 44, -4), -47, 10),
    start(...polar(110, 17), ...polar(60, 16)),
  ],
  // Each slab breaks off along the cracks to its neighbours.
  // The first slab of a pair takes the bridge with it.
  falls: [
    join(piece(4), cut(0, wide(3), slab(3, 0, 80, 16))),
    join(piece(1), cut(0, wide(1), slab(2, 0, 80, 16))),
    piece(3),
    piece(2),
  ],
});
