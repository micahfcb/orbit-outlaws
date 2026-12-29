import test from "node:test";
import assert from "node:assert/strict";
import { createCoach, type Lesson } from "../src/match/coach.ts";
import { createFocus, FALL_HOLD } from "../src/match/focus.ts";
import { createGame, getStage } from "../src/game.ts";
import { createPowerReady } from "../src/match/powerReady.ts";
import type { Game } from "../src/sim/types.ts";

const game = () =>
  ({
    cars: Array.from({ length: 8 }, (_, id) => ({
      id,
      team: id < 4 ? 0 : 1,
      hp: 100,
      fallen: false,
      fuel: 0,
      power: null,
      boosting: false,
      freeze: 0,
    })),
  }) as unknown as Game;
const run = (
  coach: ReturnType<typeof createCoach>,
  g: Game,
  steer: number,
  seconds: number,
) => {
  let cue = null;
  for (let t = 0; t < seconds; t += 1 / 60)
    cue = coach.update(g, steer, true, 1 / 60);
  return cue;
};
test("hints come one at a time and leave once done", () => {
  const g = game(),
    learned: Lesson[] = [],
    coach = createCoach([], (l) => learned.push(l));
  assert.equal(run(coach, g, 0, 1), "steer");
  assert.equal(run(coach, g, 1, 0.6), null);
  assert.equal(run(coach, g, 0, 1), "rear");
  g.cars[0].fuel = 20;
  g.cars[0].power = "shield";
  assert.equal(run(coach, g, 0, 0.1), "turbo");
  g.cars[0].boosting = true;
  assert.equal(run(coach, g, 0, 0.1), null);
  g.cars[0].boosting = false;
  assert.equal(run(coach, g, 0, 1), "power");
  coach.done("power");
  coach.done("rear");
  assert.equal(run(coach, g, 0, 2), null);
  assert.deepEqual(learned, ["steer", "turbo", "power", "rear"]);
});
test("known lessons never return, and an undone rear hint rests", () => {
  const all = createCoach(["steer", "rear", "turbo", "power"], () => {});
  assert.equal(run(all, game(), 0, 30), null);
  const coach = createCoach(["steer"], () => {});
  assert.equal(run(coach, game(), 0, 5), "rear");
  assert.equal(run(coach, game(), 0, 4), null);
});
test("the camera stays on the falling child, then finds a friend", () => {
  const g = game(),
    focus = createFocus();
  g.cars[0].fallen = true;
  g.cars[1].hp = 0;
  focus.update(g, FALL_HOLD - 0.1);
  assert.equal(focus.id, 0);
  focus.update(g, 0.2);
  assert.equal(focus.id, 2);
  assert.equal(focus.away, true);
});
test("the stage hints show once each, after the controls are known", () => {
  const stage = getStage("meteor"),
    block = stage.solids[0],
    learned: string[] = [];
  const coach = createCoach(
    ["steer", "rear", "turbo", "power"],
    (lesson) => learned.push(lesson),
    stage,
  );
  const me = { x: block.x + 9, z: block.z, y: 0, a: 0, hp: 100 };
  const game = {
    time: 7,
    cars: [{ ...me, freeze: 0, fuel: 0 }],
  } as unknown as Game;
  let shown = 0;
  for (let i = 0; i < 600; i++)
    if (coach.update(game, 0, true, 1 / 60) === "cover") shown++;
  assert.ok(shown > 150 && shown < 220, `${shown} frames`);
  assert.deepEqual(learned, ["cover"]);
});

test("a stage hint that another lesson interrupts does not come back", () => {
  const stage = getStage("meteor"),
    block = stage.solids[0],
    me = {
      x: block.x + 9,
      z: block.z,
      y: 0,
      a: 0,
      hp: 100,
      freeze: 0,
      fuel: 0,
    };
  const game = {
    time: 7,
    cars: [{ ...me, power: null }],
  } as unknown as Game;
  const coach = createCoach(["steer", "rear", "turbo"], () => {}, stage);
  const seen: string[] = [];
  for (let i = 0; i < 900; i++) {
    if (i === 60) game.cars[0].power = "shield";
    const cue = coach.update(game, 0, true, 1 / 60) ?? "-";
    if (cue !== seen.at(-1)) seen.push(cue);
  }
  assert.equal(seen.filter((c) => c === "cover").length, 1, seen.join());
  assert.ok(seen.includes("power"));
});

test("Repair only becomes ready and invites a tap once the car has damage", () => {
  const g = createGame({ arena: "lava", teams: false, walls: false, seed: 1 });
  const me = g.cars[0],
    ready = createPowerReady(),
    coach = createCoach(["steer", "rear", "turbo"], () => {});
  const read = () => {
    ready.update(g);
    return [ready.ready, coach.update(g, 0, true, 1 / 60, ready.coach)];
  };
  me.power = "repair";
  assert.deepEqual(read(), [false, null]);
  me.hp = 75;
  assert.deepEqual(read(), [true, "power"]);
  me.hp = 100;
  assert.deepEqual(read(), [false, null]);
});

test("Freeze's lamp holds each state while the hand never points without a target", () => {
  const g = createGame({ arena: "ice", teams: false, walls: false, seed: 1 });
  const [me, rival] = g.cars;
  for (const other of g.cars.slice(2)) other.ghost = 2;
  Object.assign(me, { power: "freeze", a: 0, x: rival.x, z: rival.z + 3 });
  const ready = createPowerReady();
  const see = (time: number, a: number) => {
    g.time = time;
    me.a = a;
    ready.update(g);
    return [ready.ready, ready.coach];
  };
  assert.deepEqual(see(0, 0), [true, true]);
  assert.deepEqual(see(0.1, Math.PI), [true, false]);
  assert.deepEqual(see(0.4, 0), [true, false]);
  assert.deepEqual(see(0.59, Math.PI), [true, false]);
  assert.deepEqual(see(0.6, Math.PI), [false, false]);
  assert.deepEqual(see(1, 0), [false, false]);
  assert.deepEqual(see(1.2, 0), [true, true]);
  // A refused press puts the lamp out at once, and it stays out for a moment.
  ready.refuse(1.3);
  assert.deepEqual([ready.ready, ready.coach], [false, false]);
  assert.deepEqual(see(1.8, 0), [false, false]);
  assert.deepEqual(see(1.9, 0), [true, true]);
});

test("the steering hand returns at eight seconds idle and leaves on the first turn", () => {
  const g = game(),
    coach = createCoach(["steer", "rear", "turbo"], () => {});
  const me = g.cars[0];
  me.power = "shield";
  const see = (time: number, steer = 0, driving = true) => {
    g.time = time;
    return coach.update(g, steer, driving, 1 / 60);
  };
  assert.equal(see(7.99), "power");
  assert.equal(see(8, 0, false), null);
  assert.equal(see(8), "steer");
  me.freeze = 1;
  assert.equal(see(8.5), null);
  me.freeze = 0;
  assert.equal(see(9, 0.6), "power");
  assert.equal(see(27.99), "power");
  assert.equal(see(28), "steer");
  me.hp = 0;
  assert.equal(see(29), null);
  me.hp = 100;
  me.fallen = true;
  assert.equal(see(30), null);
});
