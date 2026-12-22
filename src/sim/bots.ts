/**
 * The computer drivers. A bot looks up now and then, picks a rival and a plan, and steers
 * to a point until it looks again. Skill changes how often it looks, how well it aims and
 * which plans it knows. It never changes speed, damage or powers.
 */
import { rammedPanel } from "./collide.ts";
import { groundOf, towardRoom, type Ground } from "./ground.ts";
import { curbStrength } from "./guide.ts";
import { clamp, facing, headingTo, lerp, wrap } from "./maths.ts";
import { knotX, knotZ, roadLength, route } from "./nav.ts";
import {
  BEAT,
  BEATS,
  edgeRisk,
  foresee,
  openWay,
  steerTo,
  wayOff,
} from "./pilot.ts";
import { freezeTarget } from "./powers.ts";
import { challengeOf, CHARGE_SECONDS, SPEED, TURN } from "./rules.ts";
import { blend } from "./stages/build.ts";
import { stateOf } from "./state.ts";
import type { Car, Game, Input } from "./types.ts";

/**
 * lap: the opening. meet: the first hello, across the player's nose. hunt: straight for the
 * place where the rival will be. flank: wide round its armoured nose. roam: to some place.
 * peel: away after a bump. break: out of an endless chase. tease: just ahead of the player,
 * tail first.
 */
type Plan =
  | "lap"
  | "meet"
  | "hunt"
  | "flank"
  | "roam"
  | "peel"
  | "break"
  | "tease";
export type Mind = {
  /** Set by the collision code; the bot then peels off. */
  bumped: boolean;
  /** Set by the collision code: who hurt it last. It keeps clear of that car for a while. */
  wary: number;
  waryUntil: number;
  plan: Plan;
  planUntil: number;
  lookAt: number;
  /** When the present chase began. Endless chases are broken off. */
  chaseFrom: number;
  target: number;
  targetUntil: number;
  /** The point it steers to, and whether that is what it is after or a stop on the way. */
  goal: { x: number; z: number };
  straight: boolean;
  /** Where a roaming car is going, or null before it has picked a place. */
  trip: { x: number; z: number } | null;
  /** When it last made good speed. */
  movedAt: number;
  /** Current aiming mistake in radians. */
  slip: number;
  slipUntil: number;
  /** Preferred side for turns, swapped now and then. */
  side: number;
  /** Personal rhythm, so cars never act in step. */
  phase: number;
  /** Steering that keeps the car on the floor, or null when the road is free. */
  rescue: number | null;
  checkAt: number;
  boost: boolean;
  /** When it will press the power button, or 0 before it has decided to. */
  pressAt: number;
  heldSince: number;
};

export function createMind(random: () => number): Mind {
  return {
    bumped: false,
    wary: -1,
    waryUntil: 0,
    plan: "lap",
    planUntil: 0,
    lookAt: 0,
    chaseFrom: 0,
    target: -1,
    targetUntil: 0,
    goal: { x: 0, z: 0 },
    straight: true,
    trip: null,
    movedAt: 0,
    slip: 0,
    slipUntil: 0,
    side: random() < 0.5 ? 1 : -1,
    phase: random(),
    rescue: null,
    checkAt: 0,
    boost: false,
    pressAt: 0,
    heldSince: -1,
  };
}

/** Seconds of clear road at the start. */
const LAP = 2.2;
/** The first rival comes to say hello about now, not sooner. */
const HELLO = 4.5;
/** The first friendly meeting should have happened by now. */
const MEETING = 16;

const drive: Input = { steer: 0, turbo: false, tap: false, power: false };
const distance = (a: Car, b: Car) => Math.hypot(a.x - b.x, a.z - b.z);
const works = (c: Car) => !c.fallen && c.hp > 0;

/** Extra skill of low-challenge rivals on open floors, at full curb. */
const CURB_SPIRIT = 0.55;

