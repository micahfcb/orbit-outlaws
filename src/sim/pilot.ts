/** Looking ahead: where a car will go, how close that is to an edge, and which way is free. */
import { towardRoom, type Ground } from "./ground.ts";
import { follow, knotAt } from "./nav.ts";
import { clamp, facing, headingTo, wrap } from "./maths.ts";
import { glide, type Body } from "./motion.ts";
import { LEVELS, SPEED, TURN } from "./rules.ts";
import { blend } from "./stages/build.ts";
import type { Grid } from "./stage.ts";
import { stateOf } from "./state.ts";
import type { Car, Game } from "./types.ts";

const LOOK = 0.1;
const b: Body = { x: 0, z: 0, a: 0, vx: 0, vz: 0, kickX: 0, kickZ: 0 };
function copy(game: Game, car: Car) {
  const { kickX, kickZ } = stateOf(game).cars[car.id];
  b.x = car.x;
  b.z = car.z;
  b.a = car.a;
  b.vx = car.vx;
  b.vz = car.vz;
  b.kickX = kickX;
  b.kickZ = kickZ;
}

/** Steering toward a point, used by bots and by their look-ahead. */
export const steerTo = (b: Pick<Body, "x" | "z" | "a">, x: number, z: number) =>
  clamp(wrap(headingTo(x - b.x, z - b.z) - b.a) * 2.2, -1, 1);

const FAN = [0, 0.45, -0.45, 1, -1, 1.7, -1.7, 2.6, -2.6].map((turn) => ({
  turn,
  cos: Math.cos(turn),
  sin: Math.sin(turn),
}));
/** The turn, in radians, to the most open way ahead. `bias` prefers one side a little. */
export function openWay(
  grid: Grid,
  free: Float32Array,
  x: number,
  z: number,
  a: number,
  bias = 0,
): number {
  const fx = Math.sin(a),
    fz = -Math.cos(a);
  let best = 0,
    most = -Infinity;
  for (const f of FAN) {
    const dx = fx * f.cos - fz * f.sin,
      dz = fz * f.cos + fx * f.sin;
    const near = Math.min(6, blend(grid, free, x + dx * 4, z + dz * 4)),
      far = Math.min(9, blend(grid, free, x + dx * 10, z + dz * 10));
    const score = near + far - Math.abs(f.turn) * 1.6 + bias * f.turn;
    if (score > most) {
      most = score;
      best = f.turn;
    }
    // Wide open ahead: no need to look further.
    if (f.turn === 0 && near + far >= 15) break;
  }
  return best;
}

/**
 * Drives a copy of the car ahead for `horizon` seconds and returns how badly it leaves the
 * room: 0 = stays inside, more = sooner and further off. Steers to `goal` if given.
 */
export function edgeRisk(
  game: Game,
  car: Car,
  grid: Grid,
  room: Float32Array,
  margin: number,
  steer: number,
  boosting: boolean,
  horizon: number,
  goal?: { x: number; z: number },
): number {
  copy(game, car);
  const level = LEVELS[game.config.arena];
  const speed =
    (car.hp <= 0 ? SPEED.wreck : boosting ? SPEED.turbo : SPEED.normal) *
    level.speed;
  const turn = boosting ? TURN.turbo : TURN.normal;
  let risk = 0;
  for (let t = LOOK; t <= horizon; t += LOOK) {
    const wheel = goal ? steerTo(b, goal.x, goal.z) : steer;
    glide(b, wheel, turn, speed, level.grip, LOOK);
    const over = margin - blend(grid, room, b.x, b.z);
    if (over > 0) risk += 0.3 + over;
  }
  return risk;
}

/**
 * Where to steer to get off a part that is about to fall, or null on safe ground. Leads
 * round pits to the nearest place that stays.
 */
export function wayOff(car: Car, { grid, now, next, warning }: Ground) {
  if (!warning || !now.exit) return null;
  if (blend(grid, next.edge, car.x, car.z) > 2.5) return null;
  if (knotAt(now.nav, car.x, car.z) < 0) return null;
  return follow(now.nav, now.exit, car.x, car.z);
}

/** Shared result of `rescue`. */
const last = { room: 0, side: 0 };
/**
 * If the driver holds the wheel for a moment more and then a good driver takes over, who
 * likes to turn to one side (`bias`): how close does the car come to an edge (`room`), and
 * to which side is the free floor at that place (`side`)?
 */
export function rescue(
  game: Game,
  car: Car,
  grid: Grid,
  edge: Float32Array,
  steer: number,
  thrust: number,
  bias: number,
) {
  copy(game, car);
  const level = LEVELS[game.config.arena];
  const share = car.boosting ? thrust : 0;
  const speed =
    car.hp <= 0
      ? SPEED.wreck
      : (SPEED.normal + (SPEED.turbo - SPEED.normal) * share) * level.speed;
  const turn = TURN.normal + (TURN.turbo - TURN.normal) * share;
  last.room = blend(grid, edge, b.x, b.z);
  let nx = b.x,
    nz = b.z;
  for (let t = LOOK; t <= 1.7; t += LOOK) {
    const wheel =
      t < 0.15 ? steer : openWay(grid, edge, b.x, b.z, b.a, bias) * 2;
    glide(b, clamp(wheel, -1, 1), turn, speed, level.grip, LOOK);
    const room = blend(grid, edge, b.x, b.z);
    if (room < last.room) {
      last.room = room;
      nx = b.x;
      nz = b.z;
    }
  }
  const { x, z } = towardRoom(grid, edge, nx, nz);
  last.side = x || z ? facing(car.a + Math.PI / 2, x, z) : 0;
  return last;
}

/** Seconds between two places of a forecast, and how many there are. */
export const BEAT = 0.25;
export const BEATS = 24;
/**
 * Where a car will be in the next 6 s, given that everybody follows the open road. Lets a
 * chaser cut the corner. x and z take turns.
 */
export function foresee(game: Game, car: Car, { grid, now }: Ground) {
  const h = stateOf(game).cars[car.id];
  if (game.time - h.foreseenAt < 0.2) return h.future;
  h.foreseenAt = game.time;
  copy(game, car);
  const level = LEVELS[game.config.arena];
  const speed =
    car.freeze > 0
      ? 0
      : (car.hp <= 0
          ? SPEED.wreck
          : clamp(Math.hypot(car.vx, car.vz), SPEED.normal * 0.6, 17)) *
        (car.hp > 0 ? 1 : level.speed);
  for (let k = 0; k < BEATS; k++) {
    const wheel = openWay(grid, now.free, b.x, b.z, b.a) * 1.2;
    glide(b, clamp(wheel, -1, 1), TURN.normal, speed, level.grip, BEAT);
    h.future[k * 2] = b.x;
    h.future[k * 2 + 1] = b.z;
  }
  return h.future;
}
