import test from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  edgeAfter,
  edgeAt,
  floorState,
  getStage,
  heightAt,
  outlinesAfter,
  slopeAt,
  startsOf,
  step,
  timeLeft,
  type Car,
  type Config,
  type Game,
  type GameEvent,
  type Input,
  type Power,
} from "../src/game.ts";
import { createRandom, headingTo } from "../src/sim/maths.ts";
import { rollPower } from "../src/sim/powers.ts";
import { LAST_RUSH, ROUND_LIMIT } from "../src/sim/rules.ts";
import { stateOf } from "../src/sim/state.ts";

const ARENAS = [
  "lava",
  "ice",
  "crumble",
  "solar",
  "glacier",
  "meteor",
  "reactor",
  "comet",
  "eclipse",
  "core",
  "frost",
  "void",
] as const;
const idle: Input = { steer: 0, turbo: false, tap: false, power: false };
function advance(g: Game, ticks: number, input = idle) {
  for (let i = 0; i < ticks; i++) step(g, input);
}
/** The middle of an open, level part of Crumble Zone. Duels are laid out around it. */
const O = { x: -25, z: -32 };
/** Puts a car somewhere, measured from there. */
function put(c: Car, what: Partial<Car>) {
  Object.assign(c, what);
  if (what.x !== undefined) c.x += O.x;
  if (what.z !== undefined) c.z += O.z;
}
function pair(): Game {
  const g = createGame({ arena: "crumble", walls: true, teams: false });
  for (const c of g.cars) {
    c.fallen = c.id > 1;
    c.freeze = 1000;
    c.y = 0;
  }
  put(g.cars[0]!, { x: 0, z: 0, a: 0 });
  put(g.cars[1]!, { x: 17, z: 0, a: Math.PI });
  return g;
}
/** All places on a grid over the stage. */
function* places(arena: Config["arena"]) {
  const { grid: q } = getStage(arena);
  for (let i = 0; i < q.edge.length; i++)
    yield [
      q.x0 + (i % q.nx) * q.step,
      q.z0 + Math.floor(i / q.nx) * q.step,
      i,
    ] as const;
}
test("spawn contract, independent config, working-car team counts", () => {
  const config = { arena: "lava" as const, walls: false, teams: true };
  const g = createGame(config);
  assert.equal(g.cars.length, 8);
  assert.deepEqual(
    g.cars.map((c) => c.team),
    [0, 0, 0, 0, 1, 1, 1, 1],
  );
  assert.equal(g.cars[0]!.fuel, 0);
  assert.equal(g.cars[0]!.power, null);
  config.walls = true;
  assert.equal(g.config.walls, false);
  for (const c of g.cars.slice(4)) c.hp = 0;
  step(g, idle);
  assert.equal(g.winner, 0);
});
test("charge arrives at exactly fourteen seconds; top-ups preserve occupied power", () => {
  const g = pair();
  advance(g, 839);
  assert.equal(g.cars[0]!.power, null);
  step(g, idle);
  assert.equal(g.cars[0]!.fuel, 20);
  assert.ok(g.cars[0]!.power);
  assert.equal(g.events.filter((e) => e.kind === "charge").length, 2);
  const held = g.cars[0]!.power;
  g.cars[0]!.fuel = 3;
  advance(g, 840);
  assert.equal(g.cars[0]!.power, held);
  assert.equal(g.cars[0]!.fuel, 20);
  step(g, idle);
  assert.equal(g.events.length, 0);
});
test("turbo tap spends one second; hold consumes fuel in real time", () => {
  const g = pair(),
    c = g.cars[0]!;
  c.freeze = 0;
  c.fuel = 20;
  step(g, { ...idle, tap: true });
  advance(g, 59);
  assert.ok(Math.abs(c.fuel - 19) < 1e-8);
  advance(g, 30);
  assert.ok(Math.abs(c.fuel - 19) < 1e-8);
  advance(g, 120, { ...idle, turbo: true });
  assert.ok(Math.abs(c.fuel - 17) < 1e-8);
  assert.ok(c.boosting);
});
test("armored front cones protect noses; rams damage only sides and rear", () => {
  const cases = [
    { name: "head-on", x: 0, z: -2.8, a: Math.PI, hp: 100, other: 100 },
    { name: "ram-side", x: 2.8, z: 0, a: -Math.PI / 2, hp: 75, other: 100 },
    { name: "ram-rear", x: 0, z: 2.8, a: 0, hp: 60, other: 100 },
    { name: "side-graze", x: 2.8, z: 0, a: 0, hp: 100, other: 100 },
    { name: "rear-graze", x: 0, z: 2.8, a: Math.PI, hp: 100, other: 100 },
    { name: "player-ram", x: 0, z: -2.8, a: 0, hp: 100, other: 60 },
  ];
  for (const c of cases)
    for (const speed of [0, 6, 25]) {
      const g = pair(),
        victim = g.cars[0]!,
        source = g.cars[1]!;
      put(source, {
        x: c.x,
        z: c.z,
        a: c.a,
        vx: c.x === 0 ? speed : 0,
        vz: c.x === 0 ? 0 : speed,
      });
      step(g, idle);
      assert.equal(victim.hp, c.hp, c.name);
      assert.equal(source.hp, c.other, c.name);
      if (victim.hp < 100)
        assert.equal(
          g.events.find((e) => e.id === 0 && e.kind === "hit")?.sourceId,
          source.id,
        );
    }
  for (const [degrees, hp] of [
    [59, 100],
    [61, 75],
  ]) {
    const g = pair();
    g.cars[0]!.a = (degrees! * Math.PI) / 180;
    put(g.cars[1]!, { x: 0, z: -2.8, a: Math.PI });
    step(g, idle);
    assert.equal(g.cars[0]!.hp, hp);
  }
});
test("one damage event per contact, then damage after separation", () => {
  const g = pair(),
    a = g.cars[0]!,
    b = g.cars[1]!;
  put(b, { x: 2.8, z: 0, a: -Math.PI / 2 });
  step(g, idle);
  const hp = a.hp;
  for (let i = 0; i < 10; i++) {
    put(a, { x: 0, z: 0 });
    put(b, { x: 2.8, z: 0 });
    step(g, idle);
  }
  assert.equal(a.hp, hp);
  put(b, { x: 15 });
  step(g, idle);
  put(a, { x: 0, z: 0 });
  put(b, { x: 2.8, z: 0, a: -Math.PI / 2 });
  step(g, idle);
  assert.equal(a.hp, hp - 25);
});
test("friendly contact shoves without damage; shield and ghost block hits", () => {
  for (const mode of ["team", "shield", "ghost"]) {
    const g = pair(),
      a = g.cars[0]!,
      b = g.cars[1]!;
    put(b, { x: 2.8, a: -Math.PI / 2 });
    if (mode === "team") b.team = a.team;
    if (mode === "shield") a.shield = 4;
    if (mode === "ghost") a.ghost = 4;
    step(g, idle);
    assert.equal(a.hp, 100);
    if (mode === "ghost") assert.equal(b.hp, 100);
    else assert.ok(Math.hypot(a.vx, a.vz) > 0);
  }
});
test("armored head-ons bounce firmly apart without damage, and no survivors is a draw", () => {
  const g = pair(),
    a = g.cars[0]!,
    b = g.cars[1]!;
  a.hp = 40;
  b.hp = 40;
  put(b, { x: 0, z: -2.8, a: Math.PI });
  step(g, idle);
  assert.equal(a.hp, 40);
  assert.equal(b.hp, 40);
  assert.equal(g.winner, null);
  assert.ok(a.vz > 6 && b.vz < -6);
  assert.equal(g.events.filter((e) => e.kind === "hit").length, 0);
  a.fallen = true;
  b.fallen = true;
  step(g, idle);
  assert.equal(g.winner, -1);
});
test("wrecks retain steering and utility, deal half damage, and cannot repair or turbo", () => {
  const g = pair(),
    a = g.cars[0]!,
    b = g.cars[1]!;
  // A third working opponent keeps the round alive after the utility wreck acts.
  g.cars[2]!.fallen = false;
  put(g.cars[2]!, { x: -15, z: 0 });
  a.hp = 0;
  a.freeze = 0;
  a.fuel = 20;
  a.power = "repair";
  put(b, { x: 2.8, a: 0 });
  a.a = Math.PI / 2;
  step(g, { steer: 1, turbo: true, tap: true, power: true });
  assert.equal(b.hp, 87.5);
  assert.equal(a.hp, 0);
  assert.equal(a.fuel, 0);
  assert.equal(a.power, null);
  assert.equal(a.boosting, false);
  assert.ok(a.a > 0);
  a.power = "shield";
  step(g, { ...idle, power: true });
  assert.equal(a.shield, 7);
  advance(g, 838);
  assert.notEqual(a.power, "repair");
});
test("each power has its intended effect and is consumed once", () => {
  for (const power of [
    "shield",
    "ghost",
    "repair",
    "magnet",
    "shockwave",
    "freeze",
  ] as Power[]) {
    const g = pair(),
      a = g.cars[0]!,
      b = g.cars[1]!;
    a.hp = 50;
    a.power = power;
    put(b, { x: 0, z: -10 });
    step(g, { ...idle, power: true });
    assert.equal(a.power, null);
    assert.equal(g.events.filter((e) => e.kind === "power").length, 1);
    if (power === "repair") assert.equal(a.hp, 85);
    if (power === "shield") assert.equal(a.shield, 7);
    if (power === "ghost") assert.equal(a.ghost, 5);
    if (power === "freeze") assert.ok(b.freeze <= 2.6 && b.freeze > 2.5);
    if (power === "magnet") {
      assert.ok(b.vz > 0);
      assert.equal(a.magnet, 5);
    }
    if (power === "shockwave") assert.ok(b.vz < 0);
  }
});
test("freeze targets the nearest visible rival in front", () => {
  const g = pair(),
    a = g.cars[0]!,
    b = g.cars[1]!,
    back = g.cars[2]!;
  back.fallen = false;
  put(back, { x: 0, z: 5 });
  back.freeze = 0;
  put(b, { x: 0, z: -9 });
  b.freeze = 0;
  a.power = "freeze";
  step(g, { ...idle, power: true });
  assert.ok(b.freeze > 2.5);
  assert.equal(back.freeze, 0);
});
test("open edges and pits drop cars, ghosts as well; barriers hold them, and heights are kept", () => {
  for (const arena of ARENAS)
    for (const walls of [true, false])
      for (const { kind, points } of getStage(arena).outlines)
        for (let i = 0; i < points.length; i += 9) {
          const g = createGame({ arena, walls, teams: false, seed: 1 });
          for (const c of g.cars) c.fallen = c.id > 1;
          g.cars[1]!.ghost = 99;
          const [x, z] = points[i]!,
            [nx, nz] = points[(i + 1) % points.length]!,
            l = Math.hypot(nx - x, nz - z);
          // The floor is on the left. This place is a metre and a half to the right.
          const c = g.cars[0]!;
          Object.assign(c, { ghost: 5, freeze: 5 });
          c.x = x - ((nz - z) / l) * 1.5;
          c.z = z + ((nx - x) / l) * 1.5;
          if (edgeAt(g, c.x, c.z) > -1) continue;
          step(g, idle);
          assert.equal(c.fallen, !walls, `${arena} ${kind} ${i}`);
          if (walls) assert.ok(edgeAt(g, c.x, c.z) > 1.2, `${arena} ${i}`);
        }
});
test("each collapse is announced and then takes its part. Wreck It keeps the whole floor", () => {
  for (const arena of ARENAS) {
    const { collapse } = getStage(arena);
    if (!collapse) continue;
    // Nothing is announced before the round is well under way, and there is time to leave.
    assert.ok(collapse.start - collapse.warning >= 18, arena);
    assert.ok(collapse.interval > collapse.warning + 5, arena);
    assert.ok(collapse.warning >= 5);
    for (const walls of [false, true]) {
      const g = createGame({ arena, teams: true, walls, seed: 1 });
      const [x, z] = [...places(arena)].find(
        ([x, z]) =>
          edgeAt(g, x, z) > 4 && edgeAfter(getStage(arena), 1, x, z) < -4,
      )!;
      for (const c of g.cars) c.freeze = 99;
      Object.assign(g.cars[0]!, { x, z, y: heightAt(getStage(arena), x, z) });
      g.time = collapse.start - 0.1;
      assert.equal(floorState(g).warning, walls ? 0 : 1);
      step(g, idle);
      assert.equal(g.cars[0]!.fallen, false);
      advance(g, 12);
      assert.equal(g.cars[0]!.fallen, !walls);
      assert.equal(floorState(g).fallen, walls ? 0 : 1);
    }
  }
});
/** Drives with a loose wheel and reports who fell without being touched. */
function untouchedFalls(g: Game, seconds: number): number[] {
  const touched = new Set<number>(),
    fell: number[] = [];
  while (g.time < seconds && g.winner === null) {
    step(g, idle);
    for (const a of g.cars)
      for (const b of g.cars)
        if (
          a.id < b.id &&
          !a.fallen &&
          !b.fallen &&
          Math.hypot(a.x - b.x, a.z - b.z) < 3.3
        )
          touched.add(a.id).add(b.id);
    for (const e of g.events)
      if (e.kind === "power" && e.power !== "repair")
        for (const c of g.cars) touched.add(c.id);
      else if (e.kind === "fall" && !touched.has(e.id)) fell.push(e.id);
  }
  return fell;
}
test("the start is forgiving on every arena: a loose wheel is safe, no bot drops by itself", () => {
  for (const arena of ARENAS)
    for (const teams of [true, false])
      for (let seed = 0; seed < 3; seed++) {
        const g = createGame({ arena, walls: false, teams, seed });
        assert.deepEqual(untouchedFalls(g, 14.1), [], `${arena} seed ${seed}`);
      }
  // Alone on the floor the player gets the first charge without touching the wheel.
  for (const arena of ARENAS) {
    const g = createGame({ arena, walls: false, teams: false, seed: 5 });
    for (const c of g.cars) c.fallen = c.id > 1;
    g.cars[1]!.ghost = 1000;
    advance(g, 14 * 60);
    assert.equal(g.cars[0]!.fallen, false, arena);
    assert.ok(g.cars[0]!.power, arena);
  }
});
// A deliberately simple external driver exercises the same public input API as the UI.
function autoDrive(g: Game): Input {
  const c = g.cars[0]!;
  const targets = g.cars.filter(
    (e) => e.team !== c.team && !e.fallen && e.hp > 0 && e.ghost <= 0,
  );
  targets.sort(
    (a, b) =>
      Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z),
  );
  const target = targets[0];
  const want = target
    ? Math.atan2(
        target.x + target.vx * 0.3 - c.x,
        -(target.z + target.vz * 0.3 - c.z),
      )
    : c.a;
  // The way closest to the rival that has floor for the next 14 m.
  let error = 0,
    best = Infinity;
  for (let k = -8; k <= 8; k++) {
    const a = c.a + (k * Math.PI) / 9;
    let bad = 0;
    for (const far of [5, 9, 14])
      bad += Math.max(
        0,
        5 - edgeAt(g, c.x + Math.sin(a) * far, c.z - Math.cos(a) * far),
      );
    const off = Math.atan2(Math.sin(want - a), Math.cos(want - a));
    const score = bad * 2 + Math.abs(off) + Math.abs(k) * 0.02;
    if (score < best) {
      best = score;
      error = (k * Math.PI) / 9;
      if (bad === 0 && Math.abs(off) < 0.25) error += off;
    }
  }
  return {
    steer: Math.max(-1, Math.min(1, error * 1.7)),
    turbo: Math.abs(error) < 0.2 && edgeAt(g, c.x, c.z) > 8,
    tap: false,
    power: c.power === "repair" ? c.hp < 80 : true,
  };
}

