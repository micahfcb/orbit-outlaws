import type { Stage } from "../sim/stage.ts";
import type { Game } from "../sim/types.ts";
import { coverNear, ledgeAhead } from "./terrain.ts";
import { canUsePower } from "./powerReady.ts";

/** Picture hints, taught in this order. Each one is remembered once the child has done it. */
export const LESSONS = [
  "steer",
  "rear",
  "turbo",
  "power",
  "jump",
  "cover",
] as const;
export type Lesson = (typeof LESSONS)[number];
export type Cue = Lesson | null;

const SHOW_REAR = 7,
  REST_REAR = 11;
const IDLE_STEER = 8,
  REST_STEER = 20;
/** The two hints about the stage show once, for this long, and then count as seen. */
const SHOW_STAGE = 3.2,
  LOOK = 0.15,
  /** The first seconds belong to GO! and the first look around. */
  SETTLED = 4;

/**
 * Decides which one hint is on screen. It never pauses the round and never asks anything.
 * `learned` is called once per lesson, at the moment the child does it.
 */
export function createCoach(
  known: readonly Lesson[],
  learned: (lesson: Lesson) => void,
  stage: Stage | null = null,
) {
  const done = new Set<Lesson>(known);
  let turning = 0,
    rearClock = 0,
    settle = 0,
    look = 0,
    showing: "jump" | "cover" | null = null,
    shown = 0;
  let lastTurn = 0,
    remindedAt = -Infinity,
    remind = false;
  const finish = (lesson: Lesson) => {
    if (done.has(lesson)) return;
    done.add(lesson);
    settle = 0.7;
    learned(lesson);
  };
  /** A stage hint that has begun runs to its end, so nothing makes it come back. */
  function running(dt: number): Cue {
    if (!showing) return null;
    shown += dt;
    if (shown < SHOW_STAGE && !done.has(showing)) return showing;
    finish(showing);
    showing = null;
    return null;
  }
  /** What the stage offers right here: a ledge to jump from, or a block to hide behind. */
  function nearby(game: Game, dt: number): Cue {
    look -= dt;
    if (!stage || look > 0 || game.time < SETTLED) return null;
    look = LOOK;
    const me = game.cars[0];
    if (!done.has("jump") && ledgeAhead(stage, me)) showing = "jump";
    else if (!done.has("cover") && coverNear(stage, me)) showing = "cover";
    shown = 0;
    return showing;
  }
  return {
    done: finish,
    /** Call once per frame while the child can see the controls. */
    update(
      game: Game,
      steer: number,
      driving: boolean,
      dt: number,
      powerReady = canUsePower(game),
    ): Cue {
      const me = game.cars[0];
      if (me.fallen || me.hp <= 0) return null;
      const realTurn = me.freeze <= 0 && Math.abs(steer) > 0.35;
      if (realTurn) {
        turning += dt;
        lastTurn = game.time;
        remind = false;
      }
      if (turning > 0.45) finish("steer");
      if (driving && me.boosting) finish("turbo");
      if (driving && me.freeze <= 0 && done.has("steer")) {
        if (
          game.time - lastTurn >= IDLE_STEER &&
          game.time - remindedAt >= REST_STEER
        ) {
          if (!remind) remindedAt = game.time;
          remind = true;
        }
        if (remind) return "steer";
      }
      const stageHint = running(dt);
      if (stageHint) return stageHint;
      settle = Math.max(0, settle - dt);
      if (settle > 0) return null;
      if (!done.has("steer")) return me.freeze > 0 ? null : "steer";
      if (!driving || me.freeze > 0) return null;
      if (!done.has("turbo") && me.fuel > 0) return "turbo";
      if (!done.has("power") && powerReady) return "power";
      const place = nearby(game, dt);
      if (place) return place;
      if (!done.has("rear")) {
        rearClock = (rearClock + dt) % (SHOW_REAR + REST_REAR);
        if (rearClock < SHOW_REAR) return "rear";
      }
      return null;
    },
  };
}
export type Coach = ReturnType<typeof createCoach>;
