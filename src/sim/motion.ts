/** How a car moves. The step, the bots' look-ahead and the edge guide share it. */
import { SHOVE_DECAY } from "./rules.ts";
import { wrap } from "./maths.ts";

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
  const blend = 1 - Math.exp(-grip * dt);
  const fade = Math.exp(-SHOVE_DECAY * dt);
  b.vx +=
    (Math.sin(b.a) * speed - (b.vx - b.kickX)) * blend + b.kickX * (fade - 1);
  b.vz +=
    (-Math.cos(b.a) * speed - (b.vz - b.kickZ)) * blend + b.kickZ * (fade - 1);
  b.kickX *= fade;
  b.kickZ *= fade;
  b.x += b.vx * dt;
  b.z += b.vz * dt;
}
