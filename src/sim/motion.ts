/** How a car moves: along the floor, over hills and through the air. */
import {
  AIR_GRIP,
  DT,
  FROZEN_SLIDE,
  GRAVITY,
  LEVELS,
  roughness,
  SHOVE_DECAY,
  SLOPE,
  SPEED,
  TURN,
} from "./rules.ts";
import { clamp, lerp, wrap } from "./maths.ts";
import type { Stage } from "./stage.ts";
import { heightAt, slopeAt } from "./stages/lookup.ts";
import { emit, stateOf, type Hidden } from "./state.ts";
import type { Car, Game } from "./types.ts";

export type Body = {
  x: number;
  z: number;
  a: number;
  vx: number;
  vz: number;
  /** Fading shove velocity, part of vx and vz. */
  kickX: number;
  kickZ: number;
};

/** Shares that grip and fading shoves take per time step. Few values, asked very often. */
const shares = { grip: 0, dt: 0, blend: 0, fade: 0 };
/** The step, the bots' look-ahead and the edge guide share this. */
export function glide(
  b: Body,
  steer: number,
  /** Steering at full lock, in radians per second. */
  turn: number,
  speed: number,
  grip: number,
  dt: number,
) {
  b.a = wrap(b.a + steer * turn * dt);
  if (shares.grip !== grip || shares.dt !== dt) {
    shares.grip = grip;
    shares.dt = dt;
    shares.blend = 1 - Math.exp(-grip * dt);
    shares.fade = Math.exp(-SHOVE_DECAY * dt);
  }
  const { blend, fade } = shares;
  b.vx +=
    (Math.sin(b.a) * speed - (b.vx - b.kickX)) * blend + b.kickX * (fade - 1);
  b.vz +=
    (-Math.cos(b.a) * speed - (b.vz - b.kickZ)) * blend + b.kickZ * (fade - 1);
  b.kickX *= fade;
  b.kickZ *= fade;
  b.x += b.vx * dt;
  b.z += b.vz * dt;
}

const body: Body = { x: 0, z: 0, a: 0, vx: 0, vz: 0, kickX: 0, kickZ: 0 };
export function drive(
  game: Game,
  stage: Stage,
  c: Car,
  h: Hidden,
  steer: number,
  /** Share of the extra turbo speed. */
  thrust = 1,
  topSpeed = Infinity,
) {
  const level = LEVELS[game.config.arena];
  const stopped = c.freeze > 0;
  const turbo = lerp(SPEED.normal, SPEED.turbo, thrust);
  let speed =
    c.hp <= 0 ? SPEED.wreck : (c.boosting ? turbo : SPEED.normal) * level.speed;
  if (!c.air && !stopped) {
    // Slower uphill, faster downhill, and a slope pulls sideways as well.
    const s = slopeAt(stage, c.x, c.z);
    if (s.x || s.z) {
      const climb = s.x * Math.sin(c.a) - s.z * Math.cos(c.a);
      speed *= 1 - climb * (climb > 0 ? SLOPE.up : SLOPE.down);
      c.vx -= s.x * SLOPE.pull * DT;
      c.vz -= s.z * SLOPE.pull * DT;
    }
  }
  body.x = c.x;
  body.z = c.z;
  body.a = c.a;
  body.vx = c.vx;
  body.vz = c.vz;
  body.kickX = h.kickX;
  body.kickZ = h.kickZ;
  glide(
    body,
    stopped ? 0 : steer,
    c.boosting ? lerp(TURN.normal, TURN.turbo, thrust) : TURN.normal,
    stopped ? 0 : Math.min(speed, topSpeed),
    level.grip * (c.air ? AIR_GRIP : 1),
    DT,
  );
  c.a = body.a;
  c.vx = body.vx;
  c.vz = body.vz;
  h.kickX = body.kickX;
  h.kickZ = body.kickZ;
  c.x = body.x;
  c.z = body.z;
  if (stopped) {
    // A frozen car stands, but a shove still sends it sliding. Not so for a new driver.
    const slide = FROZEN_SLIDE * (c.id === 0 ? roughness(game.config) : 1);
    c.vx = lerp(c.vx, h.kickX, 0.14) - h.kickX * 0.14 * (1 - slide);
    c.vz = lerp(c.vz, h.kickZ, 0.14) - h.kickZ * 0.14 * (1 - slide);
  }
}

/** Sets every car on the floor, or lets it fly on until it comes down. */
export function settleHeights(game: Game, stage: Stage) {
  const { cars } = stateOf(game);
  for (const c of game.cars) {
    if (c.fallen) continue;
    const h = cars[c.id],
      floor = heightAt(stage, c.x, c.z),
      before = c.y;
    h.vy -= GRAVITY * DT;
    const flight = c.y + h.vy * DT;
    if (flight > floor) {
      c.y = flight;
      // A tiny hop is no jump.
      if (flight - floor > 0.15) c.air = true;
    } else {
      if (c.air && h.vy < -2.5 && game.winner === null)
        emit(game, c, "land", { speed: -h.vy });
      c.air = false;
      c.y = Math.min(floor, before + 0.15);
      h.vy = clamp((c.y - before) / DT, -9, 9);
    }
    h.high = Math.max(c.y, h.high - DT);
  }
}

/** How much force a car brings from a hill or a drop, 0 to 1. */
export const diveOf = (c: Car, h: Hidden) =>
  clamp((h.high - c.y - 0.4) / 1.6, 0, 1);
/** Higher or lower than this, two cars do not touch. */
export const apart = (a: Car, b: Car) => Math.abs(a.y - b.y) > 1.4;
