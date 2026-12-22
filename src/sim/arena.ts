/** The floor: its size now, looking ahead for its edges, walls and falls. */
import { clamp, headingTo, wrap } from "./maths.ts";
import { glide, type Body } from "./motion.ts";
import { LEVELS, RADIUS, SPEED, TURN, WARNING_SECONDS } from "./rules.ts";
import { emit, shover, stateOf } from "./state.ts";
import type { Car, Game } from "./types.ts";

export type ArenaInfo = {
  outer: number;
  inner: number;
  /** The next, smaller outer radius while its warning shows. 0 otherwise. */
  warning: number;
};

export function arenaInfo(game: Game): ArenaInfo {
  const { outer, inner, collapse } = LEVELS[game.config.arena];
  if (!collapse || game.config.walls) return { outer, inner, warning: 0 };
  const lost = clamp(
    Math.floor((game.time - collapse.start) / collapse.interval) + 1,
    0,
    collapse.count,
  );
  const now = outer - lost * collapse.size;
  const next = collapse.start + lost * collapse.interval;
  const warned = lost < collapse.count && game.time >= next - WARNING_SECONDS;
  return { outer: now, inner, warning: warned ? now - collapse.size : 0 };
}

/** Steering toward a point, used by bots and by their look-ahead. */
export const steerTo = (b: Pick<Body, "x" | "z" | "a">, x: number, z: number) =>
  clamp(wrap(headingTo(x - b.x, z - b.z) - b.a) * 2.2, -1, 1);

export type Floor = { outer: number; inner: number };
const LOOK = 0.1;
const ghostBody: Body = { x: 0, z: 0, a: 0, vx: 0, vz: 0, kickX: 0, kickZ: 0 };

/**
 * Drives a copy of the car ahead for `horizon` seconds and returns how badly it leaves
 * the safe floor: 0 = stays on, more = sooner and further off. Steers to `goal` if given.
 */
export function edgeRisk(
  game: Game,
  car: Car,
  floor: Floor,
  steer: number,
  boosting: boolean,
  horizon: number,
  goal?: { x: number; z: number },
): number {
  const level = LEVELS[game.config.arena];
  const { kickX, kickZ } = stateOf(game).cars[car.id];
  const b = ghostBody;
  b.x = car.x;
  b.z = car.z;
  b.a = car.a;
  b.vx = car.vx;
  b.vz = car.vz;
  b.kickX = kickX;
  b.kickZ = kickZ;
  const speed =
    (car.hp <= 0 ? SPEED.wreck : boosting ? SPEED.turbo : SPEED.normal) *
    level.speed;
  let risk = 0;
  for (let t = LOOK; t <= horizon; t += LOOK) {
    const turn = goal ? steerTo(b, goal.x, goal.z) : steer;
    glide(
      b,
      turn,
      boosting ? TURN.turbo : TURN.normal,
      speed,
      level.grip,
      LOOK,
    );
    const r = Math.hypot(b.x, b.z);
    const off = Math.max(r - floor.outer, floor.inner ? floor.inner - r : 0);
    if (off > 0) risk += 0.3 + off;
  }
  return risk;
}

/** Walls hold cars in. Open edges drop them. */
export function containOrDrop(game: Game) {
  const info = arenaInfo(game);
  for (const c of game.cars) {
    if (c.fallen) continue;
    const r = Math.hypot(c.x, c.z);
    if (game.config.walls) {
      holdInside(c, r, info.outer - RADIUS, info.inner && info.inner + RADIUS);
    } else if (r > info.outer + 0.8 || (info.inner && r < info.inner - 0.7)) {
      c.fallen = true;
      c.boosting = false;
      c.fuel = 0;
      const sourceId = shover(game, c);
      emit(game, c, "fall", sourceId === undefined ? undefined : { sourceId });
    }
  }
}

/** Puts a car back on the floor and turns its outward speed into a bounce. */
export function holdInside(
  c: Car,
  r: number,
  outer: number,
  inner: number,
  bounce = 0.65,
) {
  const edge = r > outer ? outer : inner && r < inner ? inner : -1;
  if (edge < 0) return;
  const nx = r > 0.001 ? c.x / r : 1,
    nz = r > 0.001 ? c.z / r : 0;
  c.x = nx * edge;
  c.z = nz * edge;
  const radial = c.vx * nx + c.vz * nz;
  if (edge === outer ? radial > 0 : radial < 0) {
    c.vx -= nx * radial * (1 + bounce);
    c.vz -= nz * radial * (1 + bounce);
  }
}
