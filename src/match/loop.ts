import type { Game } from "../sim/types.ts";

/** One simulation step in seconds. */
export const TICK = 1 / 60;
const STRIDE = 3;
/** Where in a tick a fresh loop starts. On a steady 60 Hz screen the display lag stays at 1 - PHASE ticks. */
const PHASE = 0.75;
/** Enough for a 0.1 s frame at double speed. */
const MAX_TICKS = 12;
const EPSILON = 1e-7;

/** Shortest signed turn from one heading to another. */
export function turnBetween(from: number, to: number) {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}

/** Browsers round frame timestamps. Snap to the screen's real 60 or 120 Hz beat so cars never judder. */
export function steadyDt(seconds: number) {
  const beat = Math.round(seconds * 120) / 120;
  return beat > 0 && Math.abs(seconds - beat) < 0.0011 ? beat : seconds;
}

/**
 * Fixed 60 Hz steps with interpolated poses.
 * `poses` holds [x, z, heading] per car and `heights` its height, blended between the last two steps.
 */
export function createLoop(count = 8) {
  const poses = new Float32Array(count * STRIDE);
  const heights = new Float32Array(count);
  const before = new Float64Array(count * STRIDE);
  const heightBefore = new Float64Array(count);
  let debt = TICK * PHASE;

  const remember = (game: Game) => {
    for (let i = 0; i < count; i++) {
      const c = game.cars[i];
      if (!c) continue;
      before[i * STRIDE] = c.x;
      before[i * STRIDE + 1] = c.z;
      before[i * STRIDE + 2] = c.a;
      heightBefore[i] = c.y;
    }
  };
  const blend = (game: Game, alpha: number) => {
    for (let i = 0; i < count; i++) {
      const c = game.cars[i];
      if (!c) continue;
      const o = i * STRIDE;
      poses[o] = before[o] + (c.x - before[o]) * alpha;
      poses[o + 1] = before[o + 1] + (c.z - before[o + 1]) * alpha;
      poses[o + 2] = before[o + 2] + turnBetween(before[o + 2], c.a) * alpha;
      heights[i] = heightBefore[i] + (c.y - heightBefore[i]) * alpha;
    }
  };

  return {
    poses,
    heights,
    /** Start a new round, or show a parked one. */
    reset(game: Game) {
      debt = TICK * PHASE;
      remember(game);
      blend(game, 1);
    },
    /**
     * Run the steps that fit in `dt` seconds, then blend. `tick` returns false to stop early.
     * If `tick` throws, that step counts as spent, so the next frame carries on.
     */
    advance(game: Game, dt: number, tick: () => boolean | void) {
      debt += Math.max(0, dt);
      let ran = 0,
        going = true;
      while (going && ran < MAX_TICKS && debt >= TICK - EPSILON) {
        debt -= TICK;
        ran++;
        remember(game);
        going = tick() !== false;
      }
      // Too slow a device drops time instead of spiralling.
      if (debt >= TICK) debt = TICK * PHASE;
      blend(game, Math.min(1, Math.max(0, debt / TICK)));
      return ran;
    },
  };
}
export type Loop = ReturnType<typeof createLoop>;