/** Rivals of the player follow the challenge. Team-mates always drive at the default. */
export function skillOf(game: Game, c: Car): number {
  if (c.team === game.cars[0].team) return 0.5;
  const challenge = challengeOf(game.config);
  if (challenge >= 0.5) return lerp(0.4, 0.65, challenge * 2 - 1);
  // Where the curb holds the player on the floor, rivals may be livelier.
  const spirit = game.config.walls ? 0 : curbStrength(challenge) * CURB_SPIRIT;
  return Math.min(0.4, lerp(-0.15, 0.4, challenge * 2) + spirit);
}
/** Late in a round everybody gets bolder, so that it ends. */
const urgency = (game: Game) =>
  clamp((game.time - (game.config.walls ? 15 : 35)) / 40, 0, 1);
/** Long rounds get a last push: no more caution, no more saved repairs. */
const finale = (game: Game) =>
  clamp((game.time - (game.config.walls ? 34 : 55)) / 25, 0, 1);

/** From here a rival after the player no longer watches the edge. */
const BLIND_AFTER = 80;
/** The last rivals of a long round stop dodging, forget protection and go for the player. */
const weary = (game: Game) =>
  clamp((game.time - (game.config.walls ? 39 : 60)) / 15, 0, 1);

export function driveBot(game: Game, c: Car, mind: Mind): Input {
  const random = stateOf(game).random;
  const skill = skillOf(game, c);
  // Bots settle things among themselves quickly. Against the player they sharpen later.
  const late =
    urgency(game) * (mind.target === 0 ? 0.6 + 0.4 * finale(game) : 1);
  const bold = Math.max(skill, late, weary(game));
  const now = game.time;
  const ground = groundOf(game);
  if (mind.bumped) {
    mind.bumped = false;
    mind.plan = "peel";
    mind.planUntil = now + lerp(1.4, 0.2, bold) + random() * 0.3;
    mind.lookAt = now;
    mind.chaseFrom = now;
    mind.side = random() < 0.5 ? 1 : -1;
    // Nobody turns off into a new driver who has just been hit.
    const player = game.cars[0];
    if (breather(game) && c.team !== player.team && distance(c, player) < 20)
      mind.side =
        -Math.sign(wrap(headingTo(player.x - c.x, player.z - c.z) - c.a)) || 1;
  }
  // Whoever is stuck drives off to somewhere else.
  if (c.freeze > 0 || c.hp <= 0 || Math.abs(c.vx) + Math.abs(c.vz) > 5)
    mind.movedAt = now;
  else if (now - mind.movedAt > 0.8) {
    mind.plan = "break";
    mind.planUntil = now + 2;
    mind.movedAt = mind.lookAt = now;
    mind.trip = null;
  }
  if (now >= mind.lookAt) {
    mind.lookAt = now + lerp(0.35, 0.12, bold) * (0.8 + random() * 0.4);
    if (now >= mind.slipUntil) {
      mind.slip = (random() + random() - 1) * lerp(0.75, 0.08, bold);
      mind.slipUntil = now + 0.6 + random() * 0.9;
    }
    chooseTarget(game, c, mind, skill, random);
    choosePlan(game, c, mind, skill, bold, random);
    // A greeter keeps its eyes on the player.
    if (mind.plan === "meet") mind.lookAt = now + 0.1;
    aim(game, c, mind, ground, Math.max(skill, weary(game)), random);
    mind.boost = wantsTurbo(game, c, mind, bold, random);
  }
  if (now >= mind.checkAt) {
    mind.checkAt = now + 0.1;
    watchEdges(game, c, mind, ground, skill);
  }
  const out = skill > -0.1 ? wayOff(c, ground) : null;
  drive.steer = out
    ? steerTo(c, out.x, out.z)
    : (mind.rescue ?? steerTo(c, mind.goal.x, mind.goal.z));
  drive.turbo = mind.boost && c.fuel > 0;
  drive.power = wantsPower(game, c, mind, ground, bold, random);
  return drive;
}

/** 1 for new drivers, fading to 0 at the default challenge. */
const gentleness = (game: Game) =>
  clamp((0.5 - challengeOf(game.config)) / 0.3, 0, 1);

