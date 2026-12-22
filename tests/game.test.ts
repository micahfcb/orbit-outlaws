import test from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  step,
  arenaInfo,
  collapseInfo,
  type Car,
  type Config,
  type Game,
  type GameEvent,
  type Input,
  type Power,
} from "../src/game.ts";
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
function pair(): Game {
  const g = createGame({ arena: "ice", walls: true, teams: false });
  for (const c of g.cars) {
    c.fallen = c.id > 1;
    c.freeze = 1000;
  }
  Object.assign(g.cars[0]!, { x: 0, z: 0, a: 0 });
  Object.assign(g.cars[1]!, { x: 20, z: 0, a: Math.PI });
  return g;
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
      Object.assign(source, {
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
    Object.assign(g.cars[1]!, { x: 0, z: -2.8, a: Math.PI });
    step(g, idle);
    assert.equal(g.cars[0]!.hp, hp);
  }
});
test("one damage event per contact, then damage after separation", () => {
  const g = pair(),
    a = g.cars[0]!,
    b = g.cars[1]!;
  b.x = 2.8;
  b.z = 0;
  b.a = -Math.PI / 2;
  step(g, idle);
  const hp = a.hp;
  for (let i = 0; i < 10; i++) {
    a.x = 0;
    a.z = 0;
    b.x = 2.8;
    b.z = 0;
    step(g, idle);
  }
  assert.equal(a.hp, hp);
  b.x = 15;
  step(g, idle);
  a.x = 0;
  a.z = 0;
  b.x = 2.8;
  b.z = 0;
  b.a = -Math.PI / 2;
  step(g, idle);
  assert.equal(a.hp, hp - 25);
});
test("friendly contact shoves without damage; shield and ghost block hits", () => {
  for (const mode of ["team", "shield", "ghost"]) {
    const g = pair(),
      a = g.cars[0]!,
      b = g.cars[1]!;
    b.x = 2.8;
    b.a = -Math.PI / 2;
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
  b.x = 0;
  b.z = -2.8;
  b.a = Math.PI;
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
  g.cars[2]!.x = -25;
  a.hp = 0;
  a.freeze = 0;
  a.fuel = 20;
  a.power = "repair";
  b.x = 2.8;
  b.a = 0;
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
    b.x = 0;
    b.z = -10;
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
  back.x = 0;
  back.z = 5;
  back.freeze = 0;
  b.x = 0;
  b.z = -15;
  b.freeze = 0;
  a.power = "freeze";
  step(g, { ...idle, power: true });
  assert.ok(b.freeze > 2.5);
  assert.equal(back.freeze, 0);
});
test("open edges permit falls and ghost does not prevent them; both walls contain cars", () => {
  for (const walls of [true, false])
    for (const inner of [true, false]) {
      const g = pair();
      g.config.arena = "lava";
      g.config.walls = walls;
      const a = g.cars[0]!;
      a.x = inner ? 5 : 45;
      a.z = 0;
      a.ghost = 5;
      step(g, idle);
      assert.equal(a.fallen, !walls);
      if (walls)
        assert.ok(
          Math.hypot(a.x, a.z) >= 12.49 && Math.hypot(a.x, a.z) <= 36.51,
        );
    }
});
test("crumble warnings precede floor loss and Wreck It keeps its floor", () => {
  const g = pair();
  g.config.arena = "crumble";
  g.config.walls = false;
  g.time = 23.9;
  assert.deepEqual(arenaInfo(g), { outer: 38, inner: 0, warning: 0 });
  g.time = 24;
  assert.deepEqual(arenaInfo(g), { outer: 38, inner: 0, warning: 34 });
  g.time = 27;
  assert.deepEqual(arenaInfo(g), { outer: 34, inner: 0, warning: 0 });
  g.time = 200;
  assert.equal(arenaInfo(g).outer, 22);
  g.config.walls = true;
  assert.equal(arenaInfo(g).outer, 38);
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
  const c = g.cars[0]!,
    info = arenaInfo(g);
  const targets = g.cars.filter(
    (e) => e.team !== c.team && !e.fallen && e.hp > 0 && e.ghost <= 0,
  );
  targets.sort(
    (a, b) =>
      Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z),
  );
  const target = targets[0];
  let tx = target ? target.x + target.vx * 0.3 : 0;
  let tz = target ? target.z + target.vz * 0.3 : 0;
  const r = Math.hypot(c.x, c.z);
  if (r > info.outer - 8) {
    tx = c.x * 0.4 - c.z * 0.2;
    tz = c.z * 0.4 + c.x * 0.2;
  }
  if (info.inner) {
    const dx = tx - c.x,
      dz = tz - c.z;
    const k = Math.max(
      0,
      Math.min(1, -(c.x * dx + c.z * dz) / (dx * dx + dz * dz || 1)),
    );
    if (Math.hypot(c.x + dx * k, c.z + dz * k) < info.inner + 4) {
      const a = Math.atan2(c.x, c.z) + 0.6;
      tx = Math.sin(a) * 20;
      tz = Math.cos(a) * 20;
    }
  }
  const delta = Math.atan2(tx - c.x, -(tz - c.z)) - c.a;
  const error = Math.atan2(Math.sin(delta), Math.cos(delta));
  return {
    steer: Math.max(-1, Math.min(1, error * 1.7)),
    turbo: Math.abs(error) < 0.2 && r < info.outer - 8,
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

test("all twelve levels spawn safely, use their radii, and retain floors with walls", () => {
  const radii = [
    [38, 11],
    [38, 0],
    [38, 0],
    [42, 16],
    [42, 10],
    [30, 0],
    [33, 12],
    [46, 0],
    [44, 10],
    [46, 15],
    [40, 0],
    [36, 0],
  ];
  for (const [i, arena] of ARENAS.entries()) {
    const g = createGame({ arena, teams: true, walls: true, vehicle: 7 });
    assert.equal(g.config.vehicle, 7);
    const [outer, inner] = radii[i]!;
    assert.deepEqual(arenaInfo(g), { outer, inner, warning: 0 });
    for (const c of g.cars) {
      const r = Math.hypot(c.x, c.z);
      assert.ok(r < outer! - 3 && r > inner! + 3);
    }
    g.time = 200;
    assert.deepEqual(arenaInfo(g), { outer, inner, warning: 0 });
  }
});

test("wreck crawl is much slower than normal forward drive and turbo", () => {
  const speeds: number[] = [];
  for (const mode of ["wreck", "normal", "turbo"]) {
    const g = pair(),
      c = g.cars[0]!;
    g.cars[2]!.fallen = false;
    g.cars[2]!.x = -25;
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
  Object.assign(attacker, { x: 2.8, z: 0, a: -Math.PI / 2 });
  step(g, idle);
  assert.equal(victim.hp, 75);
  assert.equal(attacker.hp, 100);
  assert.ok(Math.abs(victim.vx) > Math.abs(attacker.vx) * 3);
});

test("a bot can finish a passive car pinned at a wall by striking its exposed rear", () => {
  const g = createGame({ arena: "ice", walls: true, teams: false });
  for (const c of g.cars) c.fallen = c.id > 1;
  Object.assign(g.cars[0]!, { x: 0, z: -36.5, a: 0 });
  Object.assign(g.cars[1]!, { x: 0, z: -22, a: 0 });
  g.time = 60;
  while (g.time < 90 && g.winner === null) step(g, idle);
  assert.equal(g.winner, 1);
  assert.equal(g.cars[0]!.hp, 0);
});

const only = (g: Game, kind: GameEvent["kind"]) =>
  g.events.filter((e) => e.kind === kind);
/** Puts car 1 against the right side of car 0, nose first. */
function sideRam(g: Game, speed = 0) {
  Object.assign(g.cars[0]!, { x: 0, z: 0, a: 0, vx: 0, vz: 0 });
  Object.assign(g.cars[1]!, {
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
  assert.ok(Math.abs(hit!.x - 1.4) < 0.2 && Math.abs(hit!.z) < 0.1);
  const rear = pair();
  Object.assign(rear.cars[1]!, { x: 0, z: 2.8, a: 0 });
  step(rear, idle);
  assert.equal(only(rear, "hit")[0]!.panel, "rear");
});

test("a contact without damage gives one bump, however long the cars touch", () => {
  const g = pair();
  const meet = () => {
    Object.assign(g.cars[0]!, { x: 0, z: 0, a: 0 });
    Object.assign(g.cars[1]!, { x: 0, z: -2.8, a: Math.PI });
    step(g, idle);
  };
  meet();
  assert.deepEqual(
    g.events.map((e) => [e.kind, e.id, e.sourceId]),
    [["bump", 0, 1]],
  );
  assert.ok(Math.abs(g.events[0]!.z + 1.4) < 0.1);
  assert.ok(g.events[0]!.speed! >= 0);
  for (let i = 0; i < 30; i++) {
    meet();
    assert.equal(g.events.length, 0);
  }
  g.cars[1]!.z = -15;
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
    Object.assign(a, { x: 20, z: 0, a: 0 });
    Object.assign(b, { x: 15, z: 0, a: Math.PI });
    how(g, a, b);
    advance(g, wait);
    a.x = 60;
    step(g, idle);
    const [fall] = only(g, "fall");
    assert.equal(fall!.id, 0);
    return fall!.sourceId;
  };
  const press = (power: Power) => (g: Game, _: Car, b: Car) => {
    // Bots choose their own moment, so let the player be pushed by a bot that must press.
    b.power = power;
    b.freeze = 0;
    b.a = Math.PI / 2;
    for (let i = 0; i < 600 && !only(g, "power").length; i++) {
      Object.assign(b, { x: 21, z: 0, a: Math.PI / 2, vx: 0, vz: 0 });
      Object.assign(g.cars[0]!, { x: 31, z: 0, vx: 0, vz: 0 });
      step(g, idle);
    }
    assert.equal(only(g, "power")[0]?.power, power);
    step(g, idle);
  };
  const touch = (g: Game, a: Car, b: Car) => {
    b.x = a.x - 2.8;
    step(g, idle);
    b.x = 0;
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
      Object.assign(g.cars[2]!, { x: -20, z: 0 });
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
  // Every opening keeps the parallel start: same turning direction, clear road ahead.
  for (let seed = 0; seed < 40; seed++) {
    const g = createGame({ arena: "meteor", teams: false, walls: false, seed });
    const ways = g.cars.map((c) =>
      Math.sign(-Math.sin(c.a) * c.z - Math.cos(c.a) * c.x),
    );
    assert.equal(new Set(ways).size, 1);
    for (const a of g.cars)
      for (const b of g.cars)
        if (a.id < b.id) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 9);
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
    Object.assign(g.cars[1]!, { x: 0, z: 15 });
    g.cars[0]!.power = power;
    step(g, { ...idle, power: true });
    assert.equal(g.cars[0]!.power, power);
    assert.equal(g.events.length, 0);
  }
});

/** A lone player on an open floor. The one rival is a ghost far away and out of play. */
function alone(arena: Config["arena"], challenge: number) {
  const g = createGame({
    arena,
    teams: false,
    walls: false,
    challenge,
    seed: 1,
  });
  for (const c of g.cars) c.fallen = c.id > 1;
  Object.assign(g.cars[1]!, { x: 0, z: 20, ghost: 1e6, freeze: 1e6 });
  g.time = 15;
  return g;
}

test("the light nudge leaves a sharp driver alone, the curb never touches an inward wheel", () => {
  /** How far the car turns in half a second along the rim, with the edge on its right. */
  const turned = (challenge: number, steer: number) => {
    const g = alone("crumble", challenge);
    Object.assign(g.cars[0]!, { x: 32, z: 0, a: 0, vx: 0, vz: -12 });
    advance(g, 30, { ...idle, steer });
    return g.cars[0]!.a;
  };
  const free = 0.5 * 2.05;
  assert.ok(Math.abs(turned(1, 1) - free) < 0.01);
  assert.ok(turned(0, 1) < free * 0.3);
  // The help fades as the challenge grows.
  assert.ok(turned(0.2, 1) < turned(0.45, 1));
  assert.ok(turned(0.45, 1) < turned(0.8, 1));
  for (const challenge of [0, 0.15, 0.4, 1])
    assert.ok(Math.abs(turned(challenge, -1) + free) < 0.01);
});

test("at low challenge no steering or turbo of its own takes the player off the floor", () => {
  const wheels: ((t: number) => number)[] = [
    () => 1,
    () => 0.3,
    () => -0.3,
    (t) => Math.sin(t * 1.1),
    (t) => (Math.sin(t * 2.3) > 0 ? 1 : -1),
    (t) => (Math.floor(t * 1.7) % 3) - 1,
  ];
  for (const arena of ARENAS)
    for (const turbo of [false, true])
      for (const challenge of [turbo ? 0.15 : 0])
        wheels.forEach((wheel, i) => {
          const g = alone(arena, challenge);
          const c = g.cars[0]!;
          let last = c.a,
            slowest = 99;
          // Past the last collapse of every arena.
          while (g.time < 105 && !c.fallen && g.winner === null) {
            c.fuel = 20;
            g.cars[1]!.power = null;
            step(g, { ...idle, steer: wheel(g.time), turbo });
            const turn = Math.abs(
              Math.atan2(Math.sin(c.a - last), Math.cos(c.a - last)),
            );
            // Never a sharper turn than a driver could make.
            assert.ok(turn <= 2.05 / 60 + 1e-6);
            last = c.a;
            if (g.time > 18)
              slowest = Math.min(slowest, Math.hypot(c.vx, c.vz));
          }
          const what = `${arena} ${challenge} turbo ${turbo} wheel ${i}`;
          assert.ok(!c.fallen, `${what} fell at ${g.time.toFixed(1)}`);
          assert.ok(slowest > 6, `${what} slowed to ${slowest.toFixed(1)}`);
        });
});

test("a shove, a shockwave or a magnet still takes the player over the edge at challenge 0", () => {
  // Rammed at the rim.
  let g = alone("lava", 0);
  Object.assign(g.cars[0]!, { x: 34, z: 0, a: 0, vx: 0, vz: -12 });
  Object.assign(g.cars[1]!, { x: 30.9, z: 0, a: Math.PI / 2, vx: 21, vz: 0 });
  Object.assign(g.cars[1]!, { ghost: 0, freeze: 0 });
  advance(g, 90, { ...idle, steer: -1 });
  assert.ok(g.cars[0]!.fallen);
  // Shoved by a wave: the rival fires when it is ready.
  g = alone("ice", 0);
  const [me, rival] = g.cars as [Car, Car];
  Object.assign(rival, { ghost: 0, freeze: 0, power: "shockwave" });
  for (let i = 0; i < 600 && !me.fallen; i++) {
    if (rival.power) {
      Object.assign(rival, { x: 24, z: 0, a: Math.PI / 2, vx: 0, vz: 0 });
      Object.assign(me, { x: 34, z: 0, a: 0, vx: 0, vz: 0 });
    }
    step(g, idle);
  }
  assert.ok(me.fallen);
  // Near the hole and heading for it: saved alone, lost with a magnet across the hole.
  for (const magnet of [0, 5]) {
    g = alone("lava", 0);
    const [c, puller] = g.cars as [Car, Car];
    Object.assign(c, { x: 13, z: 0, a: -0.8 });
    Object.assign(c, { vx: Math.sin(c.a) * 12, vz: -Math.cos(c.a) * 12 });
    for (let i = 0; i < 120 && !c.fallen; i++) {
      Object.assign(puller, { x: -2, z: -12.5, vx: 0, vz: 0, power: null });
      Object.assign(puller, { magnet, ghost: magnet ? 0 : 9 });
      step(g, idle);
    }
    assert.equal(c.fallen, magnet > 0);
  }
});

test("a new driver gets a breather after a hit", () => {
  let hits = 0;
  for (let seed = 0; seed < 48; seed++) {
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
  assert.ok(hits <= 4, `${hits} quick second hits in 48 rounds`);
});

test("collapseInfo tells the falling rings the floor really loses", () => {
  for (const arena of ARENAS) {
    const g = createGame({ arena, teams: true, walls: false, seed: 1 });
    const whole = arenaInfo(g).outer,
      rings = collapseInfo(arena);
    g.time = 1000;
    const lost = rings ? rings.size * rings.count : 0;
    assert.equal(whole - arenaInfo(g).outer, lost);
  }
});

test("challenge changes drivers, never speed or damage", () => {
  for (const challenge of [0, 1]) {
    const g = createGame({
      arena: "comet",
      teams: false,
      walls: true,
      seed: 3,
      challenge,
    });
    let top = 0;
    while (g.time < 13.9) {
      step(g, idle);
      if (g.time < 2)
        top = Math.max(top, ...g.cars.map((c) => Math.hypot(c.vx, c.vz)));
      for (const e of g.events)
        if (e.kind === "hit")
          assert.equal(e.damage, e.panel === "rear" ? 40 : 25);
    }
    assert.ok(top > 13 && top <= 12 * 1.15 + 0.01, `top speed ${top}`);
  }
});

test("after the result the cars roll out gently and nothing else happens", () => {
  for (const arena of ["lava", "frost", "reactor"] as const) {
    const g = createGame({ arena, teams: true, walls: false, seed: 9 });
    advance(g, 17 * 60);
    for (const c of g.cars.slice(4)) c.hp = 0;
    const me = g.cars[0]!,
      mate = g.cars[1]!;
    Object.assign(me, { fallen: false, hp: 0, power: "shockwave", freeze: 0 });
    // A mate racing for the rim must not go over.
    Object.assign(mate, { fallen: false, hp: 100, freeze: 0, fuel: 9 });
    const { outer, inner } = arenaInfo(g);
    Object.assign(mate, { x: outer - 1, z: 0, a: Math.PI / 2, vx: 21, vz: 0 });
    step(g, idle);
    assert.equal(g.winner, 0);
    const { time } = g,
      hp = g.cars.map((c) => c.hp),
      out = g.cars.map((c) => c.fallen),
      heading = me.a,
      start = { x: mate.x, z: mate.z };
    for (let i = 0; i < 240; i++) {
      const was = g.cars.map((c) => [c.x, c.z]);
      step(g, { steer: 1, turbo: true, tap: true, power: true });
      assert.equal(g.events.length, 0);
      for (const c of g.cars) {
        if (c.fallen) continue;
        const r = Math.hypot(c.x, c.z);
        assert.ok(r < outer + 0.8 && (!inner || r > inner - 0.7), arena);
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
    assert.ok(Math.abs(me.a - heading) < 2.5, "the wheel of a wreck is dead");
    assert.ok(Math.hypot(mate.x - start.x, mate.z - start.z) > 4);
    for (const c of g.cars)
      if (!c.fallen) assert.ok(Math.hypot(c.vx, c.vz) < 1);
  }
});
