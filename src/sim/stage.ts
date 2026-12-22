/**
 * Shape of a stage: one source of truth for physics, bots, edge guide, graphics, radar and picker.
 * Pure data and maths. No drawing code. Units: metres. The floor plan is x,z. Height is y.
 */
import type { Arena } from "./types.ts";

export type Point = readonly [x: number, z: number];

/** Something a car cannot drive through. It bounces cars off without damage and gives cover. */
export type Solid = {
  shape: "round" | "box";
  x: number;
  z: number;
  /** round: radius in both. box: half width (local x) and half depth (local z). */
  hx: number;
  hz: number;
  /** Heading of a box, same convention as a car. */
  a: number;
  /** Height above the floor under it. */
  h: number;
  /** building, rock, crate, pillar... The graphics choose the look per arena. */
  style: string;
  /** Springy bumper: throws a car back harder, like a pinball bumper. */
  bouncy?: boolean;
};
/** A painted strip that pushes every car along its heading. */
export type Pad = { x: number; z: number; hx: number; hz: number; a: number };

export type Outline = {
  kind: "outer" | "pit";
  /** Closed line, points about 1 m apart, floor on the left-hand side when walked in order. */
  points: Point[];
};
/** Sampled fields for fast lookups and for a GPU texture. Row-major: index = iz * nx + ix. */
export type Grid = {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  /** Distance to the nearest edge of the intact floor. Positive on the floor, negative outside. */
  edge: Float32Array;
  height: Float32Array;
  /** 0 = never falls. n = falls in the n-th collapse. */
  phase: Uint8Array;
};
export type Stage = {
  arena: Arena;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  outlines: Outline[];
  /** Drops between two levels. The upper level is on the left when walked in order. */
  ledges: Point[][];
  solids: Solid[];
  pads: Pad[];
  /** Centre lines of the main routes, closed when first and last point match. For paint and bots. */
  lanes: Point[][];
  collapse?: { start: number; interval: number; count: number; warning: number };
  grid: Grid;
};
