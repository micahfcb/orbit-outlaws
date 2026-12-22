/** What one arena file describes. build.ts turns it into a Stage. */
import type { Arena } from "../types.ts";
import type { Pad, Point, Solid } from "../stage.ts";
import type { Height, Region } from "./height.ts";
import type { Shape } from "./shape.ts";

/** Where a car begins. a: heading. */
export type Start = { x: number; z: number; a: number };
export type Layout = {
  arena: Arena;
  /** The intact floor. */
  floor: Shape;
  /** Hills and dips of the ground. */
  ground: Height;
  /** Decks, ramps and terraces on top of the ground. */
  regions?: Region[];
  solids?: Solid[];
  pads?: Pad[];
  /** A few points per main route. They are rounded off. First = last makes a loop. */
  lanes: Point[][];
  /** Eight places: the first four are one team, the last four the other. */
  starts: Start[];
  /** What falls in the first, second, ... collapse. */
  falls?: Shape[];
};

export const DEG = Math.PI / 180;

export const round = (
  x: number,
  z: number,
  r: number,
  h: number,
  style: string,
): Solid => ({ shape: "round", x, z, hx: r, hz: r, a: 0, h, style });
export const block = (
  x: number,
  z: number,
  hx: number,
  hz: number,
  a: number,
  h: number,
  style: string,
): Solid => ({ shape: "box", x, z, hx, hz, a, h, style });
export const bumper = (x: number, z: number, r = 2): Solid => ({
  ...round(x, z, r, 1.6, "bumper"),
  bouncy: true,
});

type Placed = { x: number; z: number; a: number };
/** The ways in which a layout may repeat itself. This keeps both teams equal. */
const flips = {
  /** Half a turn about the middle. */
  turn: (p: Placed) => ({ x: -p.x, z: -p.z, a: p.a + Math.PI }),
  /** Left and right swapped. */
  leftRight: (p: Placed) => ({ x: -p.x, z: p.z, a: -p.a }),
  /** Top and bottom swapped. */
  topBottom: (p: Placed) => ({ x: p.x, z: -p.z, a: Math.PI - p.a }),
};
/** The things and their twins on the other side. */
export const twice = <T extends Placed>(
  how: keyof typeof flips,
  things: T[],
) => [...things, ...things.map((t): T => ({ ...t, ...flips[how](t) }))];
/** A start that looks towards a point. */
export const start = (
  x: number,
  z: number,
  toX: number,
  toZ: number,
): Start => ({ x, z, a: Math.atan2(toX - x, z - toZ) });
/** The point `r` metres from a middle in a direction, in degrees. */
export const polar = (
  degrees: number,
  r: number,
  x = 0,
  z = 0,
): [number, number] => [
  x + Math.sin(degrees * DEG) * r,
  z - Math.cos(degrees * DEG) * r,
];

/** The whole layout turned clockwise about the middle. */
export function turned(degrees: number, l: Layout): Layout {
  const cos = Math.cos(degrees * DEG),
    sin = Math.sin(degrees * DEG);
  const back =
    (f: Height): Height =>
    (x, z) =>
      f(x * cos + z * sin, z * cos - x * sin);
  const point = ([x, z]: Point): Point => [
    x * cos - z * sin,
    x * sin + z * cos,
  ];
  const place = <T extends Placed>(p: T): T => {
    const [x, z] = point([p.x, p.z]);
    return { ...p, x, z, a: p.a + degrees * DEG };
  };
  return {
    ...l,
    floor: back(l.floor),
    ground: back(l.ground),
    regions: l.regions?.map((r) => ({
      shape: back(r.shape),
      height: back(r.height),
    })),
    solids: l.solids?.map(place),
    pads: l.pads?.map(place),
    lanes: l.lanes.map((lane) => lane.map(point)),
    starts: l.starts.map(place),
    falls: l.falls?.map(back),
  };
}
