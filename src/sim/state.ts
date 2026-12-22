/** Bookkeeping the renderer and UI never need. Everything visible is on Game and Car. */
import { createMind, type Mind } from "./bots.ts";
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
  /** When the player last had a bump with a rival. */
  playerTouched: number;
  /** When a rival last hurt the player. */
  playerHurtAt: number;
  /** When the player last hurt a rival. */
  playerHitAt: number;
  /** Seconds since the round was decided. */
  outro: number;
};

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
      guide: 0,
      steeredAt: 0,
      mind: createMind(random),
    })),
    playerTouched: 0,
    playerHurtAt: -99,
    playerHitAt: -99,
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
  game.events.push({ kind, id: car.id, x: car.x, z: car.z, y: car.y, ...extra });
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
