/**
 * The authoritative 60 Hz Orbit Outlaws simulation. This is the public door:
 * createGame, step, arenaInfo and the types. The rules live in ./sim.
 */
import { arenaInfo, containOrDrop, holdInside } from "./sim/arena.ts";
import { driveBot } from "./sim/bots.ts";
import { resolveContacts } from "./sim/collide.ts";
import { guide } from "./sim/guide.ts";
import { clamp, createRandom, headingTo, lerp, wrap } from "./sim/maths.ts";
import { glide, type Body } from "./sim/motion.ts";
import { activate, applyMagnets, rollPower } from "./sim/powers.ts";
import {
  CARS,
  CHARGE_SECONDS,
  DT,
  FUEL_SECONDS,
  HEALTH,
  LEVELS,
  OUTRO_SECONDS,
  RADIUS,
  SPEED,
  TAP_SECONDS,
  TURN,
} from "./sim/rules.ts";
import { attachState, emit, stateOf, type Hidden } from "./sim/state.ts";
import type { Car, Config, Game, Input } from "./sim/types.ts";

export { arenaInfo };
export { collapseInfo } from "./sim/rules.ts";
export { getStage, startsOf } from "./sim/stages/index.ts";
export {
  edgeAfter,
  edgeAt,
  floorState,
  heightAt,
  outlinesAfter,
  slopeAt,
} from "./sim/stages/lookup.ts";
export type * from "./sim/stage.ts";
export type * from "./sim/types.ts";

/**
 * Seats on the start ring for car ids 0..7, in driving order. Every pattern is the same
 * for both teams, so no side starts better.
 */
const SEATS = [
  [0, 1, 2, 3, 4, 5, 6, 7],
  [0, 1, 4, 5, 2, 3, 6, 7],
  [0, 2, 4, 6, 1, 3, 5, 7],
];

export function createGame(config: Config): Game {
  const seed = config.seed ?? Math.floor(Math.random() * 4294967296);
  const random = createRandom(seed ^ 0x9e3779b9);
  const { outer, inner } = LEVELS[config.arena];
  const ring = clamp(outer * 0.685, inner + 8, outer - 8);
  const seats = SEATS[Math.floor(random() * SEATS.length)];
  const turn = random() * Math.PI * 2;
  // All cars circle the same way, so nobody meets nose to nose off the line.
  const way = random() < 0.5 ? 1 : -1;
  const cars: Car[] = Array.from({ length: CARS }, (_, id) => {
    const theta =
      turn + way * ((seats[id] * Math.PI) / 4 + (random() - 0.5) * 0.1);
    const r = ring + (random() - 0.5) * 2.4;
    return {
      id,
      team: config.teams ? (id < 4 ? 0 : 1) : id,
      x: Math.sin(theta) * r,
      z: Math.cos(theta) * r,
      y: 0,
      air: false,
      a: wrap((way * Math.PI) / 2 - theta + (random() - 0.5) * 0.12),
      vx: 0,
      vz: 0,
      hp: HEALTH,
      fallen: false,
      fuel: 0,
      boosting: false,
      power: null,
      shield: 0,
      ghost: 0,
      freeze: 0,
      magnet: 0,
      hit: 0,
    };
  });
  const game: Game = {
    config: { ...config, seed },
    cars,
    time: 0,
    winner: null,
    events: [],
  };
  attachState(game, seed);
  return game;
}

/** Advances one tick. `events` then holds what happened in it. */
export function step(game: Game, input: Input): void {
  game.events.length = 0;
  if (game.winner !== null) return rollOut(game, input);
  const s = stateOf(game),
    before = game.time;
  game.time += DT;
  const charged =
    Math.floor((game.time + 1e-7) / CHARGE_SECONDS) >
    Math.floor((before + 1e-7) / CHARGE_SECONDS);
  for (const c of game.cars) {
    if (c.fallen) continue;
    const hidden = s.cars[c.id];
    runClocks(c, hidden);
    if (charged) charge(game, c, s.random);
    const human = c.id === 0;
    const drive = human ? input : driveBot(game, c, hidden.mind);
    if (drive.power) activate(game, c);
    if (c.hp <= 0) {
      c.fuel = 0;
      if (c.power === "repair") c.power = null;
    }
    if (drive.tap && c.hp > 0) hidden.burst = Math.min(TAP_SECONDS, c.fuel);
    c.boosting =
      c.hp > 0 &&
      c.freeze <= 0 &&
      c.fuel > 0 &&
      (drive.turbo || hidden.burst > 0);
    if (c.boosting) c.fuel = Math.max(0, c.fuel - DT);
    const steer = clamp(Number.isFinite(drive.steer) ? drive.steer : 0, -1, 1);
    if (human) {
      const help = guide(game, c, steer);
      move(game, c, hidden, help.steer, help.thrust);
    } else move(game, c, hidden, steer);
  }
  applyMagnets(game);
  resolveContacts(game);
  containOrDrop(game);
  decide(game);
}

