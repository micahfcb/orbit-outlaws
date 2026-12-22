import test from "node:test";
import assert from "node:assert/strict";
import { levels } from "../src/catalog.ts";
import {
  ALL_STARS,
  countStars,
  freshStats,
  nextArena,
  nextPace,
  observe,
  sharperRivals,
  STARS,
  starsFor,
} from "../src/match/progress.ts";
import type { Game, GameEvent } from "../src/sim/types.ts";

const over = (winner: number, me = {}) =>
  ({
    winner,
    cars: [{ id: 0, team: 0, hp: 50, fallen: false, ...me }],
  }) as unknown as Game;
const hit = (over: Partial<GameEvent>): GameEvent => ({
  kind: "hit",
  id: 4,
  x: 0,
  z: 0,
  damage: 40,
  panel: "rear",
  sourceId: 0,
  ...over,
});

test("three fixed goals and the trick give a star each", () => {
  const stats = freshStats();
  observe(stats, [hit({})]);
  assert.equal(countStars(starsFor(over(0), stats)), 3);
  assert.equal(starsFor(over(0), { ...stats, trick: true }), ALL_STARS);
  assert.equal(starsFor(over(1, { hp: 0 }), stats), STARS.rear);
  assert.equal(starsFor(over(-1, { fallen: true }), freshStats()), 0);
  assert.equal(starsFor(over(1), freshStats()), STARS.rolling);
});
test("only the child's own damaging rear ram earns the rear star", () => {
  for (const e of [
    hit({ sourceId: 2 }),
    hit({ panel: "side" }),
    hit({ damage: 0 }),
    hit({ kind: "bump" }),
    hit({ kind: "block" }),
  ]) {
    const stats = freshStats();
    observe(stats, [e]);
    assert.equal(stats.rears, 0, JSON.stringify(e));
  }
});
test("a knockout is credited to the child, for wrecks and for falls", () => {
  const stats = freshStats();
  observe(stats, [hit({}), { kind: "wreck", id: 4, x: 0, z: 0 }]);
  assert.deepEqual([stats.knockouts, stats.lastKnockoutMine], [1, true]);
  observe(stats, [{ kind: "fall", id: 5, x: 0, z: 0, sourceId: 0 }]);
  assert.equal(stats.knockouts, 2);
  observe(stats, [{ kind: "fall", id: 0, x: 0, z: 0, sourceId: 5 }]);
  assert.deepEqual([stats.knockouts, stats.lastKnockoutMine], [2, false]);
});
test("rivals follow the child up slowly and down faster", () => {
  let pace = nextPace({ challenge: 0.15, losses: 0 }, "win");
  assert.deepEqual(pace, { challenge: 0.2, losses: 0 });
  pace = nextPace(pace, "loss");
  assert.deepEqual(pace, { challenge: 0.1, losses: 1 });
  assert.equal(nextPace({ challenge: 0.6, losses: 1 }, "loss").challenge, 0.44);
  assert.deepEqual(nextPace({ challenge: 0.02, losses: 3 }, "loss"), {
    challenge: 0,
    losses: 4,
  });
  assert.equal(nextPace({ challenge: 0.98, losses: 0 }, "win").challenge, 1);
  assert.deepEqual(nextPace({ challenge: 0.5, losses: 1 }, "draw"), {
    challenge: 0.5,
    losses: 1,
  });
  assert.equal(
    nextPace({ challenge: 0.5, losses: 0 }, "win", "wrecked").challenge,
    0.5,
  );
  // Team-mates won, but the child still needs the edge guide.
  assert.equal(
    nextPace({ challenge: 0.5, losses: 0 }, "win", "fallen").challenge,
    0.46,
  );
  // A child who keeps winning is ahead of the pace.
  const third = nextPace({ challenge: 0.25, losses: 0 }, "win", "rolling", 3);
  assert.equal(third.challenge, 0.34);
});
test("the sharper cue appears only when a rise crosses a quarter", () => {
  assert.equal(sharperRivals(0.23, 0.31), true);
  assert.equal(sharperRivals(0.31, 0.39), false);
  assert.equal(sharperRivals(0.31, 0.21), false);
});
test("next leads to a stage without a star, then to one with a star to give", () => {
  const order = levels.map((l) => l.id);
  assert.equal(nextArena("lava", { lava: 1 }), order[1]);
  assert.equal(nextArena(order[1], { lava: 1, [order[2]]: 2 }), order[3]);
  assert.equal(nextArena(order[11], { [order[11]]: 1 }), "lava");
  const all = Object.fromEntries(order.map((id) => [id, ALL_STARS]));
  assert.equal(nextArena("lava", { ...all, void: 7 }), "void");
  assert.equal(nextArena("lava", all), order[1]);
  // A child who always presses the big button sees all twelve.
  const stars: Record<string, number> = {};
  let at = order[0];
  for (let i = 0; i < 12; i++) {
    stars[at] = 1;
    at = nextArena(at, stars);
  }
  assert.equal(Object.keys(stars).length, 12);
});