test("rounds finish in good time in all 48 configurations, and driving beats waiting", () => {
  const lengths: number[] = [];
  const wins = { idle: 0, driven: 0 };
  for (const [a, arena] of ARENAS.entries())
    for (const walls of [false, true])
      for (const teams of [false, true])
        for (const driven of [false, true]) {
          const seed = a * 7 + (walls ? 100 : 0) + (teams ? 200 : 0);
          // The three challenges take turns.
          const challenge = (a % 3) / 2;
          const g = createGame({ arena, walls, teams, seed, challenge });
          while (g.winner === null && g.time < 240)
            step(g, driven ? autoDrive(g) : idle);
          const name = `${arena}, walls=${walls}, teams=${teams}, driven=${driven}`;
          assert.notEqual(g.winner, null, name);
          lengths.push(g.time);
          if (g.winner === 0) wins[driven ? "driven" : "idle"]++;
          for (const c of g.cars) {
            assert.ok(
              [c.x, c.z, c.a, c.vx, c.vz, c.fuel].every(Number.isFinite),
            );
            assert.ok(c.hp >= 0 && c.hp <= 100);
            assert.ok(c.fuel >= 0 && c.fuel <= 20);
          }
        }
  lengths.sort((a, b) => a - b);
  const median = lengths[lengths.length >> 1]!;
  assert.ok(median > 45 && median < 90, `median ${median}`);
  assert.ok(lengths.filter((t) => t > 150).length <= 3);
  assert.ok(wins.driven > wins.idle + 5, JSON.stringify(wins));
});

