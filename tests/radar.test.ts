import test from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../src/game.ts";
import {
  bearing,
  radarPosition,
  radarVisible,
  watchedCar,
} from "../src/radar.ts";

const game = () => createGame({ arena: "lava", teams: true, walls: false });
test("radar rotates a right-facing driver nose upward and right side rightward", () => {
  const ahead = radarPosition(10, 0, Math.PI / 2, 1);
  assert.ok(Math.abs(ahead.x - 80) < 1e-8);
  assert.equal(ahead.y, 70);
  const right = radarPosition(0, 10, Math.PI / 2, 1);
  assert.equal(right.x, 90);
  assert.ok(Math.abs(right.y - 80) < 1e-8);
});
test("radar omits fallen and ghost rivals while retaining ghost allies and wrecks", () => {
  const g = game(),
    focus = g.cars[0],
    rival = g.cars[4],
    ally = g.cars[1];
  rival.ghost = 2;
  ally.ghost = 2;
  assert.equal(radarVisible(rival, focus), false);
  assert.equal(radarVisible(ally, focus), true);
  ally.hp = 0;
  assert.equal(radarVisible(ally, focus), true);
  ally.fallen = true;
  assert.equal(radarVisible(ally, focus), false);
});
test("spectator radar follows the same surviving allied car as camera selection", () => {
  const g = game();
  assert.equal(watchedCar(g).id, 0);
  g.cars[0].fallen = true;
  g.cars[1].hp = 0;
  assert.equal(watchedCar(g).id, 2);
  for (const c of g.cars) if (c.team === 0) c.fallen = true;
  assert.equal(watchedCar(g).id, 4);
});
test("bearing is 0 ahead, positive to the right, and wraps", () => {
  assert.ok(Math.abs(bearing(0, 0, 0, 0, -5)) < 1e-9);
  assert.ok(Math.abs(bearing(0, 0, 0, 5, 0) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(bearing(0, 0, 3, 0, 5) - (Math.PI - 3)) < 1e-9);
});
