/**
 * Help for the player near open edges: a light nudge at every challenge, and at low
 * challenge a curb that leads the car along the edge, like bumpers on a bowling lane.
 */
import { groundOf, towardRoom, type Ground } from "./ground.ts";
import { clamp, facing, lerp } from "./maths.ts";
import { edgeRisk, openWay, rescue, steerTo, wayOff } from "./pilot.ts";
import { challengeOf, CURB, LEVELS, SHOVE_DECAY } from "./rules.ts";
import type { Grid } from "./stage.ts";
import { blend } from "./stages/build.ts";
import { stateOf } from "./state.ts";
import type { Car, Game } from "./types.ts";

/** What the guide makes of the driver's input. `thrust` is the share of extra turbo speed. */
const guided = { steer: 0, thrust: 1 };
/** With this much room in turbo, or without, nothing can go wrong soon. */
const CLEAR = { normal: 17, turbo: 34 } as const;

/** Seconds against a wall before the car turns off by itself. */
const PINNED = 0.8;

/** How strongly the curb holds: full for new drivers, gone in the upper half. */
export const curbStrength = (challenge: number) =>
  clamp((CURB.none - challenge) / (CURB.none - CURB.full), 0, 1);

export function guide(game: Game, car: Car, steer: number) {
  guided.steer = steer;
  guided.thrust = 1;
  const hidden = stateOf(game).cars[car.id];
  if (Math.abs(steer) >= 0.15) hidden.steeredAt = game.time;
  // Pinned to a wall, with the wheel or the curb against the swing: help it round.
  if (
    game.time - hidden.leanedAt < 0.3 &&
    game.time - hidden.pinnedAt > PINNED &&
    Math.abs(car.vx) + Math.abs(car.vz) < 6
  ) {
    const { grid, now } = groundOf(game);
    const way = openWay(grid, now.free, car.x, car.z, car.a, hidden.lean);
    if (way) hidden.lean = Math.sign(way);
    guided.steer = hidden.lean;
    return guided;
  }
  if (game.config.walls || car.freeze > 0) return guided;
  const ground = groundOf(game);
  const room = blend(ground.grid, ground.next.edge, car.x, car.z);
  const kick = Math.hypot(hidden.kickX, hidden.kickZ) / SHOVE_DECAY;
  if (room - kick > (car.boosting ? CLEAR.turbo : CLEAR.normal)) {
    hidden.guide = 0;
    return guided;
  }
  // The hand helps a driver. It does not drive for somebody who let go long ago.
  const awake = clamp(1.5 - (game.time - hidden.steeredAt) / 8, 0, 1);
  const strength =
    curbStrength(challengeOf(game.config)) *
    awake *
    ownDoing(game, car, ground, room);
  const light = strength < 1 ? nudge(game, car, ground, steer, awake) : steer;
  if (strength > 0) curb(game, car, ground, steer, strength);
  guided.steer = lerp(light, guided.steer, strength);
  return guided;
}

/**
 * 1 when a fall would be the driver's own doing, 0 when a rival's shove alone carries the
 * car over the edge or a magnet has it. Those falls are fair, so the curb lets go.
 */
function ownDoing(
  game: Game,
  car: Car,
  { grid, now: { edge } }: Ground,
  room: number,
): number {
  const h = stateOf(game).cars[car.id];
  let own = 1;
  // A pad or a bumper is nobody's attack.
  if (h.shovedAt > h.carriedAt && Math.abs(h.kickX) + Math.abs(h.kickZ) > 0.5) {
    const left = blend(
      grid,
      edge,
      car.x + h.kickX / SHOVE_DECAY,
      car.z + h.kickZ / SHOVE_DECAY,
    );
    const { brace = 0 } = LEVELS[game.config.arena];
    own = clamp((left + brace) / 2 + 0.5, 0, 1);
  }
  if (game.time - h.pulledAt > 0.3) return own;
  // A pull only explains a fall over the edge it points to.
  const { x, z } = towardRoom(grid, edge, car.x, car.z);
  const outward = -(h.pullX * x + h.pullZ * z);
  return own * clamp(Math.max(1.6 - outward * 2, room / 4 - 1), 0, 1);
}