test("every start is on the floor, has room, and both teams use both ends", () => {
  for (const arena of ARENAS) {
    const ends = new Set<string>();
    for (let seed = 0; seed < 12; seed++) {
      const g = createGame({
        arena,
        teams: true,
        walls: true,
        vehicle: 7,
        seed,
      });
      assert.equal(g.config.vehicle, 7);
      for (const c of g.cars) {
        assert.ok(edgeAt(g, c.x, c.z) > 4, `${arena} ${c.id}`);
        assert.equal(c.y, heightAt(getStage(arena), c.x, c.z));
        // One end of the list of starts belongs to each team.
        const near = startsOf(arena).findIndex(
          (s) => Math.hypot(s.x - c.x, s.z - c.z) < 1,
        );
        ends.add(`${c.team} ${near < 4}`);
      }
    }
    assert.equal(ends.size, 4, arena);
  }
});

test("wreck crawl is much slower than normal forward drive and turbo", () => {
  const speeds: number[] = [];
  for (const mode of ["wreck", "normal", "turbo"]) {
    const g = pair(),
      c = g.cars[0]!;
    g.cars[2]!.fallen = false;
    put(g.cars[2]!, { x: -15, z: 0 });
    put(c, { x: 0, z: 14, a: 0 });
    c.freeze = 0;
    c.hp = mode === "wreck" ? 0 : 100;
    c.fuel = 20;
    advance(g, 90, { ...idle, turbo: mode === "turbo" });
    speeds.push(Math.hypot(c.vx, c.vz));
  }
  assert.ok(speeds[0]! < 1.8);
  assert.ok(speeds[1]! > 10 && speeds[1]! < 12.1);
  assert.ok(speeds[2]! > 17);
  assert.ok(speeds[1]! > speeds[0]! * 6);
});

