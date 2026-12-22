import { edgeAfter, heightAt } from "../game.ts";
import type { Stage } from "../sim/stage.ts";
import type { Car, Game } from "../sim/types.ts";

/** leap: a car left a ledge. land: it came down. Both come with the height in metres. */
export type TerrainKind = "leap" | "land";
/** Less is a crest in the road. It makes no sound. */
const LEAP = 0.8,
  LAND = 0.35;
/** A drop from here on is a real jump, worth a cheer. */
export const JUMP = 0.8;
/** A step down of this height is a ledge. */
const LEDGE = 1.2;

/** Finds drops by watching how the cars move. No allocation per tick. */
export function createTerrain(count = 8) {
  let stage: Stage | null = null;
  const air = new Uint8Array(count),
    peak = new Float64Array(count);
  const remember = (c: Car) => {
    air[c.id] = c.air ? 1 : 0;
    if (!c.air) peak[c.id] = c.y;
  };
  return {
    reset(next: Stage | null, game: Game) {
      stage = next;
      for (const c of game.cars) remember(c);
    },
    /** Call once after each tick. */
    observe(
      game: Game,
      tell: (kind: TerrainKind, car: Car, size: number) => void,
    ) {
      if (!stage) return;
      for (let i = 0; i < count; i++) {
        const c = game.cars[i];
        if (c.fallen) continue;
        if (c.air) {
          if (!air[i]) {
            const drop = peak[i] - heightAt(stage, c.x, c.z);
            if (drop > LEAP) tell("leap", c, drop);
          }
          peak[i] = Math.max(peak[i], c.y);
        } else if (air[i]) {
          const drop = peak[i] - c.y;
          if (drop > LAND) tell("land", c, drop);
        }
        remember(c);
      }
    },
  };
}

/** True when the car is about to drive over a ledge, down to a lower floor. */
export function ledgeAhead(stage: Stage, c: Car) {
  if (c.air) return false;
  const sin = Math.sin(c.a),
    cos = Math.cos(c.a);
  let before = heightAt(stage, c.x, c.z);
  for (let d = 1; d <= 16; d++) {
    const x = c.x + sin * d,
      z = c.z - cos * d;
    if (!hasFloor(stage, x, z)) return false;
    const now = heightAt(stage, x, z);
    if (before - now > LEDGE) return d > 4;
    if (now - before > 0.6) return false;
    before = now;
  }
  return false;
}
/** True when something to hide behind stands close by. */
export function coverNear(stage: Stage, c: Car) {
  for (const s of stage.solids)
    if (
      !s.bouncy &&
      s.h > 1.5 &&
      Math.hypot(c.x - s.x, c.z - s.z) < Math.max(s.hx, s.hz) + 11
    )
      return true;
  return false;
}
/** True when the floor under a car is gone after collapse `next`. */
export const onFallingPart = (stage: Stage, c: Car, next: number) =>
  !c.fallen && edgeAfter(stage, next, c.x, c.z) < 1;
function hasFloor({ grid: g }: Stage, x: number, z: number) {
  const ix = Math.round((x - g.x0) / g.step),
    iz = Math.round((z - g.z0) / g.step);
  return (
    ix >= 0 && iz >= 0 && ix < g.nx && iz < g.nz && g.edge[iz * g.nx + ix] > 0.5
  );
}
