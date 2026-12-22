/**
 * The authoritative 60 Hz Orbit Outlaws simulation. This is the public door:
 * createGame, step, getStage and the types. The rules live in ./sim.
 */
import { driveBot, inviteGuest } from "./sim/bots.ts";
import { resolveContacts } from "./sim/collide.ts";
import { groundOf } from "./sim/ground.ts";
import { guide } from "./sim/guide.ts";
import { clamp, createRandom, lerp, wrap } from "./sim/maths.ts";
import { apart, drive, settleHeights } from "./sim/motion.ts";
import { holdInside, meetGround } from "./sim/obstacles.ts";
import { openWay } from "./sim/pilot.ts";
import { activate, applyMagnets, rollPower } from "./sim/powers.ts";
import {
  CARS,
  CHARGE_SECONDS,
  DT,
  FUEL_SECONDS,
  HEALTH,
  ATTACK_ONLY_AFTER,
  LAST_RUSH,
  OUTRO_SECONDS,
  RADIUS,
  ROUND_LIMIT,
  TAP_SECONDS,
} from "./sim/rules.ts";
import { attachState, emit, stateOf, type Hidden } from "./sim/state.ts";
import { builtOf, startsOf } from "./sim/stages/index.ts";
import { heightAt } from "./sim/stages/lookup.ts";
import type { Car, Config, Game, Input } from "./sim/types.ts";

export { prepareFloors } from "./sim/ground.ts";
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

/** The list in a random order. */
function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function createGame(config: Config): Game {
  const seed = config.seed ?? Math.floor(Math.random() * 4294967296);
  const random = createRandom(seed ^ 0x9e3779b9);
  // The first four places belong together, and so do the last four. Teams swap ends.
  const all = startsOf(config.arena),
    ends = [all.slice(0, 4), all.slice(4)];
  if (random() < 0.5) ends.reverse();
  const places = config.teams
    ? ends.flatMap((end) => shuffled(end, random))
    : shuffled(all, random);
  const { stage } = builtOf(config.arena);
  const cars: Car[] = Array.from({ length: CARS }, (_, id) => {
    const x = places[id].x + (random() - 0.5),
      z = places[id].z + (random() - 0.5);
    return {
      id,
      team: config.teams ? (id < 4 ? 0 : 1) : id,
      x,
      z,
      y: heightAt(stage, x, z),
      air: false,
      a: wrap(places[id].a + (random() - 0.5) * 0.08),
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
  // The floor as it is now. The rest can wait, see prepareFloors.
  groundOf(game);
  return game;
}

/** Advances one tick. `events` then holds what happened in it. */
export function step(game: Game, input: Input): void {
  game.events.length = 0;
  if (game.winner !== null) return rollOut(game, input);
  const s = stateOf(game),
    { stage } = groundOf(game),
    before = game.time;
  game.time += DT;
  const passes = (seconds: number) =>
    Math.floor((game.time + 1e-7) / seconds) >
    Math.floor((before + 1e-7) / seconds);
  const rush = (timeLeft(game) ?? Infinity) < LAST_RUSH.seconds;
  const charged = passes(CHARGE_SECONDS) || (rush && passes(LAST_RUSH.every));
  inviteGuest(game);
  for (const c of game.cars) {
    if (c.fallen) continue;
    const hidden = s.cars[c.id];
    runClocks(c, hidden);
    if (rush && c.hp > 0) c.magnet = Math.max(c.magnet, LAST_RUSH.magnet);
    if (charged) charge(game, c, s.random);
    const human = c.id === 0;
    const wish = human ? input : driveBot(game, c, hidden.mind);
    if (wish.power) activate(game, c);
    if (c.hp <= 0) {
      c.fuel = 0;
      if (c.power === "repair") c.power = null;
    }
    if (wish.tap && c.hp > 0) hidden.burst = Math.min(TAP_SECONDS, c.fuel);
    c.boosting =
      c.hp > 0 &&
      c.freeze <= 0 &&
      c.fuel > 0 &&
      (wish.turbo || hidden.burst > 0);
    if (c.boosting) c.fuel = Math.max(0, c.fuel - DT);
    const steer = clamp(Number.isFinite(wish.steer) ? wish.steer : 0, -1, 1);
    if (human) {
      const help = guide(game, c, steer);
      drive(game, stage, c, hidden, help.steer, help.thrust);
    } else {
      // At a wall it turns off to the side it wants to go.
      if (Math.abs(steer) > 0.3) hidden.lean = Math.sign(steer);
      drive(game, stage, c, hidden, steer, 1, hidden.mind.cruise);
    }
  }
  applyMagnets(game);
  resolveContacts(game);
  meetGround(game);
  settleHeights(game, stage);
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
  c.power ??= rollPower(
    c,
    random,
    game.config.walls && game.time > ATTACK_ONLY_AFTER,
  );
  emit(game, c, "charge");
}

/** Seconds until the clock ends the round, or null in a round without a clock. */
export const timeLeft = (game: Game): number | null =>
  game.config.walls ? Math.max(0, ROUND_LIMIT - game.time) : null;

/** The clock has run out: more working cars win, then more health, else it is a draw. */
function judge(game: Game): number {
  const score = new Map<number, number>();
  for (const c of game.cars)
    if (!c.fallen && c.hp > 0)
      score.set(c.team, (score.get(c.team) ?? 0) + 1000 + c.hp);
  const best = Math.max(...score.values());
  const teams = [...score].filter(([, s]) => s > best - 0.001);
  return teams.length === 1 ? teams[0][0] : -1;
}

/** The round ends when at most one team still has a working car, or at the time limit. */
function decide(game: Game) {
  if (timeLeft(game) === 0) {
    game.winner = judge(game);
    return;
  }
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
  const { stage, grid, now } = groundOf(game);
  for (const c of game.cars) {
    if (c.fallen) continue;
    const hidden = s.cars[c.id];
    runClocks(c, hidden);
    c.boosting = false;
    const human = c.id === 0 && c.hp > 0 && Math.abs(input.steer) >= 0.15;
    const steer = human
      ? clamp(input.steer, -1, 1)
      : clamp(openWay(grid, now.free, c.x, c.z, c.a) * 0.8, -0.6, 0.6);
    drive(game, stage, c, hidden, steer * Math.min(1, left * 2), 1, 8 * left);
    // Old shoves must not throw anybody about now.
    // On a slope only the brake brings a car to rest.
    const roll = lerp(0.93, 0.985, left);
    c.vx *= roll;
    c.vz *= roll;
  }
  partCars(game);
  // A car caught on the very rim eases back in. It does not jump.
  for (const c of game.cars)
    if (!c.fallen) holdInside(game, c, s.cars[c.id], grid, now.edge, 0, 0.05);
  meetGround(game);
  settleHeights(game, stage);
}

/** Overlapping cars slide apart without a bump. */
function partCars(game: Game) {
  for (const a of game.cars)
    for (const b of game.cars) {
      if (a.id >= b.id || a.fallen || b.fallen || apart(a, b)) continue;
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