test("a clean ram shoves the exposed victim harder than the armored attacker", () => {
  const g = pair(),
    victim = g.cars[0]!,
    attacker = g.cars[1]!;
  put(attacker, { x: 2.8, z: 0, a: -Math.PI / 2 });
  step(g, idle);
  assert.equal(victim.hp, 75);
  assert.equal(attacker.hp, 100);
  assert.ok(Math.abs(victim.vx) > Math.abs(attacker.vx) * 3);
});

test("a bot can finish a passive car pinned at a wall by striking its exposed rear", () => {
  const g = createGame({
    arena: "crumble",
    walls: true,
    teams: false,
    seed: 1,
  });
  for (const c of g.cars) c.fallen = c.id > 1;
  g.cars[0]!.freeze = 1000;
  put(g.cars[0]!, { x: 0, z: -18, a: 0, y: 0 });
  put(g.cars[1]!, { x: 0, z: -4, a: 0, y: 0 });
  g.time = 60;
  while (g.time < 90 && g.winner === null) step(g, idle);
  assert.equal(g.winner, 1);
  assert.equal(g.cars[0]!.hp, 0);
});

const only = (g: Game, kind: GameEvent["kind"]) =>
  g.events.filter((e) => e.kind === kind);
/** Puts car 1 against the right side of car 0, nose first. */
function sideRam(g: Game, speed = 0) {
  put(g.cars[0]!, { x: 0, z: 0, a: 0, vx: 0, vz: 0 });
  put(g.cars[1]!, {
    x: 2.9,
    z: 0,
    a: -Math.PI / 2,
    vx: -speed,
    vz: 0,
  });
}

test("a hit tells panel, closing speed and contact point", () => {
  const g = pair();
  sideRam(g, 10);
  step(g, idle);
  const [hit] = only(g, "hit");
  assert.equal(hit!.panel, "side");
  assert.equal(hit!.sourceId, 1);
  assert.ok(hit!.speed! > 5 && hit!.speed! <= 10);
  assert.ok(Math.abs(hit!.x - O.x - 1.4) < 0.2 && Math.abs(hit!.z - O.z) < 0.1);
  const rear = pair();
  put(rear.cars[1]!, { x: 0, z: 2.8, a: 0 });
  step(rear, idle);
  assert.equal(only(rear, "hit")[0]!.panel, "rear");
});

test("a contact without damage gives one bump, however long the cars touch", () => {
  const g = pair();
  const meet = () => {
    put(g.cars[0]!, { x: 0, z: 0, a: 0 });
    put(g.cars[1]!, { x: 0, z: -2.8, a: Math.PI });
    step(g, idle);
  };
  meet();
  assert.deepEqual(
    g.events.map((e) => [e.kind, e.id, e.sourceId]),
    [["bump", 0, 1]],
  );
  assert.ok(Math.abs(g.events[0]!.z - O.z + 1.4) < 0.1);
  assert.ok(g.events[0]!.speed! >= 0);
  for (let i = 0; i < 30; i++) {
    meet();
    assert.equal(g.events.length, 0);
  }
  put(g.cars[1]!, { z: -15 });
  step(g, idle);
  meet();
  assert.equal(only(g, "bump").length, 1);
});

