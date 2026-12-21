import type { Car, Game } from "./game.ts";

/** The radar and 3D camera follow the same surviving driver. */
export function watchedCar(game: Game): Car {
  const player = game.cars[0];
  if (!player.fallen) return player;
  return (
    game.cars.find((c) => !c.fallen && c.hp > 0 && c.team === player.team) ||
    game.cars.find((c) => !c.fallen) ||
    player
  );
}

/** Rotate world coordinates so the watched driver's nose always points up. */
export function radarPosition(
  x: number,
  z: number,
  heading: number,
  scale: number,
) {
  return {
    x: 80 + (x * Math.cos(heading) + z * Math.sin(heading)) * scale,
    y: 80 + (-x * Math.sin(heading) + z * Math.cos(heading)) * scale,
  };
}

export function radarVisible(car: Car, focus: Car) {
  return !car.fallen && !(car.team !== focus.team && car.ghost > 0);
}

/** Only a front ram into the side or rear causes damage; wrecks deal half. */
export function hitPanel(damage: number) {
  if (damage === 40 || damage === 20) return "REAR";
  if (damage === 25 || damage === 12.5) return "SIDE";
  return "RIVAL";
}
