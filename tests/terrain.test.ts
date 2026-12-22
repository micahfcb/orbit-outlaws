import test from "node:test";
import assert from "node:assert/strict";
import { getStage, heightAt } from "../src/game.ts";
import { levels } from "../src/catalog.ts";
import {
  coverNear,
  createTerrain,
  ledgeAhead,
  type TerrainKind,
} from "../src/match/terrain.ts";
import type { Car, Game } from "../src/sim/types.ts";
import { traitsOf } from "../src/stageTraits.ts";

const car = (over: Partial<Car> = {}): Car =>
  ({
    id: 0,
    x: 0,
    z: 0,
    y: 0,
    a: 0,
    vx: 0,
    vz: 0,
    air: false,
    fallen: false,
    ...over,
  }) as Car;
const world = (me: Car): Game => ({ cars: [me], time: 1 }) as unknown as Game;

/** Places just above a real ledge, looking over it. */
function overLedge(arena: Parameters<typeof getStage>[0]) {
  const stage = getStage(arena);
  for (const ledge of stage.ledges)
    for (let i = 1; i < ledge.length - 1; i++) {
      const [x, z] = ledge[i],
        dx = ledge[i + 1][0] - ledge[i - 1][0],
        dz = ledge[i + 1][1] - ledge[i - 1][1],
        l = Math.hypot(dx, dz);
      // Upper level on the left when walked in order, so down is to the right.
      const nx = -dz / l,
        nz = dx / l;
      const top = car({ x: x - nx * 9, z: z - nz * 9, a: Math.atan2(nx, -nz) });
      top.y = heightAt(stage, top.x, top.z);
      const foot = heightAt(stage, x + nx * 2, z + nz * 2);
      if (Math.abs(heightAt(stage, x - nx * 2, z - nz * 2) - top.y) > 0.3)
        continue;
      if (top.y - foot > 2) return { stage, top, nx, nz };
    }
  throw new Error("no ledge");
}

test("a ledge ahead is seen from above, never from below", () => {
  for (const arena of ["crumble", "reactor", "core"] as const) {
    const { stage, top, nx, nz } = overLedge(arena);
    assert.equal(ledgeAhead(stage, top), true, arena);
    const below = {
      ...top,
      x: top.x + nx * 18,
      z: top.z + nz * 18,
      a: top.a + Math.PI,
    };
    assert.equal(ledgeAhead(stage, below), false, "a wall is no jump");
  }
  assert.equal(ledgeAhead(getStage("lava"), car({ x: 0, z: 0 })), false);
});
test("leaving a ledge and landing are each told once", () => {
  const { stage, top, nx, nz } = overLedge("crumble");
  const told: [TerrainKind, number][] = [];
  const terrain = createTerrain(1),
    me = { ...top },
    game = world(me),
    tick = () => {
      game.time += 1 / 60;
      terrain.observe(game, (kind, _car, size) => told.push([kind, size]));
    };
  terrain.reset(stage, game);
  tick();
  me.x += nx * 12;
  me.z += nz * 12;
  me.air = true;
  for (let i = 0; i < 5; i++) {
    me.y -= 0.3;
    tick();
  }
  me.air = false;
  me.y = heightAt(stage, me.x, me.z);
  tick();
  tick();
  assert.deepEqual(
    told.map(([k]) => k),
    ["leap", "land"],
  );
  assert.ok(told[1][1] > 2 && told[1][1] < 4, `drop ${told[1][1]}`);
});
test("the crest of a hill makes no leap, and without a stage nothing happens", () => {
  const stage = getStage("lava"),
    me = car({ y: heightAt(stage, 0, 0) }),
    game = world(me),
    terrain = createTerrain(1),
    fail = () => assert.fail("too eager");
  terrain.reset(stage, game);
  me.air = true;
  me.y += 0.2;
  terrain.observe(game, fail);
  me.air = false;
  me.y -= 0.2;
  terrain.observe(game, fail);
  terrain.reset(null, game);
  me.air = true;
  me.y = 9;
  terrain.observe(game, fail);
});
test("every stage says what is special about it in one to three pictures", () => {
  const traits = Object.fromEntries(
    levels.map((l) => [
      l.id,
      traitsOf(getStage(l.id), l.traits.includes("slippery")),
    ]),
  );
  for (const [arena, t] of Object.entries(traits))
    assert.ok(t.length >= 1 && t.length <= 3, `${arena} has ${t.length}`);
  assert.ok(traits.crumble.includes("crumbles"));
  assert.ok(traits.crumble.includes("jump"));
  assert.ok(traits.comet.includes("pads"));
  assert.ok(traits.lava.includes("hill"));
});
test("cover is a block close by, never a bumper", () => {
  const block = getStage("meteor").solids[0],
    bumper = getStage("comet").solids[0];
  assert.equal(
    coverNear(getStage("meteor"), car({ x: block.x + 8, z: block.z })),
    true,
  );
  assert.equal(
    coverNear(getStage("comet"), car({ x: bumper.x + 5, z: bumper.z })),
    false,
  );
});
