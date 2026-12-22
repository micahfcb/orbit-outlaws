/** Bookkeeping the renderer and UI never need. Everything visible is on Game and Car. */
import { createMind, type Mind } from "./bots.ts";
import type { Ground } from "./ground.ts";
import { createRandom } from "./maths.ts";
import { CARS, CREDIT_SECONDS } from "./rules.ts";
import type { Car, Game, GameEvent } from "./types.ts";

export type Hidden = {
  /** Seconds left of a tapped turbo burst. */
  burst: number;
  /** Shove velocity that is still fading. */
  kickX: number;
  kickZ: number;
  /** The rival that last shoved this car, and when. */
  shovedBy: number;
  shovedAt: number;
  /** When a rival's magnet last pulled it, and which way. */
  pulledAt: number;
  pullX: number;
  pullZ: number;
  /** Speed upwards. */
  vy: number;
  /** Recent height, sinking slowly to the present one. Tells how far a car came down. */
  high: number;
  /** When it last leaned on something that stands still, since when, and which way it turns off. */
  leanedAt: number;
  leanSince: number;
  /** When the present touch began. */
  pinnedAt: number;
  /** The hardest knock of the present touch, in metres per second. */
  knock: number;
  lean: number;
  /** When a pad last drove it, and when a pad or a bumper last threw it. */
  paddedAt: number;
  carriedAt: number;
  /** Where it will be, x and z in turns, and when that was worked out. */
  future: Float32Array;
  foreseenAt: number;
  /** The curb's last look ahead: room, side, share of turbo, and when to look again. */
  curb: { room: number; away: number; thrust: number; until: number };
  /** Side the guiding hand is turning to, 0 when it rests. */
  guide: number;
  /** When the wheel was last held. */
  steeredAt: number;
  mind: Mind;
};
export type State = {
  random: () => number;
  /** When each touching pair met, at index lowId * 8 + highId. 0 = apart. */
  contacts: Float64Array;
  cars: Hidden[];
  ground?: Ground;
  /** When the player last had a bump with a rival. */
  playerTouched: number;
  /** When a rival last hurt the player. */
  playerHurtAt: number;
  /** When the player last hurt a rival. */
  playerHitAt: number;
  /** When the player last had a rival in view, and when somebody looks again. */
  playerSawAt: number;
  playerLooksAt: number;
  /** The rival that shows itself to the player, or -1, and until when. */
  guest: number;
  guestUntil: number;
  /** A second rival that drives farther ahead of the player, or -1, and until when. */
  escort: number;
  escortUntil: number;
  /** Where the player was, x and z in turns, every `STRIDE` seconds. The newest is at `trailAt`. */
  trail: Float32Array;
  trailAt: number;
  trailSize: number;
  /** The player's lap, in places on the trail, and the place at which it was worked out. */
  lap: number;
  lapAt: number;
  /** Seconds since the round was decided. */
  outro: number;
};

/** Seconds between two places of the player's trail, and how many are kept. */
export const STRIDE = 0.5;
export const TRAIL = 48;

const states = new WeakMap<Game, State>();

export function attachState(game: Game, seed: number): State {
  const random = createRandom(seed);
  const state: State = {
    random,
    contacts: new Float64Array(CARS * CARS),
    cars: game.cars.map((c) => ({
      burst: 0,
      kickX: 0,
      kickZ: 0,
      shovedBy: -1,
      shovedAt: -99,
      pulledAt: -99,
      pullX: 0,
      pullZ: 0,
      vy: 0,
      high: 0,
      leanedAt: -99,
      leanSince: 0,
      pinnedAt: 0,
      knock: 0,
      lean: 0,
      paddedAt: -99,
      carriedAt: -99,
      future: new Float32Array(48),
      foreseenAt: -99,
      curb: { room: 0, away: 1, thrust: 1, until: 0 },
      guide: 0,
      steeredAt: 0,
      mind: createMind(random),
    })),
    playerTouched: 0,
    playerHurtAt: -99,
    playerHitAt: -99,
    playerSawAt: 0,
    playerLooksAt: 0,
    guest: -1,
    guestUntil: 0,
    escort: -1,
    escortUntil: 0,
    trail: new Float32Array(TRAIL * 2),
    trailAt: -1,
    trailSize: 0,
    lap: 0,
    lapAt: -1,
    outro: 0,
  };
  states.set(game, state);
  return state;
}
export const stateOf = (game: Game): State =>
  states.get(game) ?? attachState(game, game.config.seed ?? 1);

export function emit(
  game: Game,
  car: Car,
  kind: GameEvent["kind"],
  extra?: Partial<GameEvent>,
) {
  game.events.push({
    kind,
    id: car.id,
    x: car.x,
    z: car.z,
    y: car.y,
    ...extra,
  });
}

export function creditShove(game: Game, victim: Car, by: Car) {
  if (victim.team === by.team) return;
  const h = stateOf(game).cars[victim.id];
  h.shovedBy = by.id;
  h.shovedAt = game.time;
}
/** The rival whose recent shove explains a fall now, if any. */
export function shover(game: Game, victim: Car): number | undefined {
  const h = stateOf(game).cars[victim.id];
  return h.shovedBy >= 0 && game.time - h.shovedAt <= CREDIT_SECONDS
    ? h.shovedBy
    : undefined;
}
