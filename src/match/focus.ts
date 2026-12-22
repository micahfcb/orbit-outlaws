import type { Game } from "../sim/types.ts";
import { watchedCar } from "../radar.ts";

/** Long enough to see the whole tumble. */
export const FALL_HOLD = 1.5;

/** Which car the camera and radar follow. It stays on a falling car before it moves to a friend. */
export function createFocus() {
  let id = 0,
    lost = 0;
  return {
    get id() {
      return id;
    },
    /** True once the child is out and the camera has moved on. */
    get away() {
      return id !== 0;
    },
    reset() {
      id = lost = 0;
    },
    update(game: Game, dt: number) {
      const car = game.cars[id];
      const gone = car.fallen || (id !== 0 && car.hp <= 0);
      lost = gone ? lost + dt : 0;
      if (gone && lost >= FALL_HOLD) {
        id = watchedCar(game).id;
        lost = 0;
      }
      return id;
    },
  };
}