/**
 * After each hit a new driver gets a breather: the rivals busy themselves elsewhere. It
 * gets shorter from 35 s and is gone at 50 s, so that rounds come to an end.
 */
const BREATHER_SECONDS = 5;
const breather = (game: Game) =>
  game.time - stateOf(game).playerHurtAt <
  BREATHER_SECONDS * gentleness(game) * clamp((50 - game.time) / 15, 0, 1);

/** How many rivals may go for the player at the same time. */
function playerCap(game: Game) {
  const challenge = challengeOf(game.config);
  // A new driver gets one hello first and peace until the first charge.
  if (breather(game) || (game.time < CHARGE_SECONDS && challenge < 0.75))
    return 0;
  if (weary(game) === 1) return 4;
  if (gentleness(game) === 1) return 1;
  return (challenge < 0.75 ? 1 : 2) + Math.round(finale(game) * 2);
}

/** How many other rivals are after a car. */
function huntersOf(game: Game, id: number, except: Car) {
  let hunters = 0;
  for (const o of game.cars)
    if (
      o.id !== except.id &&
      o.id !== 0 &&
      works(o) &&
      stateOf(game).cars[o.id].mind.target === id
    )
      hunters++;
  return hunters;
}

function chooseTarget(
  game: Game,
  c: Car,
  mind: Mind,
  skill: number,
  random: () => number,
) {
  const current = game.cars[mind.target];
  if (
    current &&
    works(current) &&
    current.ghost <= 0 &&
    game.time < mind.targetUntil &&
    !(
      current.id === 0 &&
      gentleness(game) > 0 &&
      huntersOf(game, 0, c) >= playerCap(game)
    )
  )
    return;
  const { nav } = groundOf(game).next;
  let best = -1,
    bestScore = Infinity;
  for (const e of game.cars) {
    if (!works(e) || e.team === c.team || e.ghost > 0) continue;
    const hunters = huntersOf(game, e.id, c);
    const tail = facing(e.a, e.x - c.x, e.z - c.z);
    let score =
      roadLength(nav, c.x, c.z, e.x, e.z) +
      hunters * 7 -
      // Open tails invite, armoured noses put off.
      tail * lerp(8, 16, skill) +
      (mind.wary === e.id && game.time < mind.waryUntil && !finale(game)
        ? 25
        : 0) +
      random() * 10 +
      Math.abs(wrap(headingTo(e.x - c.x, e.z - c.z) - c.a)) * 3;
    if (e.id === 0) {
      if (hunters >= playerCap(game)) score += 500;
      // Nobody is left out for long.
      else if (hunters === 0)
        score -= clamp(game.time - stateOf(game).playerTouched - 6, 0, 14);
    }
    if (score < bestScore) {
      bestScore = score;
      best = e.id;
    }
  }
  // For a new driver, too many is too many: the others drive laps until it is their turn.
  if (best === 0 && bestScore > 300 && gentleness(game) > 0) best = -1;
  mind.target = best;
  mind.targetUntil = game.time + 2.5 + random() * 3;
}

/** Seconds until a car can be with another one. Turning round costs time as well. */
function arrival(game: Game, c: Car, target: Car): number {
  const time = meetingTime(game, c, target);
  const turn = Math.abs(wrap(headingTo(seen.x - c.x, seen.z - c.z) - c.a));
  return time + turn / TURN.normal;
}

/**
 * The two rivals that can be there first come to say hello. The first bump settles it, and
 * the other one drives on.
 */
function greets(game: Game, c: Car): boolean {
  const player = game.cars[0];
  if (c.team === player.team || !works(player)) return false;
  if (stateOf(game).playerTouched > 0) return false;
  const { cars } = stateOf(game);
  const greeting = (e: Car) => cars[e.id].mind.plan === "meet";
  const mine = arrival(game, c, player);
  // Nobody sets off too early. Whoever is on its way stays on its way.
  if (!greeting(c) && game.time + mine < HELLO) return false;
  let sooner = 0;
  for (const e of game.cars)
    if (
      e.id !== c.id &&
      e.team !== player.team &&
      works(e) &&
      arrival(game, e, player) - (greeting(e) ? 1.5 : 0) <
        mine - (greeting(c) ? 1.5 : 0)
    )
      sooner++;
  return sooner < 2;
}