test("one crash with a quick rebound hurts once", () => {
  const g = pair();
  sideRam(g);
  step(g, idle);
  assert.equal(g.cars[0]!.hp, 75);
  // Apart by half a metre for a moment, then together again.
  g.cars[1]!.x = g.cars[0]!.x + 3.6;
  step(g, idle);
  sideRam(g);
  step(g, idle);
  assert.equal(g.cars[0]!.hp, 75);
});

test("a shield blocks once per ram and throws the attacker back", () => {
  const g = pair(),
    [victim, attacker] = [g.cars[0]!, g.cars[1]!];
  victim.shield = 5;
  sideRam(g, 12);
  step(g, idle);
  assert.deepEqual(
    g.events.map((e) => [e.kind, e.id, e.sourceId, e.panel]),
    [["block", 0, 1, "side"]],
  );
  assert.equal(victim.hp, 100);
  assert.ok(attacker.vx > 5);
  assert.ok(Math.abs(victim.vx) < attacker.vx / 2);
  step(g, idle);
  assert.equal(only(g, "block").length, 0);
});

test("falls and wrecks name the rival whose shove led to them", () => {
  const shoved = (how: (g: Game, a: Car, b: Car) => void, wait = 0) => {
    const g = pair();
    g.config.walls = false;
    const [a, b] = [g.cars[0]!, g.cars[1]!];
    // Near the rim, with the rival on the inside.
    put(a, { x: 14, z: 0, a: 0 });
    put(b, { x: 9, z: 0, a: Math.PI });
    how(g, a, b);
    advance(g, wait);
    a.x = 99;
    step(g, idle);
    const [fall] = only(g, "fall");
    assert.equal(fall!.id, 0);
    return fall!.sourceId;
  };
  const press = (power: Power) => (g: Game, _: Car, b: Car) => {
    // Bots choose their own moment, so let the player be pushed by a bot that must press.
    // Both are near the upper edge.
    b.power = power;
    b.freeze = 0;
    for (let i = 0; i < 600 && !only(g, "power").length; i++) {
      put(b, { x: 0, z: -7, a: 0, vx: 0, vz: 0 });
      put(g.cars[0]!, { x: 0, z: -16, vx: 0, vz: 0 });
      step(g, idle);
    }
    assert.equal(only(g, "power")[0]?.power, power);
    step(g, idle);
  };
  const touch = (g: Game, a: Car, b: Car) => {
    b.x = a.x - 2.8;
    step(g, idle);
    put(b, { x: 0 });
  };
  assert.equal(shoved(touch), 1);
  assert.equal(shoved(touch, 120), 1);
  assert.equal(shoved(touch, 180), undefined);
  assert.equal(shoved(press("shockwave")), 1);
  assert.equal(shoved(press("magnet")), 1);
  assert.equal(
    shoved(() => {}),
    undefined,
  );
  assert.equal(
    shoved((g, a, b) => {
      b.team = a.team;
      g.cars[2]!.fallen = false;
      put(g.cars[2]!, { x: -15, z: 0 });
      touch(g, a, b);
    }),
    undefined,
  );
  const g = pair();
  g.cars[0]!.hp = 20;
  sideRam(g);
  step(g, idle);
  assert.deepEqual(
    g.events.map((e) => [e.kind, e.id, e.sourceId]),
    [
      ["hit", 0, 1],
      ["wreck", 0, 1],
    ],
  );
});

test("a seed fixes the whole round, and other seeds open differently", () => {
  const play = (seed: number, seconds: number) => {
    const g = createGame({ arena: "lava", teams: true, walls: false, seed });
    advance(g, seconds * 60);
    return g.cars.map((c) => [c.x, c.z, c.hp, c.power]);
  };
  assert.deepEqual(play(11, 30), play(11, 30));
  const openings = new Set(
    Array.from({ length: 12 }, (_, seed) => JSON.stringify(play(seed, 5))),
  );
  assert.equal(openings.size, 12);
  // Nobody starts close to a rival, whatever the seats.
  for (const arena of ARENAS)
    for (let seed = 0; seed < 8; seed++) {
      const g = createGame({ arena, teams: false, walls: false, seed });
      for (const a of g.cars)
        for (const b of g.cars)
          if (a.id < b.id)
            assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 7, arena);
    }
});

test("a friendly first meeting comes early and nobody is out before the first charge", () => {
  const first: number[] = [];
  let early = 0;
  for (let seed = 0; seed < 24; seed++) {
    const arena = ARENAS[seed % 12]!;
    const g = createGame({
      arena,
      teams: true,
      walls: false,
      challenge: 0,
      seed,
    });
    let met = 14;
    while (g.time < 14) {
      step(g, idle);
      for (const e of g.events) {
        const other = e.id === 0 ? e.sourceId : e.sourceId === 0 ? e.id : 0;
        if (other && g.cars[other]!.team === 1) met = Math.min(met, g.time);
      }
    }
    first.push(met);
    if (g.cars[0]!.fallen || g.cars[0]!.hp <= 0) early++;
  }
  first.sort((a, b) => a - b);
  assert.ok(first[12]! < 8, `median ${first[12]}`);
  assert.ok(early <= 3, `${early} of 24 out early`);
});

