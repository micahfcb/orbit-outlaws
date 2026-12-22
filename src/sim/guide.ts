/**
 * Help for the player near open edges: a light nudge at every challenge, and at low
 * challenge a curb that leads the car along the edge, like bumpers on a bowling lane.
 */
import { arenaInfo, edgeRisk } from "./arena.ts";
import { clamp, facing, lerp } from "./maths.ts";
import {
  challengeOf,
  CURB,
  LEVELS,
  SHOVE_DECAY,
  SPEED,
  TURN,
} from "./rules.ts";
import { stateOf } from "./state.ts";
import type { Car, Game } from "./types.ts";

/** What the guide makes of the driver's input. `thrust` is the share of extra turbo speed. */
const guided = { steer: 0, thrust: 1 };

/** How strongly the curb holds: full for new drivers, gone in the upper half. */
export const curbStrength = (challenge: number) =>
  clamp((CURB.none - challenge) / (CURB.none - CURB.full), 0, 1);

export function guide(game: Game, car: Car, steer: number) {
  guided.steer = steer;
  guided.thrust = 1;
  if (game.config.walls || car.freeze > 0) return guided;
  const hidden = stateOf(game).cars[car.id];
  if (Math.abs(steer) >= 0.15) hidden.steeredAt = game.time;
  // The hand helps a driver. It does not drive for somebody who let go long ago.
  const awake = clamp(1.5 - (game.time - hidden.steeredAt) / 8, 0, 1);
  const strength =
    curbStrength(challengeOf(game.config)) * awake * ownDoing(game, car);
  const light = strength < 1 ? nudge(game, car, steer, awake) : steer;
  if (strength > 0) curb(game, car, steer, strength);
  guided.steer = lerp(light, guided.steer, strength);
  return guided;
}

/** Metres a fading shove still carries the car towards the rim (or, negative, the middle). */
function carry(game: Game, car: Car, r: number) {
  const { kickX, kickZ } = stateOf(game).cars[car.id];
  return (kickX * car.x + kickZ * car.z) / r / SHOVE_DECAY;
}

/**
 * 1 when a fall would be the driver's own doing, 0 when a shove alone carries the car over
 * the edge or a magnet has it. Those falls are fair, so the curb lets go.
 */
function ownDoing(game: Game, car: Car): number {
  const { outer, inner } = arenaInfo(game);
  const r = Math.max(0.01, Math.hypot(car.x, car.z));
  const slide = carry(game, car, r);
  const left = slide > 0 ? outer - r - slide : inner ? r + slide - inner : 9;
  const shoved = Math.abs(slide) < 0.3 ? 1 : clamp(left / 2 + 0.5, 0, 1);
  // A pull only explains a fall over the edge it points to.
  const h = stateOf(game).cars[car.id];
  if (game.time - h.pulledAt > 0.3) return shoved;
  const pull = (h.pullX * car.x + h.pullZ * car.z) / r;
  const gap = pull > 0 ? outer - r : inner ? r - inner : 9;
  return shoved * clamp(Math.max(1.6 - Math.abs(pull) * 2, gap / 4 - 1), 0, 1);
}

/**
 * The curb. From where the car is and where it is heading follows how much floor it needs
 * to swing parallel to the edge. As the spare floor runs out, the wheel may turn less and
 * less towards the edge, and in the end it turns away. Turning inward is never touched.
 */
function curb(game: Game, car: Car, steer: number, strength: number) {
  const hidden = stateOf(game).cars[car.id];
  const info = arenaInfo(game);
  const { grip, speed } = LEVELS[game.config.arena];
  const r = Math.max(0.01, Math.hypot(car.x, car.z));
  const outward = facing(car.a, car.x, car.z);
  const drift =
    ((car.vx - hidden.kickX) * car.x + (car.vz - hidden.kickZ) * car.z) / r;
  const pace = (car.hp > 0 ? SPEED.normal : SPEED.wreck) * speed;
  const shove = carry(game, car, r);
  const spare = (gap: number, toEdge: number, slide: number) =>
    gap -
    (toEdge > 0 ? (pace / TURN.normal) * toEdge ** 2 : 0) -
    Math.max(0, slide) / grip;
  const rim = spare(
    (info.warning || info.outer) - CURB.margin - r - Math.max(0, shove),
    outward,
    drift,
  );
  const hole = info.inner
    ? spare(r - info.inner - CURB.margin + Math.min(0, shove), -outward, -drift)
    : Infinity;
  const toHole = hole < rim;
  const left = Math.min(rim, hole);
  const toEdge = toHole ? -outward : outward;
  // Once the nose points well inward the job is done. A car that slides needs more of it.
  const enough = 0.6 + Math.max(0, -left) / 3;
  const need =
    clamp(1 - left / CURB.soft, 0, 1) * clamp(1 + toEdge / enough, 0, 1);
  if (need === 0) {
    hidden.guide = 0;
  } else {
    const edgeOnRight =
      facing(car.a + Math.PI / 2, car.x, car.z) > 0 !== toHole;
    // Nose at the edge: both ways round are equal. The driver picks, once.
    if (toEdge < 0.5 || !hidden.guide)
      hidden.guide =
        toEdge > 0.9 && Math.abs(steer) > 0.15
          ? Math.sign(steer)
          : edgeOnRight
            ? -1
            : 1;
    const side = hidden.guide;
    guided.steer = side * Math.max(steer * side, Math.min(1, need * 3 - 1));
  }
  guided.thrust =
    1 -
    strength *
      clamp(1 - (left - CURB.soft) / 8, 0, 1) *
      clamp(2 + toEdge / 0.4, 0, 1);
}

/**
 * The light nudge near open edges. A loose wheel is always helped, most during the launch.
 * At low challenge a held wheel is helped too, but it never turns the car against a wheel
 * that is held hard over: at most it holds the car straight.
 */
function nudge(game: Game, car: Car, steer: number, awake: number): number {
  const hidden = stateOf(game).cars[car.id];
  const kindness = 1 - challengeOf(game.config);
  const launch = clamp((26 - game.time) / 12, 0, 1);
  const loose = Math.abs(steer) < 0.15;
  const authority = loose
    ? clamp(0.1 + 0.55 * launch + 0.6 * kindness * awake, 0, 0.9)
    : (0.75 + 0.25 * launch) * kindness;
  const info = arenaInfo(game);
  const floor = {
    outer: (info.warning || info.outer) - 2.5,
    inner: info.inner && info.inner + 2.5,
  };
  const horizon = lerp(1, 1.8, Math.max(kindness, loose ? launch : 0));
  const risk = (turn: number) =>
    edgeRisk(game, car, floor, turn, car.boosting, horizon);
  if (authority < 0.01 || risk(steer) === 0) {
    hidden.guide = 0;
    return steer;
  }
  // Which rim is ahead, and on which side of the nose does it lie?
  const r = Math.max(0.01, Math.hypot(car.x, car.z));
  const outward = facing(car.a, car.x, car.z);
  const toHole =
    info.inner > 0 &&
    (Math.abs(outward) > 0.3
      ? outward < 0
      : r < (floor.inner + floor.outer) / 2);
  const rimOnRight = facing(car.a + Math.PI / 2, car.x, car.z) > 0 !== toHole;
  const away = rimOnRight ? -1 : 1;
  if (Math.abs(outward) > 0.8 && Math.abs(steer) > 0.25)
    // Nose at the rim: both ways round are equal, so the driver picks.
    hidden.guide = Math.sign(steer);
  else if (!hidden.guide || Math.abs(outward) < 0.8) hidden.guide = away;
  return steer + clamp(hidden.guide - steer, -authority, authority);
}
