import test from "node:test";
import assert from "node:assert/strict";
import { levels } from "../src/catalog.ts";
import { createGame, edgeAfter, getStage } from "../src/game.ts";
import { fromSolid } from "../src/sim/ground.ts";
import { createTrick, trickOf, type Trick } from "../src/match/tricks.ts";
import type { Stage } from "../src/sim/stage.ts";
import type { Arena, Game, GameEvent } from "../src/sim/types.ts";

const STEP = 1 / 60;
/** One round of scripted events. `at` runs until one event list, `floor` is the floor state. */
function watch(trick: Trick, arena: Arena, walls = false) {
  const game: Game = createGame({
      arena,
      walls,
      teams: true,
      vehicle: 0,
      challenge: 0.15,
    }),
    stage = getStage(arena),
    seen = createTrick(trick, stage);
  return {
    game,
    stage,
    remaining: () => seen.remaining(game.time),
    at(seconds: number, events: GameEvent[] = [], fallen = 0, warning = 0) {
      game.time += seconds - STEP;
      game.events = [];
      const early = seen.observe(game, { fallen, warning });
      game.time += STEP;
      game.events = events;
      return early || seen.observe(game, { fallen, warning });
    },
  };
}
const ram = (over: Partial<GameEvent> = {}): GameEvent => ({
  kind: "hit",
  id: 5,
  sourceId: 0,
  damage: 20,
  panel: "side",
  x: 0,
  z: 0,
  ...over,
});

test("every stage has what its trick needs", () => {
  const needs: Record<Trick, (s: Stage) => boolean> = {
    dive: (s) => {
      const floor = [...s.grid.height].filter((_, i) => s.grid.edge[i] > 0);
      return Math.max(...floor) - Math.min(...floor) > 2;
    },
    pad: (s) => s.pads.length > 0,
    bounce: (s) => s.solids.some((b) => b.bouncy),
    crash: (s) => s.solids.some((b) => !b.bouncy),
    flee: (s) => !!s.collapse,
  };
  for (const { id } of levels)
    for (const walls of [false, true]) {
      const trick = trickOf(id, walls);
      assert.ok(needs[trick](getStage(id)), `${id} ${trick}`);
      assert.ok(!walls || trick !== "flee", `${id}: walls hold the floor`);
    }
});
test("from above: only the child's own damaging ram out of a drop", () => {
  const { at } = watch("dive", "crumble");
  assert.ok(!at(1, [ram({ dive: 0.1 })]));
  assert.ok(!at(1, [ram({ dive: 1, damage: 0 })]));
  assert.ok(!at(1, [ram({ dive: 1, sourceId: 3 })]));
  assert.ok(at(1, [ram({ dive: 0.6 })]));
  assert.ok(!at(1, [ram({ dive: 0.6 })]), "once a round");
});
test("from above: a ram just after a leap off a ledge counts too", () => {
  /** Drives off a drop of `deep` metres, lands, and rams `later` seconds after the edge. */
  const leap = (deep: number, later: number) => {
    const { at, game } = watch("dive", "crumble"),
      me = game.cars[0];
    Object.assign(me, { y: 3, air: false });
    at(1);
    Object.assign(me, { y: 3 - deep, air: true });
    at(0.4);
    me.air = false;
    return at(later - 0.4, [ram({ dive: 0 })]);
  };
  assert.ok(leap(3, 1.3));
  assert.ok(!leap(3, 1.8), "too late");
  assert.ok(!leap(0.4, 1), "a bump in the floor is no ledge");
});
test("pad and bounce: only the driver's trigger starts a three-second sign", () => {
  for (const [trick, kind] of [
    ["pad", "pad"],
    ["bounce", "bounce"],
  ] as const) {
    const { at, remaining } = watch(trick, "comet");
    const help = (id: number): GameEvent => ({ kind, id, x: 0, z: 0 });
    assert.ok(!at(1, [ram()]));
    assert.ok(!at(1, [help(3)]));
    assert.equal(remaining(), 0);
    assert.ok(!at(1, [ram()]), "a rival's pad does not count");
    assert.ok(!at(1, [help(0)]));
    assert.equal(remaining(), 1);
    at(1.5);
    assert.equal(remaining(), 0.5);
    assert.ok(!at(1.6, [ram()]));
    assert.equal(remaining(), 0);
    assert.ok(!at(1, [help(0)]));
    assert.ok(at(2.9, [ram()]));
    assert.equal(remaining(), 0);
  }
});
test("block smash: the rammed rival must reach a block, not the barrier", () => {
  const { at, stage } = watch("crash", "ice");
  const s = stage.solids.find((b) => !b.bouncy)!;
  const thud = (id: number, x: number, z: number): GameEvent => ({
    kind: "thud",
    id,
    x,
    z,
  });
  let far = { x: 0, z: 0 };
  for (let x = -60; x < 60; x += 3)
    if (stage.solids.every((b) => fromSolid(b, x, 0) > 6)) far = { x, z: 0 };
  assert.ok(!at(1, [thud(5, s.x, s.z)]), "without a ram");
  assert.ok(!at(1, [ram()]));
  assert.ok(!at(0.5, [thud(5, far.x, far.z)]), "not at a block");
  assert.ok(!at(0.1, [thud(6, s.x, s.z)]), "another car");
  assert.ok(!at(2, [thud(5, s.x, s.z)]), "too late");
  assert.ok(!at(1, [ram()]));
  assert.ok(at(0.5, [thud(5, s.x, s.z)]));
});
test("quick escape: on the shaking floor, off in time, and still in when it falls", () => {
  const spots = (stage: Stage) => {
    let on = { x: 0, z: 0 },
      safe = { x: 0, z: 0 };
    for (let x = -70; x <= 70; x += 2)
      for (let z = -70; z <= 70; z += 2) {
        const after = edgeAfter(stage, 1, x, z);
        if (after > 4) safe = { x, z };
        if (after < -2 && edgeAfter(stage, 0, x, z) > 2) on = { x, z };
      }
    return { on, safe };
  };
  const tryOut = (onIt: boolean, away: boolean, out = false) => {
    const { game, stage, at } = watch("flee", "eclipse"),
      { on, safe } = spots(stage),
      me = game.cars[0];
    Object.assign(me, onIt ? on : safe);
    assert.ok(!at(1, [], 0, 1));
    Object.assign(me, away ? safe : on, { fallen: out });
    assert.ok(!at(1, [], 0, 1));
    return at(1, [], 1, 0);
  };
  assert.equal(tryOut(true, true), true);
  assert.equal(tryOut(false, true), false);
  assert.equal(tryOut(true, false), false);
  assert.equal(tryOut(true, true, true), false);
});
