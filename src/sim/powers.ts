/** The six powers. */
import { groundOf, hiddenFrom } from "./ground.ts";
import { facing } from "./maths.ts";
import {
  DT,
  FREEZE,
  GHOST_SECONDS,
  HEALTH,
  MAGNET,
  POWERS,
  REPAIR_HEALTH,
  SHIELD_SECONDS,
  SHOCKWAVE,
} from "./rules.ts";
import { creditShove, emit, stateOf } from "./state.ts";
import type { Car, Game, Power } from "./types.ts";

const distance = (a: Car, b: Car) => Math.hypot(a.x - b.x, a.z - b.z);
const reachable = (car: Car, other: Car) =>
  !other.fallen && other.team !== car.team && other.ghost <= 0;

/** Powers that only help to last longer. */
const KEEPERS: readonly Power[] = ["repair", "shield", "ghost"];
/** `late`: near the end of a long round there are powers for the attack only. */
export function rollPower(car: Car, random: () => number, late = false): Power {
  const pick = () => POWERS[Math.floor(random() * POWERS.length)];
  let power = pick();
  while (late ? KEEPERS.includes(power) : car.hp <= 0 && power === "repair")
    power = pick();
  return power;
}

/** The nearest rival in view, not behind a solid. A working rival goes before a wreck. */
export function freezeTarget(game: Game, car: Car): Car | undefined {
  let best: Car | undefined,
    bestScore = Infinity;
  for (const e of game.cars) {
    const d = distance(e, car);
    if (!reachable(car, e) || d >= FREEZE.range) continue;
    if (facing(car.a, e.x - car.x, e.z - car.z) <= FREEZE.minCos) continue;
    const score = d + (e.hp <= 0 ? 100 : 0);
    if (score < bestScore && !hiddenFrom(groundOf(game).stage, car, e)) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

/** Uses the held power. A power that could do nothing at all stays in its slot. */
export function activate(game: Game, car: Car) {
  const power = car.power;
  if (!power || car.fallen) return;
  if (power === "repair") {
    if (car.hp <= 0 || car.hp >= HEALTH) return;
    car.hp = Math.min(HEALTH, car.hp + REPAIR_HEALTH);
  } else if (power === "freeze") {
    const target = freezeTarget(game, car);
    if (!target) return;
    target.freeze = FREEZE.seconds;
  } else if (power === "shield") car.shield = SHIELD_SECONDS;
  else if (power === "ghost") car.ghost = GHOST_SECONDS;
  else if (power === "magnet") car.magnet = MAGNET.seconds;
  else shockwave(game, car);
  car.power = null;
  emit(game, car, "power", { power });
}

/** The push is a shove, so it carries equally far on ice and on rock. Solids give cover. */
function shockwave(game: Game, car: Car) {
  for (const e of game.cars) {
    const d = distance(e, car);
    if (!reachable(car, e) || d >= SHOCKWAVE.range || d < 0.01) continue;
    if (hiddenFrom(groundOf(game).stage, car, e)) continue;
    const force = SHOCKWAVE.force * (1 - d / SHOCKWAVE.fade);
    const x = ((e.x - car.x) / d) * force,
      z = ((e.z - car.z) / d) * force;
    const hidden = stateOf(game).cars[e.id];
    e.vx += x;
    e.vz += z;
    hidden.kickX += x;
    hidden.kickZ += z;
    e.hit = 0.3;
    creditShove(game, e, car);
  }
}

export function applyMagnets(game: Game) {
  for (const c of game.cars) {
    if (c.fallen || c.magnet <= 0) continue;
    for (const e of game.cars) {
      const d = distance(e, c);
      if (!reachable(c, e) || d >= MAGNET.range || d <= 2) continue;
      e.vx += ((c.x - e.x) / d) * MAGNET.pull * DT;
      e.vz += ((c.z - e.z) / d) * MAGNET.pull * DT;
      // A fresh bump explains a fall better than a steady pull.
      const hidden = stateOf(game).cars[e.id];
      hidden.pulledAt = game.time;
      hidden.pullX = (c.x - e.x) / d;
      hidden.pullZ = (c.z - e.z) / d;
      if (game.time - hidden.shovedAt > 1) creditShove(game, e, c);
    }
  }
}