/** 1 just after the player hurt a rival, fading to 0 within half a minute. */
const playerAims = (game: Game) =>
  clamp((30 - (game.time - stateOf(game).playerHitAt)) / 15, 0, 1);

/**
 * How likely a bot is to run instead of attack. Two attackers only bounce nose to nose, so
 * late in a round the weaker car runs and its tail is a fair target. In a duel with the
 * player the bot takes turns: it runs, then it comes back.
 */
function runChance(
  game: Game,
  c: Car,
  target: Car,
  mind: Mind,
  skill: number,
  duel: boolean,
): number {
  const weaker = c.hp < target.hp || (c.hp === target.hp && c.id < target.id);
  if (target.id !== 0) return weaker ? urgency(game) * (duel ? 0.95 : 0.3) : 0;
  const brave = 1 - weary(game);
  if (!duel) return weaker ? urgency(game) * 0.6 * playerAims(game) * brave : 0;
  const ran = mind.plan === "roam" || mind.plan === "tease";
  return (ran ? 0.3 : lerp(0.95, 0.65, skill)) * lerp(0.4, 1, brave);
}

function choosePlan(
  game: Game,
  c: Car,
  mind: Mind,
  skill: number,
  bold: number,
  random: () => number,
) {
  const now = game.time;
  if (now < LAP + mind.phase * 1.5) {
    if (greets(game, c)) mind.plan = "meet";
    return;
  }
  if (mind.plan === "peel" && now < mind.planUntil) return;
  // Two equal cars can circle each other forever. One drives off and comes back.
  let left = 0;
  for (const e of game.cars) if (works(e)) left++;
  const duel = left === 2;
  if (
    weary(game) < 1 &&
    now - mind.chaseFrom > (duel ? 7 : 9) + mind.phase * 5
  ) {
    mind.plan = "break";
    mind.planUntil = now + 1.4 + random() * 1.4;
    mind.chaseFrom = mind.planUntil;
    return;
  }
  if (now < MEETING && greets(game, c)) {
    mind.plan = "meet";
    mind.target = 0;
    return;
  }
  if (
    now < mind.planUntil &&
    (mind.plan !== "meet" || now > MEETING) &&
    mind.plan !== "lap"
  )
    return;
  const target = game.cars[mind.target];
  if (left <= 3 && target?.id === 0 && random() < weary(game)) {
    // Across an armoured nose, else straight at the open side. No more running away.
    const armoured = facing(target.a, c.x - target.x, c.z - target.z) > 0.3;
    mind.plan = armoured ? "meet" : "hunt";
    mind.planUntil = now + 0.5;
    return;
  }
  // Imperfect drivers lose the thread and wander off, tail to the world.
  const wander = lerp(0.35, 0.12, bold) * (1 - urgency(game));
  mind.side = random() < 0.5 ? 1 : -1;
  if (!target || random() < wander) {
    mind.plan = "roam";
    mind.chaseFrom = now;
    mind.planUntil = now + 1.5 + random() * 2.5;
    return;
  }
  // Gentle rivals show the player their tail now and then: that is where it hurts most.
  if (
    target.id === 0 &&
    !duel &&
    random() < (0.35 - skill) * (1 - weary(game))
  ) {
    mind.plan = "tease";
    mind.planUntil = now + 2.5 + random() * 2;
    return;
  }
  if (random() < runChance(game, c, target, mind, skill, duel)) {
    mind.plan =
      target.id === 0 && random() < 0.9 - 0.5 * playerAims(game)
        ? "tease"
        : "roam";
    mind.planUntil = now + 4 + random() * 3;
    mind.chaseFrom = mind.planUntil;
    return;
  }
  const noseToNose = facing(target.a, c.x - target.x, c.z - target.z) > 0.3;
  mind.plan = noseToNose && random() < lerp(0.25, 0.9, bold) ? "flank" : "hunt";
  mind.planUntil = now + 2 + random() * 2.5;
}

