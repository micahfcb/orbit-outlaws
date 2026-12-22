import assert from "node:assert/strict";
import test from "node:test";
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
  type Arena,
} from "../src/game.ts";
import { LEVELS } from "../src/sim/rules.ts";
import { likeness, measure } from "./stageCheck.ts";

const ARENAS = Object.keys(LEVELS) as Arena[];

for (const arena of ARENAS)
  test(`${arena}: the layout keeps every rule`, () => {
    assert.deepEqual(measure(arena).wrong, []);
  });

test("no two stages look alike", () => {
  ARENAS.forEach((a, i) => {
    for (const b of ARENAS.slice(i + 1))
      assert.ok(
        likeness(a, b) < 0.8,
        `${a} and ${b}: ${likeness(a, b).toFixed(2)}`,
      );
  });
});

test("a stage is built once and shared", () => {
  assert.equal(getStage("lava"), getStage("lava"));
  assert.equal(startsOf("lava").length, 8);
});

test("height is exact on both sides of a ledge, and a ledge is no slope", () => {
  // The deck of Crumble Zone is 3 m high.
  const stage = getStage("crumble");
  let checked = 0;
  for (const line of stage.ledges)
    for (let i = 2; i + 2 < line.length; i += 4) {
      const [ax, az] = line[i - 1],
        [bx, bz] = line[i + 1];
      const l = Math.hypot(bx - ax, bz - az);
      // Left of the line is up.
      const nx = (bz - az) / l,
        nz = -(bx - ax) / l;
      const [x, z] = line[i];
      const up = heightAt(stage, x + nx * 0.3, z + nz * 0.3),
        down = heightAt(stage, x - nx * 0.3, z - nz * 0.3);
      assert.ok(up > down + 0.2, `${up} over ${down} at ${x}, ${z}`);
      const s = slopeAt(stage, x + nx * 0.3, z + nz * 0.3);
      assert.ok(Math.hypot(s.x, s.z) < 0.35);
      checked++;
    }
  assert.ok(checked > 20);
});

test("slope points uphill", () => {
  const stage = getStage("lava");
  assert.ok(slopeAt(stage, -8, 0).x > 0.05);
  assert.ok(slopeAt(stage, 8, 0).x < -0.05);
});

test("the floor falls phase by phase, with a warning before each", () => {
  for (const arena of ARENAS) {
    const stage = getStage(arena),
      game = createGame({ arena, teams: true, walls: false, seed: 1 });
    const { collapse, grid } = stage;
    if (!collapse) {
      game.time = 999;
      assert.deepEqual({ ...floorState(game) }, { fallen: 0, warning: 0 });
      continue;
    }
    assert.equal(collapse.count, Math.max(...grid.phase));
    for (let n = 1; n <= collapse.count; n++) {
      const at = collapse.start + (n - 1) * collapse.interval;
      game.time = at - 0.1;
      assert.deepEqual({ ...floorState(game) }, { fallen: n - 1, warning: n });
      // A place in the middle of the part that falls.
      let best = 0;
      grid.phase.forEach((p, i) => {
        if (p === n && grid.edge[i] > grid.edge[best]) best = i;
      });
      const x = grid.x0 + (best % grid.nx) * grid.step,
        z = grid.z0 + Math.floor(best / grid.nx) * grid.step;
      assert.ok(edgeAt(game, x, z) > 0);
      game.time = at + 0.1;
      assert.equal(floorState(game).fallen, n);
      assert.ok(edgeAt(game, x, z) < 0);
      assert.equal(edgeAt(game, x, z), edgeAfter(stage, n, x, z));
      assert.equal(
        outlinesAfter(stage, n).filter((o) => o.kind === "outer").length,
        1,
      );
    }
    game.config.walls = true;
    assert.deepEqual({ ...floorState(game) }, { fallen: 0, warning: 0 });
  }
});