function runClocks(c: Car, hidden: Hidden) {
  c.shield = Math.max(0, c.shield - DT);
  c.ghost = Math.max(0, c.ghost - DT);
  c.freeze = Math.max(0, c.freeze - DT);
  c.magnet = Math.max(0, c.magnet - DT);
  c.hit = Math.max(0, c.hit - DT);
  hidden.burst = Math.max(0, hidden.burst - DT);
}

function charge(game: Game, c: Car, random: () => number) {
  if (c.hp > 0) c.fuel = FUEL_SECONDS;
  c.power ??= rollPower(c, random);
  emit(game, c, "charge");
}

const body: Body = { x: 0, z: 0, a: 0, vx: 0, vz: 0, kickX: 0, kickZ: 0 };
function move(
  game: Game,
  c: Car,
  hidden: Hidden,
  steer: number,
  /** Share of the extra turbo speed. */
  thrust = 1,
  topSpeed = Infinity,
) {
  const level = LEVELS[game.config.arena];
  const stopped = c.freeze > 0;
  const turbo = lerp(SPEED.normal, SPEED.turbo, thrust);
  const speed =
    (c.hp <= 0 ? SPEED.wreck : c.boosting ? turbo : SPEED.normal) *
    (c.hp <= 0 ? 1 : level.speed);
  body.x = c.x;
  body.z = c.z;
  body.a = c.a;
  body.vx = c.vx;
  body.vz = c.vz;
  body.kickX = hidden.kickX;
  body.kickZ = hidden.kickZ;
  glide(
    body,
    stopped ? 0 : steer,
    c.boosting ? lerp(TURN.normal, TURN.turbo, thrust) : TURN.normal,
    stopped ? 0 : Math.min(speed, topSpeed),
    level.grip,
    DT,
  );
  c.a = body.a;
  c.vx = body.vx;
  c.vz = body.vz;
  hidden.kickX = body.kickX;
  hidden.kickZ = body.kickZ;
  c.x = body.x;
  c.z = body.z;
  if (stopped) {
    c.vx *= 0.86;
    c.vz *= 0.86;
  }
}

/** The round ends when at most one team still has a working car. */
function decide(game: Game) {
  let winner = -1;
  for (const c of game.cars) {
    if (c.fallen || c.hp <= 0 || c.team === winner) continue;
    if (winner >= 0) return;
    winner = c.team;
  }
  game.winner = winner;
}

/**
 * The outro. The result stands and the clock is stopped, but the cars still on the floor
 * roll on and coast to a halt. Nothing can be hurt, dropped or charged.
 */
function rollOut(game: Game, input: Input) {
  const s = stateOf(game);
  if (s.outro >= OUTRO_SECONDS) return;
  s.outro += DT;
  const left = clamp((OUTRO_SECONDS - s.outro) / OUTRO_SECONDS, 0, 1);
  const { outer, inner } = arenaInfo(game);
  for (const c of game.cars) {
    if (c.fallen) continue;
    const hidden = s.cars[c.id];
    runClocks(c, hidden);
    c.boosting = false;
    const r = Math.max(0.01, Math.hypot(c.x, c.z));
    // Follow the ring, leaning back to the middle of the floor.
    const way = Math.sin(c.a) * c.z + Math.cos(c.a) * c.x >= 0 ? -1 : 1;
    const lean = clamp((r - (inner + (outer - inner) * 0.55)) / 8, -1, 1);
    const lap = headingTo(
      (-c.z * way) / r - (c.x / r) * lean,
      (c.x * way) / r - (c.z / r) * lean,
    );
    const human = c.id === 0 && c.hp > 0 && Math.abs(input.steer) >= 0.15;
    const steer = human
      ? clamp(input.steer, -1, 1)
      : clamp(wrap(lap - c.a) * 1.2, -0.6, 0.6);
    move(game, c, hidden, steer * Math.min(1, left * 2), 1, 8 * left);
    // Old shoves must not throw anybody about now.
    c.vx *= 0.985;
    c.vz *= 0.985;
  }
  partCars(game);
  for (const c of game.cars) {
    if (c.fallen) continue;
    // A car caught on the very rim eases back in. It does not jump.
    const r = Math.hypot(c.x, c.z);
    const rim = outer - RADIUS,
      hole = inner && inner + RADIUS;
    holdInside(c, r, Math.max(rim, r - 0.05), Math.min(hole, r + 0.05), 0);
  }
}

/** Overlapping cars slide apart without a bump. */
function partCars(game: Game) {
  for (const a of game.cars)
    for (const b of game.cars) {
      if (a.id >= b.id || a.fallen || b.fallen) continue;
      const dx = b.x - a.x,
        dz = b.z - a.z,
        dist = Math.max(0.01, Math.hypot(dx, dz));
      if (dist >= RADIUS * 2) continue;
      const slide = Math.min(0.1, (RADIUS * 2 - dist) / 2) / dist;
      a.x -= dx * slide;
      a.z -= dz * slide;
      b.x += dx * slide;
      b.z += dz * slide;
    }
}