/** Before the first charge and in a breather nobody rams a new driver by accident on the way to somebody else. */
function givesWay(game: Game, c: Car): boolean {
  const player = game.cars[0];
  return (
    (breather(game) ||
      game.time < HELLO - 1 ||
      (game.time < CHARGE_SECONDS && challengeOf(game.config) < 0.75)) &&
    c.team !== player.team &&
    works(player) &&
    distance(c, player) < 10 &&
    facing(c.a, player.x - c.x, player.z - c.z) > 0.3
  );
}

const seen = { x: 0, z: 0 };
/** Where a car will be soon, given that everybody follows the open road. */
function after(game: Game, e: Car, seconds: number) {
  const future = foresee(game, e, groundOf(game));
  const t = clamp(seconds / BEAT, 0, BEATS),
    k = Math.min(BEATS - 1, Math.floor(t)),
    part = t - k;
  const ax = k ? future[k * 2 - 2] : e.x,
    az = k ? future[k * 2 - 1] : e.z;
  seen.x = ax + (future[k * 2] - ax) * part;
  seen.z = az + (future[k * 2 + 1] - az) * part;
  return seen;
}

/** Seconds until a car can meet another one, if both keep going. The place is left in `seen`. */
function meetingTime(game: Game, c: Car, target: Car): number {
  const { nav } = groundOf(game).next;
  // A pit or a wall in between makes every road longer.
  const detour =
    roadLength(nav, c.x, c.z, target.x, target.z) /
    Math.max(1, distance(c, target));
  let time = 0.25;
  for (; time < 6; time += 0.25) {
    after(game, target, time);
    const d = Math.hypot(seen.x - c.x, seen.z - c.z) * detour;
    if (d <= time * SPEED.normal) break;
  }
  return time;
}

/** Picks a place to drive to. A car that starts or roams likes to go on straight ahead. */
function pickTrip(
  c: Car,
  mind: Mind,
  { next: { nav } }: Ground,
  random: () => number,
) {
  const ahead = mind.plan === "break" ? 8 : 25;
  let most = -Infinity;
  mind.trip = { x: c.x, z: c.z };
  for (let k = 0; k < 7; k++) {
    const knot = nav.knots[Math.floor(random() * nav.knots.length)],
      x = knotX(nav, knot),
      z = knotZ(nav, knot);
    const d = Math.hypot(x - c.x, z - c.z);
    const score =
      facing(c.a, x - c.x, z - c.z) * ahead -
      Math.abs(d - 38) -
      nav.cost[knot] * 10;
    if (score > most) {
      most = score;
      mind.trip.x = x;
      mind.trip.z = z;
    }
  }
}

