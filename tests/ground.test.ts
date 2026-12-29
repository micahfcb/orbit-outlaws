import test from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  edgeAt,
  getStage,
  heightAt,
  prepareFloors,
  startsOf,
  step,
  type Arena,
  type Car,
  type Game,
  type Input,
} from "../src/game.ts";
import { activate } from "../src/sim/powers.ts";
import { stateOf } from "../src/sim/state.ts";
import { build, floorAfter } from "../src/sim/stages/build.ts";
import { voidStage } from "../src/sim/stages/void.ts";

const ARENAS =
  "lava ice crumble solar glacier meteor reactor comet eclipse core frost void".split(
    " ",
  ) as Arena[];
const idle: Input = { steer: 0, turbo: false, tap: false, power: false };

/** Two cars at chosen places. All the others are out. */
function stand(arena: Arena, one: Partial<Car>, two: Partial<Car>): Game {
  const g = createGame({
    arena,
    teams: false,
    walls: true,
    seed: 1,
    challenge: 1,
  });
  const stage = getStage(arena);
  for (const c of g.cars) c.fallen = c.id > 1;
  [one, two].forEach((what, i) => {
    const c = g.cars[i]!;
    Object.assign(c, { vx: 0, vz: 0, power: null }, what);
    c.y = what.y ?? heightAt(stage, c.x, c.z);
  });
  return g;
}
const rolling = (x: number, z: number, a: number, speed = 12) => ({
  x,
  z,
  a,
  vx: Math.sin(a) * speed,
  vz: -Math.cos(a) * speed,
});
const EAST = Math.PI / 2;
/** Far away and asleep. */
const away = { x: -44, z: -40, freeze: 1e6 };

test("a ledge is a wall from below and a jump from above", () => {
  // Crumble Zone: the high deck begins at x = -12.
  let g = stand("crumble", rolling(-19, 2, EAST), away);
  const c = g.cars[0]!;
  let thuds = 0;
  for (let i = 0; i < 90; i++) {
    step(g, idle);
    thuds += g.events.filter((e) => e.kind === "thud" && e.id === 0).length;
    assert.ok(c.x < -11.5 && c.y < 0.3, `${c.x}, ${c.y}`);
  }
  assert.ok(thuds > 0);
  g = stand("crumble", rolling(-6, 6, -EAST), away);
  const d = g.cars[0]!;
  assert.ok(d.y > 2.9);
  let flew = false,
    landed = 0;
  for (let i = 0; i < 90; i++) {
    const before = d.y;
    step(g, idle);
    flew ||= d.air;
    landed += g.events.filter((e) => e.kind === "land" && e.id === 0).length;
    assert.ok(Math.abs(d.y - before) < 0.3);
  }
  assert.ok(flew && landed === 1 && !d.air && d.y < 0.1 && d.x < -14);
});

test("a fast shove follows a rise without putting the car under it", () => {
  const x = 11.86,
    z = -30.02,
    vx = 28,
    vz = 38;
  const game = stand("comet", { x, z, vx, vz, a: Math.atan2(vx, -vz) }, away);
  const car = game.cars[0]!;
  Object.assign(stateOf(game).cars[0], { kickX: vx, kickZ: vz });
  const stage = getStage("comet");
  for (let i = 0; i < 30; i++) {
    step(game, idle);
    assert.ok(heightAt(stage, car.x, car.z) - car.y < 0.3);
  }
  assert.ok(car.x > x + 5, "the car should keep moving up the slope");
});

test("a fast shove from below cannot pass through a ledge", () => {
  const game = stand("crumble", rolling(-12.4, 6, EAST, 50), away);
  const car = game.cars[0]!;
  stateOf(game).cars[0]!.kickX = 38;
  step(game, idle);
  assert.ok(car.x < -12);
  assert.ok(car.y < 0.3);
  assert.ok(car.vx <= 0, "the ledge should bounce the car");
});