test("no freeze is wasted, and a power that could do nothing stays in its slot", () => {
  let used = 0;
  for (let seed = 0; seed < 8; seed++) {
    const g = createGame({ arena: "comet", teams: false, walls: true, seed });
    while (g.time < 45 && g.winner === null) {
      const before = g.cars.map((c) => c.freeze);
      step(g, idle);
      const count = g.events.filter((e) => e.power === "freeze").length;
      used += count;
      if (count) assert.ok(g.cars.some((c, i) => c.freeze > before[i]!));
    }
  }
  assert.ok(used > 5, `${used} freezes`);
  for (const power of ["freeze", "repair"] as Power[]) {
    const g = pair();
    // Full health, and the only rival is behind.
    put(g.cars[1]!, { x: 0, z: 15 });
    g.cars[0]!.power = power;
    step(g, { ...idle, power: true });
    assert.equal(g.cars[0]!.power, power);
    assert.equal(g.events.length, 0);
  }
});

/** The roomiest place that never falls. */
function safest(arena: Config["arena"]) {
  const stage = getStage(arena),
    last = stage.collapse?.count ?? 0;
  let best = { x: 0, z: 0 },
    room = 0;
  for (const [x, z] of places(arena)) {
    const d = edgeAfter(stage, last, x, z);
    if (d > room) {
      room = d;
      best = { x, z };
    }
  }
  return best;
}
/** A lone player on an open floor. The one rival is a ghost and out of play. */
function alone(arena: Config["arena"], challenge: number, seed = 1) {
  const g = createGame({ arena, teams: false, walls: false, challenge, seed });
  for (const c of g.cars) c.fallen = c.id > 1;
  Object.assign(g.cars[1]!, { ...safest(arena), ghost: 1e6, freeze: 1e6 });
  g.time = 15;
  return g;
}

test("the light nudge leaves a sharp driver alone, the curb never touches an inward wheel", () => {
  /** How far the car turns in half a second along the rim, with the edge on its right. */
  const turned = (challenge: number, steer: number) => {
    const g = alone("crumble", challenge);
    const a = -Math.PI / 2;
    Object.assign(g.cars[0]!, { x: 10, z: -46, y: 0, a, vx: -12, vz: 0 });
    assert.ok(Math.abs(edgeAt(g, 10, -46) - 6) < 1);
    advance(g, 30, { ...idle, steer });
    return g.cars[0]!.a - a;
  };
  const free = 0.5 * 2.05;
  assert.ok(Math.abs(turned(1, 1) - free) < 0.01);
  assert.ok(turned(0, 1) < free * 0.3);
  // The help fades as the challenge grows.
  assert.ok(turned(0.2, 1) <= turned(0.45, 1));
  assert.ok(turned(0.45, 1) < turned(0.8, 1));
  for (const challenge of [0, 0.15, 0.4, 1])
    assert.ok(Math.abs(turned(challenge, -1) + free) < 0.01);
});

test("at low challenge hardly any steering or turbo of its own takes the player off the floor", () => {
  const wheels: ((t: number) => number)[] = [
    () => 1,
    () => 0.3,
    () => -0.3,
    (t) => Math.sin(t * 1.1),
    (t) => (Math.sin(t * 2.3) > 0 ? 1 : -1),
    (t) => (Math.floor(t * 1.7) % 3) - 1,
  ];
  const fell: string[] = [];
  let rounds = 0;
  for (const arena of ARENAS)
    for (const turbo of [false, true])
      wheels.forEach((wheel, i) => {
        const g = alone(arena, turbo ? 0.15 : 0, i),
          c = g.cars[0]!;
        let still = 0;
        // Past the last collapse of every arena.
        while (g.time < 105 && !c.fallen && g.winner === null) {
          c.fuel = 20;
          g.cars[1]!.power = null;
          const thuds = c.vx * c.vx + c.vz * c.vz < 4;
          step(g, { ...idle, steer: wheel(g.time), turbo });
          assert.ok(Number.isFinite(c.x + c.z + c.y));
          // Solids and ledges stop a car, but never for long.
          still = thuds ? still + 1 : 0;
          assert.ok(still < 180, `${arena} wheel ${i} stuck at ${c.x}, ${c.z}`);
        }
        rounds++;
        if (c.fallen)
          fell.push(
            `${arena} turbo ${turbo} wheel ${i} at ${g.time.toFixed(1)}`,
          );
      });
  assert.ok(fell.length <= rounds * 0.04, `${rounds}: ${fell.join(", ")}`);
});

test("a shove, a shockwave or a magnet still takes the player over the edge at challenge 0", () => {
  // Six metres from the long upper edge of Crumble Zone, driving along it.
  const west = -Math.PI / 2;
  let g = alone("crumble", 0);
  Object.assign(g.cars[0]!, { x: 10, z: -48, y: 0, a: west, vx: -12, vz: 0 });
  Object.assign(g.cars[1]!, { x: 10, z: -44.9, y: 0, a: 0, vx: 0, vz: -21 });
  Object.assign(g.cars[1]!, { ghost: 0, freeze: 0 });
  advance(g, 90, { ...idle, steer: 1 });
  assert.ok(g.cars[0]!.fallen);
  // Shoved by a wave: the rival fires when it is ready.
  g = alone("crumble", 0);
  const [me, rival] = g.cars as [Car, Car];
  Object.assign(rival, { ghost: 0, freeze: 0, power: "shockwave" });
  for (let i = 0; i < 300 && !me.fallen; i++) {
    if (rival.power) {
      Object.assign(rival, { x: 10, z: -38, y: 0, a: 0, vx: 0, vz: 0 });
      Object.assign(me, { x: 10, z: -48, y: 0, a: west, vx: 0, vz: 0 });
    }
    step(g, idle);
  }
  assert.ok(me.fallen);
  // Near a pit of Lava Loop and heading for it: saved alone, often lost with a magnet on the
  // other side.
  const pit = getStage("lava").outlines.find((o) => o.kind === "pit")!.points;
  const middle = [0, 1].map((k) => {
    const all = pit.map((p) => p[k]!);
    return (Math.min(...all) + Math.max(...all)) / 2;
  }) as [number, number];
  for (const magnet of [0, 5]) {
    let lost = 0;
    for (const p of pit) {
      g = alone("lava", 0);
      const [c, puller, other] = g.cars as [Car, Car, Car];
      g.time = 0;
      // Somebody is always left, so the round goes on.
      Object.assign(other, { ...safest("lava"), fallen: false, freeze: 1e6 });
      const out = headingTo(p[0] - middle[0], p[1] - middle[1]);
      Object.assign(c, { a: out - Math.PI / 2 - 1 });
      Object.assign(c, {
        x: p[0] + Math.sin(out) * 5,
        z: p[1] - Math.cos(out) * 5,
        vx: Math.sin(c.a) * 12,
        vz: -Math.cos(c.a) * 12,
      });
      for (let i = 0; i < 90 && !c.fallen; i++) {
        const far = headingTo(middle[0] - c.x, middle[1] - c.z);
        Object.assign(puller, { fallen: false, vx: 0, vz: 0, power: null });
        Object.assign(puller, { x: c.x + Math.sin(far) * 15 });
        Object.assign(puller, { z: c.z - Math.cos(far) * 15 });
        Object.assign(puller, { magnet, ghost: magnet ? 0 : 9 });
        step(g, idle);
      }
      if (c.fallen) lost++;
    }
    if (magnet) assert.ok(lost > 5, `${lost} of ${pit.length}`);
    else assert.equal(lost, 0);
  }
});

