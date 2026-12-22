import type { Car, Game } from "./sim/types.ts";

/** The driver to follow: the child, else a working friend, else a working rival, else anyone left. */
export function watchedCar(game: Game): Car {
  const player = game.cars[0];
  if (!player.fallen) return player;
  return (
    game.cars.find((c) => !c.fallen && c.hp > 0 && c.team === player.team) ||
    game.cars.find((c) => !c.fallen && c.hp > 0) ||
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
  out = { x: 0, y: 0 },
) {
  out.x = 80 + (x * Math.cos(heading) + z * Math.sin(heading)) * scale;
  out.y = 80 + (-x * Math.sin(heading) + z * Math.cos(heading)) * scale;
  return out;
}

export function radarVisible(car: Car, focus: Car) {
  return !car.fallen && !(car.team !== focus.team && car.ghost > 0);
}

/** Direction of a point as seen by a driver: 0 ahead, positive to the right, in radians. */
export function bearing(
  fromX: number,
  fromZ: number,
  heading: number,
  x: number,
  z: number,
) {
  const d = Math.atan2(x - fromX, -(z - fromZ)) - heading;
  return Math.atan2(Math.sin(d), Math.cos(d));
}
