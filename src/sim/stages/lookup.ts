/** Questions about a place on a stage: how high, how steep, how far from the edge. */
import { clamp } from "../maths.ts";
import type { Grid, Outline, Stage } from "../stage.ts";
import type { Game } from "../types.ts";
import { blend, floorAfter } from "./build.ts";
import { builtFrom, builtOf } from "./index.ts";

/** A cell with a bigger height difference than this holds a ledge. */
const BREAK = 0.6;

function cell(g: Grid, x: number, z: number) {
  const ix = clamp(Math.floor((x - g.x0) / g.step), 0, g.nx - 2),
    iz = clamp(Math.floor((z - g.z0) / g.step), 0, g.nz - 2);
  return iz * g.nx + ix;
}
/** Height of the floor. Exact right up to a ledge: a place is either above or below it. */
export function heightAt(stage: Stage, x: number, z: number): number {
  const g = stage.grid,
    h = g.height,
    i = cell(g, x, z);
  const a = h[i],
    b = h[i + 1],
    c = h[i + g.nx],
    d = h[i + g.nx + 1];
  if (Math.max(a, b, c, d) - Math.min(a, b, c, d) > BREAK)
    return builtFrom(stage).height(x, z);
  return blend(g, h, x, z);
}

const slope = { x: 0, z: 0 };
/**
 * How the floor rises, in metres per metre towards +x and +z. Ledges do not count. The
 * result is shared: read it before the next call.
 */
export function slopeAt(stage: Stage, x: number, z: number) {
  const g = stage.grid,
    h = g.height,
    i = cell(g, x, z);
  const a = h[i],
    b = h[i + 1],
    c = h[i + g.nx],
    d = h[i + g.nx + 1];
  if (Math.max(a, b, c, d) - Math.min(a, b, c, d) <= BREAK) {
    const u = (x - g.x0) / g.step - (i % g.nx),
      v = (z - g.z0) / g.step - Math.floor(i / g.nx);
    slope.x = ((b - a) * (1 - v) + (d - c) * v) / g.step;
    slope.z = ((c - a) * (1 - u) + (d - b) * u) / g.step;
    return slope;
  }
  const here = heightAt(stage, x, z);
  const rise = (dx: number, dz: number) => {
    const on = heightAt(stage, x + dx, z + dz) - here,
      back = here - heightAt(stage, x - dx, z - dz);
    // Next to a ledge only the side on the same level tells the slope.
    const most = BREAK * 0.5;
    if (Math.abs(on) > most) return Math.abs(back) > most ? 0 : back * 2;
    return Math.abs(back) > most ? on * 2 : on + back;
  };
  slope.x = rise(0.5, 0);
  slope.z = rise(0, 0.5);
  return slope;
}

const state = { fallen: 0, warning: 0 };
/**
 * How much of the floor is gone: the number of fallen phases, and the phase that is about
 * to fall, or 0. With walls nothing falls. The result is shared: read it before the next call.
 */
export function floorState(game: Game) {
  state.fallen = state.warning = 0;
  const { collapse } = builtOf(game.config.arena).stage;
  if (!collapse || game.config.walls) return state;
  const { start, interval, count, warning } = collapse;
  state.fallen = clamp(
    Math.floor((game.time - start) / interval) + 1,
    0,
    count,
  );
  if (
    state.fallen < count &&
    game.time >= start + state.fallen * interval - warning
  )
    state.warning = state.fallen + 1;
  return state;
}

/** Distance to the edge of the floor after a number of collapses. Negative = no floor. */
export function edgeAfter(stage: Stage, fallen: number, x: number, z: number) {
  const g = stage.grid;
  const field = fallen ? floorAfter(builtFrom(stage), fallen).edge : g.edge;
  return blend(g, field, x, z);
}
/** Distance to the edge of the floor as it is now. Positive on the floor. */
export const edgeAt = (game: Game, x: number, z: number) =>
  edgeAfter(builtOf(game.config.arena).stage, floorState(game).fallen, x, z);

/** The outlines of the floor that is left after a number of collapses. */
export const outlinesAfter = (stage: Stage, fallen: number): Outline[] =>
  floorAfter(builtFrom(stage), fallen).outlines;