/** Turns the plan into a point to steer to. */
function aim(
  game: Game,
  c: Car,
  mind: Mind,
  ground: Ground,
  skill: number,
  random: () => number,
) {
  const target = game.cars[mind.target];
  const { grid, next } = ground;
  let x: number, z: number;
  const roams =
    !target ||
    mind.plan === "lap" ||
    mind.plan === "roam" ||
    mind.plan === "break";
  if (mind.plan === "peel") {
    x = c.x + Math.sin(c.a + mind.side * 1.1) * 12;
    z = c.z - Math.cos(c.a + mind.side * 1.1) * 12;
  } else if (roams) {
    if (!mind.trip || Math.hypot(mind.trip.x - c.x, mind.trip.z - c.z) < 9)
      pickTrip(c, mind, ground, random);
    ({ x, z } = mind.trip!);
  } else {
    const d = distance(c, target);
    const fx = Math.sin(target.a),
      fz = -Math.cos(target.a);
    const nose = facing(target.a, c.x - target.x, c.z - target.z);
    if (mind.plan === "tease") {
      // Drive along just ahead of the player, tail first.
      // Weaving costs it ground, so a chaser at normal speed catches up.
      const ahead = after(game, target, 0.5);
      const weave = Math.sin(game.time * 3.2 + mind.phase * 6) * 6;
      x = ahead.x + fx * 14 - fz * weave;
      z = ahead.z + fz * 14 + fx * weave;
    } else if (mind.plan === "meet") {
      // Cross just in front of the player, so either car can make the bump. All cars are
      // equally fast, so it has to cut the corner: whoever follows never arrives.
      // A far guess is a poor guess: it looks less far ahead than it could.
      const lead = Math.min(meetingTime(game, c, target), d / 16);
      const spot = after(game, target, lead);
      x = spot.x + (lead < 1 ? fx * 3 : 0);
      z = spot.z + (lead < 1 ? fz * 3 : 0);
    } else if (mind.plan === "flank" && nose > 0 && d > 5 && d < 30) {
      // Swing wide of the armoured nose, then come at the side.
      const wide = lerp(4, 5, skill);
      x = target.x + target.vx * 0.3 - fz * mind.side * wide - fx * 3;
      z = target.z + target.vz * 0.3 + fx * mind.side * wide - fz * 3;
    } else {
      const ahead = after(
        game,
        target,
        clamp(d / 11, 0, 2) * lerp(0.5, 1, skill),
      );
      x = ahead.x - fx;
      z = ahead.z - fz;
    }
  }
  if (!roams) mind.trip = null;
  if (mind.plan !== "meet" && givesWay(game, c)) {
    const player = game.cars[0];
    x = c.x * 2 - player.x;
    z = c.z * 2 - player.z;
  }
  // Off the floor or inside a solid: the nearest good place instead.
  const lack = 4 - blend(grid, next.free, x, z);
  if (lack > 0) {
    const way = towardRoom(grid, next.free, x, z);
    x += way.x * Math.min(lack, 14);
    z += way.z * Math.min(lack, 14);
  }
  const way = route(next.nav, c.x, c.z, x, z);
  mind.straight = way.straight;
  // Aiming mistakes turn the whole line of attack. Nobody misses a bridge that badly.
  const dx = way.x - c.x,
    dz = way.z - c.z,
    slip = mind.slip * (way.straight ? (mind.plan === "meet" ? 0.1 : 1) : 0.25),
    sin = Math.sin(slip),
    cos = Math.cos(slip);
  mind.goal.x = c.x + dx * cos - dz * sin;
  mind.goal.z = c.z + dx * sin + dz * cos;
}

const TRIES = [0, -0.5, 0.5, -1, 1];
/** Looks along the road. If the plan leaves the floor, takes the safest turn instead. */
function watchEdges(
  game: Game,
  c: Car,
  mind: Mind,
  { grid, next }: Ground,
  skill: number,
) {
  // A tired rival has eyes for the player only. Sooner or later it misses the edge.
  if (game.time > BLIND_AFTER && mind.target === 0) {
    mind.rescue = null;
    return;
  }
  mind.rescue = null;
  if (c.hp <= 0 || c.air) return;
  // A shove takes a moment to understand. This is when a bumper car goes over the rim.
  const { shovedAt } = stateOf(game).cars[c.id];
  const daze = lerp(0.9, 0.35, skill) + urgency(game) * 0.5;
  if (game.time - shovedAt < daze) return;
  // Between barriers a mistake costs little, but nobody likes to hit a wall.
  const { walls } = game.config;
  const margin = walls ? 1 : lerp(1.2, 2, skill);
  const risk = (
    steer: number,
    boosting: boolean,
    goal?: { x: number; z: number },
  ) =>
    edgeRisk(
      game,
      c,
      grid,
      next.free,
      margin,
      steer,
      boosting,
      walls ? 0.9 : 1.4,
      goal,
    );
  // Plenty of room all around: nothing to watch.
  if (blend(grid, next.free, c.x, c.z) > (mind.boost ? 32 : 20)) return;
  if (mind.boost && risk(0, true, mind.goal) > 0) mind.boost = false;
  if (risk(0, mind.boost, mind.goal) === 0) return;
  let least = Infinity;
  const attempt = (steer: number) => {
    const bad = risk(steer, false);
    if (bad < least) {
      least = bad;
      mind.rescue = steer;
    }
  };
  attempt(clamp(openWay(grid, next.free, c.x, c.z, c.a) * 1.5, -1, 1));
  for (const steer of TRIES) if (least > 0) attempt(steer);
}