test("a new driver gets a breather after a hit", () => {
  let hits = 0;
  for (let seed = 0; seed < 288; seed++) {
    const arena = ARENAS[seed % 12]!;
    const g = createGame({
      arena,
      teams: true,
      walls: true,
      challenge: 0.15,
      seed,
    });
    let last = -99;
    while (g.time < 35 && g.winner === null && g.cars[0]!.hp > 0) {
      step(g, { ...idle, steer: Math.sin(g.time * 1.3) * 0.6 });
      for (const e of g.events) {
        if (e.kind !== "hit" || e.id !== 0) continue;
        // Slow wrecks may still be in the way.
        if (g.cars[e.sourceId!]!.hp <= 0) continue;
        if (g.time - last < 5) hits++;
        last = g.time;
      }
    }
  }
  assert.ok(hits <= 24, `${hits} quick second hits in 288 rounds`);
});

test("challenge changes drivers, never speed or damage", () => {
  for (const challenge of [0, 1]) {
    const g = createGame({
      arena: "reactor",
      teams: false,
      walls: true,
      seed: 3,
      challenge,
    });
    let top = 0;
    while (g.time < 13.9) {
      step(g, idle);
      if (g.time < 1)
        for (const c of g.cars) {
          // Without the help of slopes and pads.
          const hill = slopeAt(getStage("reactor"), c.x, c.z);
          if (Math.hypot(hill.x, hill.z) < 0.01)
            top = Math.max(top, Math.hypot(c.vx, c.vz));
        }
      for (const e of g.events)
        if (e.kind === "hit")
          assert.equal(
            e.damage,
            (e.panel === "rear" ? 40 : 25) * (1 + 0.2 * (e.dive ?? 0)),
          );
    }
    assert.ok(top > 11.6 && top <= 12.3, `top speed ${top}`);
  }
});

test("after the result the cars roll out gently and nothing else happens", () => {
  for (const arena of ["lava", "frost", "reactor"] as const) {
    const headings = [1, -1].map((steer) => rollOut(arena, steer));
    assert.equal(headings[0], headings[1], "the wheel of a wreck is dead");
  }
  /** Returns the heading of the player's wreck at the end. */
  function rollOut(arena: (typeof ARENAS)[number], steer: number) {
    const g = createGame({ arena, teams: true, walls: false, seed: 9 });
    advance(g, 14 * 60);
    for (const c of g.cars.slice(4)) c.hp = 0;
    const me = g.cars[0]!,
      mate = g.cars[1]!;
    Object.assign(me, { fallen: false, hp: 0, power: "shockwave", freeze: 0 });
    // A mate racing for the rim must not go over.
    Object.assign(mate, { fallen: false, hp: 100, freeze: 0, fuel: 9 });
    const [[x, z], [nx, nz]] = outlinesAfter(
      getStage(arena),
      floorState(g).fallen,
    )[0]!.points as [[number, number], [number, number]];
    const a = Math.atan2(-(nz - z), -(nx - x));
    Object.assign(mate, { x, z, a });
    Object.assign(mate, { vx: Math.sin(a) * 21, vz: -Math.cos(a) * 21 });
    step(g, idle);
    assert.equal(g.winner, 0);
    const { time } = g,
      hp = g.cars.map((c) => c.hp),
      out = g.cars.map((c) => c.fallen),
      start = { x: mate.x, z: mate.z };
    for (let i = 0; i < 240; i++) {
      const was = g.cars.map((c) => [c.x, c.z]);
      step(g, { steer, turbo: true, tap: true, power: true });
      assert.equal(g.events.length, 0);
      for (const c of g.cars) {
        if (c.fallen) continue;
        assert.ok(edgeAt(g, c.x, c.z) > -0.8, arena);
        const moved = Math.hypot(c.x - was[c.id]![0]!, c.z - was[c.id]![1]!);
        assert.ok(moved < 0.6, `${arena} car ${c.id} jumped ${moved}`);
      }
    }
    assert.equal(g.time, time);
    assert.equal(g.winner, 0);
    assert.deepEqual(
      g.cars.map((c) => c.hp),
      hp,
    );
    assert.deepEqual(
      g.cars.map((c) => c.fallen),
      out,
    );
    assert.equal(me.power, "shockwave");
    assert.ok(Math.hypot(mate.x - start.x, mate.z - start.z) > 4);
    for (const c of g.cars)
      if (!c.fallen) assert.ok(Math.hypot(c.vx, c.vz) < 1);
    return me.a;
  }
});

