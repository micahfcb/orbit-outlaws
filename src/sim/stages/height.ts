/** Heights: smooth hills and dips, banked edges, and raised decks with ramps. */
import type { Point } from "../stage.ts";
import { box, length, type Shape } from "./shape.ts";

export type Height = (x: number, z: number) => number;
/** A part of the floor with its own height. Later regions lie on top of earlier ones. */
export type Region = { shape: Shape; height: Height };

export const flat: Height = () => 0;

/** A round-topped hill, or a bowl when `top` is negative. Steepest slope: 1.57 * top / r. */
export function hill(
  cx: number,
  cz: number,
  top: number,
  rx: number,
  rz = rx,
  a = 0,
): Height {
  const cos = Math.cos(a),
    sin = Math.sin(a);
  return (x, z) => {
    const dx = x - cx,
      dz = z - cz;
    const d = length((dx * cos + dz * sin) / rx, (dz * cos - dx * sin) / rz);
    return d >= 1 ? 0 : top * 0.5 * (1 + Math.cos(Math.PI * d));
  };
}

/** 0 to 1 at an even slope with short soft ends. The middle is 1.18 times as steep as a line. */
function flank(t: number, soft = 0.15) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const end = 2 * soft * (1 - soft);
  if (t < soft) return (t * t) / end;
  if (t > 1 - soft) return 1 - (1 - t) ** 2 / end;
  return (t - soft / 2) / (1 - soft);
}

/**
 * A landmark hill: level on its `crest`, which can have any shape, with even flanks that
 * reach `width` metres out. A disc gives a volcano, a line a ridge, a ring a crater wall.
 */
export const mount =
  (crest: Shape, top: number, width: number): Height =>
  (x, z) =>
    top * flank(1 + crest(x, z) / width);

/** Rises by `top` metres over the last `width` metres before the edge of a shape. */
export function bank(shape: Shape, top: number, width: number): Height {
  // Most of a floor is level. Whole blocks of 8 m are measured once, by their middle.
  const level = new Map<number, boolean>();
  return (x, z) => {
    const bx = Math.floor(x / 8),
      bz = Math.floor(z / 8),
      key = bx * 1000 + bz;
    let far = level.get(key);
    if (far === undefined) {
      far = shape(bx * 8 + 4, bz * 8 + 4) > width + 7;
      level.set(key, far);
    }
    if (far) return 0;
    const t = 1 - shape(x, z) / width;
    return t <= 0 ? 0 : top * Math.min(1.2, t * t);
  };
}

/** Even slope from one height to another between two points, level beyond them. */
export function slope(
  from: Point,
  to: Point,
  low: number,
  high: number,
): Height {
  const ex = to[0] - from[0],
    ez = to[1] - from[1],
    e2 = ex * ex + ez * ez;
  return (x, z) =>
    low + (high - low) * ease(((x - from[0]) * ex + (z - from[1]) * ez) / e2);
}

export const sum =
  (...parts: Height[]): Height =>
  (x, z) => {
    let y = 0;
    for (const p of parts) y += p(x, z);
    return y;
  };

/** The highest of several hills, where their flanks meet in a valley instead of adding up. */
export const highest =
  (...parts: Height[]): Height =>
  (x, z) => {
    let y = -Infinity;
    for (const p of parts) y = Math.max(y, p(x, z));
    return y;
  };

/** 0 to 1 with softened ends. The middle is 1.25 times as steep as a straight line. */
export function ease(t: number) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 0.5 * t + 0.5 * t * t * (3 - 2 * t);
}

/** A ramp from its foot up to the lip of a deck. */
export type Ramp = { foot: Point; lip: Point; width: number };

/** A raised, level deck and its ramps. All other sides are ledges. */
export function deck(
  ground: Height,
  shape: Shape,
  top: number,
  ramps: Ramp[],
): Region[] {
  return [
    ...ramps.map(({ foot, lip, width }) => {
      const ex = lip[0] - foot[0],
        ez = lip[1] - foot[1],
        long = Math.hypot(ex, ez);
      // The box reaches a little under the deck, so no gap shows between them.
      const over = 1;
      return {
        shape: box(
          (foot[0] + lip[0]) / 2 + (ex / long) * (over / 2),
          (foot[1] + lip[1]) / 2 + (ez / long) * (over / 2),
          width / 2,
          (long + over) / 2,
          Math.atan2(ex, -ez),
        ),
        height: (x: number, z: number) => {
          const t = ((x - foot[0]) * ex + (z - foot[1]) * ez) / long ** 2;
          const y = ground(x, z);
          return y + (top - y) * ease(t);
        },
      };
    }),
    { shape, height: () => top },
  ];
}