function wantsTurbo(
  game: Game,
  c: Car,
  mind: Mind,
  bold: number,
  random: () => number,
): boolean {
  const target = game.cars[mind.target];
  if (target && mind.plan === "meet" && c.fuel > 0 && random() < weary(game))
    return (
      distance(c, target) > 5 &&
      facing(c.a, mind.goal.x - c.x, mind.goal.z - c.z) > 0.9
    );
  if (!target || c.fuel <= 0 || (mind.plan !== "hunt" && mind.plan !== "flank"))
    return false;
  const d = distance(c, target);
  const dx = target.x - c.x,
    dz = target.z - c.z;
  // Lined up with the point it aims for, which leads a moving rival.
  const lined =
    facing(c.a, mind.goal.x - c.x, mind.goal.z - c.z) > lerp(0.96, 0.9, bold) &&
    facing(c.a, dx, dz) > 0.6;
  // Charging an armoured nose only bounces. A sharp driver saves the fuel.
  const open = facing(target.a, -dx, -dz) < 0.5 || bold < 0.3;
  if (!lined || !open || !mind.straight || d < 3.5 || d > 36) return false;
  return mind.boost || random() < lerp(0.2, 0.9, bold);
}

function wantsPower(
  game: Game,
  c: Car,
  mind: Mind,
  ground: Ground,
  bold: number,
  random: () => number,
): boolean {
  // Tired drivers forget about protection, so the end is near.
  if (
    weary(game) > 0.5 &&
    (c.power === "repair" || c.power === "shield" || c.power === "ghost")
  )
    return false;
  const now = game.time;
  if (!c.power) {
    mind.heldSince = -1;
    mind.pressAt = 0;
    return false;
  }
  if (mind.heldSince < 0) mind.heldSince = now;
  if (mind.pressAt > 0) {
    if (now < mind.pressAt) return false;
    mind.pressAt = 0;
    // A slow finger can miss the moment. Do not waste a freeze on empty air.
    return c.power !== "freeze" || !!freezeTarget(game, c);
  }
  // Nobody fires the instant the squares fill.
  if (now - mind.heldSince < lerp(2.5, 0.6, bold) + mind.phase) return false;
  if (goodMoment(game, c, ground, bold))
    mind.pressAt = now + lerp(0.5, 0.05, bold) * (0.5 + random());
  return false;
}

function goodMoment(game: Game, c: Car, ground: Ground, bold: number) {
  if (c.power === "repair")
    return c.hp <= 65 - 25 * urgency(game) - 30 * finale(game);
  let nearest = 99,
    threat = false,
    edge = false;
  for (const e of game.cars) {
    if (!works(e) || e.team === c.team || e.ghost > 0) continue;
    const d = distance(c, e);
    nearest = Math.min(nearest, d);
    if (d < 10 && rammedPanel(c, e) && facing(e.a, c.x - e.x, c.z - e.z) > 0.8)
      threat = true;
    if (d < 12 && blend(ground.grid, ground.next.edge, e.x, e.z) < 8)
      edge = true;
  }
  switch (c.power) {
    case "shield":
      return threat || (bold < 0.3 && nearest < 8);
    case "shockwave":
      return (
        threat || (nearest < 12 && (edge || game.config.walls || bold < 0.3))
      );
    case "ghost":
      return threat && (c.hp <= 60 || bold < 0.3);
    case "magnet":
      return nearest < 14 && !threat;
    default: {
      const target = freezeTarget(game, c);
      return !!target && target.hp > 0 && distance(c, target) < 20;
    }
  }
}