test("stacked shockwaves cap the shove without changing the drive velocity", () => {
  const game = stand("crumble", { x: -32, z: -39 }, { x: -29, z: -39, vx: 10 });
  const target = game.cars[1]!;
  const shove = stateOf(game).cars[1]!;
  for (const i of [0, 2, 3]) {
    const source = game.cars[i]!;
    Object.assign(source, {
      x: -32,
      z: -39,
      fallen: false,
      power: "shockwave",
    });
    activate(game, source);
    if (!i) assert.equal(shove.kickX, 26 * (1 - 3 / 30));
  }
  assert.equal(shove.kickX, 60);
  assert.equal(shove.kickZ, 0);
  assert.equal(target.vx - shove.kickX, 10);
});

test("cars only touch at a similar height", () => {
  // One on the deck, one right below it.
  for (const y of [0, 3]) {
    const g = stand(
      "crumble",
      { x: -10, z: 2, a: 0, freeze: 1e6 },
      { x: -11.5, z: 2, a: 0, y, freeze: 1e6 },
    );
    step(g, idle);
    const touched = g.events.some((e) => e.kind === "bump" || e.kind === "hit");
    assert.equal(touched, y === 3);
  }
});

test("a ram out of a drop adds shove, with the same panel damage", () => {
  const ram = (from: number, z: number) => {
    const g = stand("crumble", rolling(from, z, -EAST), {
      x: from - 12,
      z,
      a: 0,
      freeze: 1e6,
    });
    for (let i = 0; i < 120; i++) {
      step(g, idle);
      const hit = g.events.find((e) => e.kind === "hit" && e.id === 1);
      if (hit) return { hit, speed: Math.hypot(g.cars[1]!.vx, g.cars[1]!.vz) };
    }
    return assert.fail("no hit");
  };
  const flat = ram(-15, 20),
    drop = ram(-7, 6);
  assert.equal(flat.hit.dive, undefined);
  assert.equal(flat.hit.damage, 25);
  assert.ok(drop.hit.dive! > 0.5 && drop.hit.dive! <= 1);
  assert.equal(drop.hit.damage, flat.hit.damage);
  assert.ok(drop.speed > flat.speed);
});

test("solids stop cars and give cover from freeze and shockwave", () => {
  // The big ice block in the middle of Ice Rink.
  const g = stand("ice", rolling(-14, 0, EAST), away);
  for (let i = 0; i < 120; i++) {
    step(g, idle);
    const c = g.cars[0]!;
    assert.ok(Math.hypot(c.x, c.z) > 3.4);
  }
  for (const power of ["freeze", "shockwave"] as const)
    for (const covered of [true, false]) {
      const z = covered ? 0 : -12;
      const h = stand(
        "ice",
        { x: -8, z, a: EAST, power },
        { x: 8, z, a: EAST, freeze: 0 },
      );
      h.cars[1]!.ghost = 0;
      step(h, { ...idle, power: true });
      const c = h.cars[1]!;
      const struck = power === "freeze" ? c.freeze > 0 : c.hit > 0;
      assert.equal(struck, !covered, `${power}, covered ${covered}`);
      // A freeze that finds nobody stays in its slot.
      if (power === "freeze") assert.equal(h.cars[0]!.power === null, !covered);
    }
});

test("bumpers throw a car back, pads carry it along", () => {
  const bumper = getStage("core").solids.find((s) => s.bouncy)!;
  let g = stand("core", rolling(bumper.x, bumper.z + 10, 0), {
    ...away,
    x: 0,
    z: 40,
  });
  let back = 0,
    bounces = 0;
  for (let i = 0; i < 60; i++) {
    step(g, idle);
    back = Math.max(back, g.cars[0]!.vz);
    bounces += g.events.filter((e) => e.kind === "bounce").length;
  }
  assert.ok(bounces > 0 && back > 9, `${bounces} bounces, ${back} m/s`);
  for (const arena of ARENAS)
    for (const p of getStage(arena).pads) {
      const far = startsOf(arena)[0]!;
      g = stand(
        arena,
        rolling(p.x - Math.sin(p.a) * 5, p.z + Math.cos(p.a) * 5, p.a),
        { ...far, freeze: 1e6 },
      );
      let top = 0,
        pads = 0;
      for (let i = 0; i < 60; i++) {
        step(g, idle);
        const c = g.cars[0]!;
        top = Math.max(top, Math.hypot(c.vx, c.vz));
        pads += g.events.filter((e) => e.kind === "pad").length;
      }
      assert.ok(pads === 1 && top > 18, `${arena}: ${pads}, ${top}`);
    }
});

