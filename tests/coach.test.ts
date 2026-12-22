import test from "node:test";
import assert from "node:assert/strict";
import { createCoach, type Lesson } from "../src/match/coach.ts";
import { createFocus, FALL_HOLD } from "../src/match/focus.ts";
import { getStage } from "../src/game.ts";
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
    time: 9,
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
    time: 9,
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