test("with walls a clock ends the round, open rounds have none", () => {
  assert.equal(
    timeLeft(createGame({ arena: "ice", teams: true, walls: false })),
    null,
  );
  /** The result at the limit, from the health of each car. */
  const atLimit = (teams: boolean, health: number[]) => {
    const g = createGame({ arena: "ice", teams, walls: true, seed: 3 });
    assert.equal(timeLeft(g), ROUND_LIMIT);
    step(g, idle);
    g.cars.forEach((c, i) => {
      c.hp = health[i] ?? 0;
      // Nobody touches anybody in the last tick.
      c.ghost = 1;
    });
    g.time = ROUND_LIMIT - 0.001;
    step(g, idle);
    assert.equal(timeLeft(g), 0);
    return g.winner;
  };
  assert.equal(atLimit(true, [10, 10, 0, 0, 100]), 0, "more working cars");
  assert.equal(atLimit(true, [60, 0, 0, 0, 100]), 1, "then more health");
  assert.equal(atLimit(true, [50, 50, 0, 0, 75, 25]), -1, "else a draw");
  assert.equal(atLimit(false, [50, 60, 50]), 1, "in free for all the best car");
  assert.equal(atLimit(false, [60, 60, 50]), -1);
});
test("the last seconds before the limit get wild", () => {
  const g = createGame({ arena: "ice", teams: true, walls: true, seed: 3 });
  for (const c of g.cars) c.ghost = 999;
  g.time = ROUND_LIMIT - LAST_RUSH.seconds + 0.5;
  for (const c of g.cars) c.fuel = 0;
  let charges = 0;
  for (let i = 0; i < 11 * 60; i++) {
    step(g, idle);
    if (g.events.some((e) => e.kind === "charge" && e.id === 0)) charges++;
    assert.ok(g.cars.every((c) => c.magnet > 0));
  }
  assert.ok(charges >= 2);
});
test("late charges with walls bring powers for the attack only", () => {
  const random = createRandom(4),
    late = new Set<string>();
  const car = createGame({ arena: "ice", teams: true, walls: true }).cars[0]!;
  for (let i = 0; i < 200; i++) late.add(rollPower(car, random, true));
  assert.deepEqual([...late].sort(), ["freeze", "magnet", "shockwave"]);
});
test("a ram in turbo throws a rival much farther and hurts the same", () => {
  /** Metres that car `to` slides in 0.75 s after a side ram by car `by`, and the damage. */
  const ram = (by: number, to: number, turbo: boolean, challenge: number) => {
    const g = createGame({
      arena: "lava",
      teams: true,
      walls: true,
      challenge,
      seed: 1,
    });
    const a = g.cars[by]!,
      b = g.cars[to]!;
    for (const c of g.cars) c.ghost = c === a || c === b ? 0 : 99;
    const speed = turbo ? 20 : 12;
    Object.assign(b, { x: -30, z: 22, a: 0, freeze: 1.5 });
    Object.assign(a, { x: -33.1, z: 22, a: Math.PI / 2, vx: speed, vz: 0 });
    a.fuel = turbo ? 20 : 0;
    const mind = stateOf(g).cars[by]!.mind;
    Object.assign(mind, { plan: "hunt", target: to, lookAt: 99, checkAt: 99 });
    Object.assign(mind, { boost: turbo, goal: { x: 99, z: 22 } });
    let damage = 0;
    for (let i = 0; i < 45; i++) {
      step(g, { ...idle, turbo });
      for (const e of g.events) if (e.kind === "hit") damage ||= e.damage ?? 0;
    }
    return { far: b.x + 30, damage };
  };
  const plain = ram(0, 5, false, 0.15),
    fast = ram(0, 5, true, 0.15);
  assert.equal(plain.damage, fast.damage);
  assert.ok(fast.far > 9, `${fast.far}`);
  assert.ok(fast.far > plain.far * 1.7, `${plain.far} and ${fast.far}`);
  // A new driver is thrown as gently as before, and more roughly with the challenge.
  const [soft, hard] = [0.15, 1].map((c) => ram(5, 0, true, c).far);
  assert.ok(soft! < 6 && hard! > soft! * 1.5, `${soft} and ${hard}`);
});
test("a car that rubs along a block thuds again when it is thrown against it", () => {
  const g = createGame({ arena: "ice", teams: true, walls: true, seed: 2 });
  const s = getStage("ice").solids.find((b) => b.shape === "box" && !b.bouncy)!;
  const c = g.cars[5]!;
  for (const o of g.cars) if (o !== c) o.ghost = 99;
  /** The outside of the block, a car's radius away. */
  const nx = Math.cos(s.a),
    nz = Math.sin(s.a),
    out = s.hx + 1.5;
  /** Pushes the car against the block at this speed and tells whether that was heard. */
  const push = (speed: number) => {
    Object.assign(c, { x: s.x + nx * out, z: s.z + nz * out, freeze: 9 });
    Object.assign(c, { vx: -nx * speed, vz: -nz * speed });
    step(g, idle);
    return g.events.some((e) => e.kind === "thud" && e.id === 5);
  };
  assert.ok(!push(2), "a soft touch is quiet");
  assert.ok(push(15), "the slam counts, though the car already leaned there");
  for (let i = 0; i < 20; i++) assert.ok(!push(6), "rubbing on is quiet");
});
