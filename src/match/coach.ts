import type { Game } from "../sim/types.ts";

/** Picture hints, taught in this order. Each one is remembered once the child has done it. */
export const LESSONS = ["steer", "rear", "turbo", "power"] as const;
export type Lesson = (typeof LESSONS)[number];
export type Cue = Lesson | null;

const SHOW_REAR = 7,
  REST_REAR = 11;

/**
 * Decides which one hint is on screen. It never pauses the round and never asks anything.
 * `learned` is called once per lesson, at the moment the child does it.
 */
export function createCoach(
  known: readonly Lesson[],
  learned: (lesson: Lesson) => void,
) {
  const done = new Set<Lesson>(known);
  let turning = 0,
    rearClock = 0,
    settle = 0;
  const finish = (lesson: Lesson) => {
    if (done.has(lesson)) return;
    done.add(lesson);
    settle = 0.7;
    learned(lesson);
  };
  return {
    done: finish,
    /** Call once per frame while the child can see the controls. */
    update(game: Game, steer: number, driving: boolean, dt: number): Cue {
      const me = game.cars[0];
      if (me.fallen || me.hp <= 0) return null;
      if (Math.abs(steer) > 0.35) turning += dt;
      if (turning > 0.45) finish("steer");
      if (driving && me.boosting) finish("turbo");
      settle = Math.max(0, settle - dt);
      if (settle > 0) return null;
      if (!done.has("steer")) return "steer";
      if (!driving || me.freeze > 0) return null;
      if (!done.has("turbo") && me.fuel > 0) return "turbo";
      if (!done.has("power") && me.power) return "power";
      if (!done.has("rear")) {
        rearClock = (rearClock + dt) % (SHOW_REAR + REST_REAR);
        if (rearClock < SHOW_REAR) return "rear";
      }
      return null;
    },
  };
}
export type Coach = ReturnType<typeof createCoach>;