test("a pad never throws a new driver off an open floor", () => {
  for (const arena of ARENAS)
    for (const p of getStage(arena).pads)
      for (const steer of [-1, -0.4, 0, 0.4, 1])
        for (const side of [-0.8, 0, 0.8]) {
          const g = createGame({
            arena,
            teams: false,
            walls: false,
            seed: 1,
            challenge: 0.15,
          });
          for (const o of g.cars) o.fallen = o.id > 1;
          g.cars[1]!.freeze = 1e6;
          const c = g.cars[0]!,
            x = p.x - Math.sin(p.a) * 5 + Math.cos(p.a) * side * p.hx,
            z = p.z + Math.cos(p.a) * 5 + Math.sin(p.a) * side * p.hx;
          Object.assign(c, rolling(x, z, p.a));
          c.y = heightAt(getStage(arena), x, z);
          for (let i = 0; i < 240; i++) step(g, { ...idle, steer });
          assert.ok(!c.fallen, `${arena} ${p.x}, ${p.z} wheel ${steer}`);
        }
});

test("computer drivers stay on the floor, keep moving and never sink or jump", () => {
  let falls = 0,
    stuck = 0;
  for (const arena of ARENAS)
    for (const walls of [false, true]) {
      const stage = getStage(arena);
      const g = createGame({ arena, teams: true, walls, seed: 5 });
      const seen = g.cars.map((c) => ({ x: c.x, z: c.z, y: c.y, at: 0 }));
      const met = g.cars.map(() => -9);
      while (g.time < 40 && g.winner === null) {
        step(g, { ...idle, steer: Math.sin(g.time * 0.7) * 0.5 });
        for (const e of g.events) {
          if (e.sourceId !== undefined) met[e.sourceId] = met[e.id] = g.time;
          // A shockwave or a magnet moves everybody.
          if (e.kind === "power") met.fill(g.time + 2);
          if (e.kind === "fall" && e.id && g.time - met[e.id]! > 3) falls++;
        }
        for (const c of g.cars) {
          const s = seen[c.id]!;
          if (c.fallen) continue;
          assert.ok(Math.abs(c.y - s.y) < 0.35);
          s.y = c.y;
          assert.ok(c.y > heightAt(stage, c.x, c.z) - 1.2);
          if (walls) assert.ok(edgeAt(g, c.x, c.z) > 0);
          const moved = Math.hypot(c.x - s.x, c.z - s.z) > 2.5;
          if (moved || c.freeze > 0 || c.hp <= 0 || g.time - met[c.id]! < 1)
            Object.assign(s, { x: c.x, z: c.z, at: g.time });
          else if (c.id && g.time - s.at > 2) {
            stuck++;
            s.at = 1e6;
          }
        }
      }
    }
  assert.ok(falls <= 2, `${falls} falls`);
  assert.ok(stuck <= 2, `${stuck} stuck`);
});

test("a stage and all its floors are built fast, in small steps", () => {
  // Nothing has asked for this copy of the layouts yet, so the times are honest.
  const t = performance.now();
  const built = build(voidStage);
  for (let n = 1; n <= built.stage.collapse!.count; n++) floorAfter(built, n);
  const all = performance.now() - t;
  assert.ok(all < 250, `${all.toFixed(0)} ms`);
  // Prepared floors change nothing: a floor that is not ready is made on the spot.
  const play = (ready: boolean) => {
    const g = createGame({ arena: "void", teams: true, walls: false, seed: 3 });
    if (ready) for (const _ of prepareFloors(g));
    while (g.time < 35 && g.winner === null) step(g, idle);
    return g.cars;
  };
  assert.deepEqual(play(false), play(true));
});