const best = { room: 0, away: 1 };
/** The better one of a way round to the left and one to the right, or the `wanted` one. */
function wayOut(
  game: Game,
  car: Car,
  grid: Grid,
  edge: Float32Array,
  steer: number,
  thrust: number,
  wanted = 0,
) {
  const hidden = stateOf(game).cars[car.id];
  const look = (side: number) =>
    rescue(game, car, grid, edge, steer, thrust, side * 2);
  const { room: left, side } = look(-1),
    { room: right } = look(1);
  best.room = Math.max(left, right);
  // The way off a falling part comes first, as long as there is room for the turn.
  const there = wanted < 0 ? left : right;
  if (wanted && there > CURB.margin + 1) {
    best.room = there;
    best.away = wanted;
  } else if (Math.abs(left - right) > 0.5) best.away = left > right ? -1 : 1;
  // Both are equal. Away from the nearest edge, or with the nose at it, as the driver likes.
  else if (Math.abs(side) > 0.45) best.away = Math.sign(side);
  else if (hidden.guide) best.away = hidden.guide;
  else best.away = Math.sign(steer) || 1;
  return best;
}

/**
 * The curb. It asks how close the car would come to an edge if a good driver took over in
 * a moment. The less room there would be, the less the wheel may turn towards the edge,
 * and in the end it turns away. Turning to the free side is never touched.
 */
function curb(
  game: Game,
  car: Car,
  ground: Ground,
  steer: number,
  strength: number,
) {
  const hidden = stateOf(game).cars[car.id],
    { grid } = ground;
  // On a part that is about to fall, the curb shows the way off it.
  const off = wayOff(car, ground);
  if (off) steer = steerTo(car, off.x, off.z);
  const wanted = off ? Math.sign(steer) : 0;
  const { edge } = off ? ground.now : ground.next;
  const view = hidden.curb;
  if (game.time >= view.until || game.time < view.until - 0.2) {
    view.thrust = 1;
    if (car.boosting) {
      const { room } = wayOut(game, car, grid, edge, steer, 1, wanted);
      view.thrust = clamp((room - CURB.margin) / CURB.soft, 0, 1);
    }
    const share = lerp(1, view.thrust, strength);
    const { room, away } = wayOut(game, car, grid, edge, steer, share, wanted);
    view.room = room;
    view.away = away;
    // Far from trouble a look now and then is enough.
    view.until = game.time + (room > CURB.margin + CURB.soft + 2 ? 0.1 : 0.04);
  }
  const { room, away } = view;
  if (car.boosting) guided.thrust = lerp(1, view.thrust, strength);
  const need = clamp(1 - (room - CURB.margin) / CURB.soft, 0, 1);
  hidden.guide = need && away;
  guided.steer = need
    ? away * Math.max(steer * away, Math.min(1, need * 3 - 1))
    : steer;
}

/**
 * The light nudge near open edges. A loose wheel is always helped, most during the launch.
 * At low challenge a held wheel is helped too, but it never turns the car against a wheel
 * that is held hard over: at most it holds the car straight.
 */
function nudge(
  game: Game,
  car: Car,
  ground: Ground,
  steer: number,
  awake: number,
): number {
  const hidden = stateOf(game).cars[car.id];
  const kindness = 1 - challengeOf(game.config);
  const launch = clamp((26 - game.time) / 12, 0, 1);
  const loose = Math.abs(steer) < 0.15;
  const authority = loose
    ? clamp(0.1 + 0.55 * launch + 0.6 * kindness * awake, 0, 0.9)
    : (0.75 + 0.25 * launch) * kindness;
  if (authority < 0.01) return steer;
  const horizon = lerp(1, 1.8, Math.max(kindness, loose ? launch : 0));
  const { grid, next } = ground;
  if (
    edgeRisk(game, car, grid, next.edge, 2.5, steer, car.boosting, horizon) ===
    0
  ) {
    hidden.guide = 0;
    return steer;
  }
  const { away } = wayOut(game, car, grid, next.edge, steer, 1);
  hidden.guide = away;
  return steer + clamp(away - steer, -authority, authority);
}
