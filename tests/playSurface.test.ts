import test from "node:test";
import assert from "node:assert/strict";
import { pointOnSurface, surfaceInsets, turnFor } from "../src/playSurface.ts";

test("wide and square windows stay unturned", () => {
  assert.equal(turnFor(1024, 600, 90), 0);
  assert.equal(turnFor(600, 600, 270), 0);
});

test("portrait windows keep the nearest known landscape heading", () => {
  assert.equal(turnFor(600, 1024, 0, 90), 90);
  assert.equal(turnFor(600, 1024, 0, 270), -90);
  assert.equal(turnFor(600, 1024, 270, 0), 90);
  assert.equal(turnFor(600, 1024, 90, 0), -90);
  assert.equal(turnFor(600, 1024, 180, 90), -90);
  assert.equal(turnFor(600, 1024, 180, 270), 90);
});

test("an upright window works without orientation hardware or history", () => {
  assert.equal(turnFor(900, 1100), 90);
  assert.equal(turnFor(390, 844, 0), 90);
  assert.equal(turnFor(390, 844, 180), -90);
});

test("point mapping keeps the same wheel center and steering direction", () => {
  const wide = { left: 30, top: 50, right: 180, bottom: 150 };
  const turned = { left: 30, top: 50, right: 130, bottom: 200 };
  for (const point of [
    pointOnSurface({ x: 105, y: 100 }, wide, 0),
    pointOnSurface({ x: 80, y: 125 }, turned, 90),
    pointOnSurface({ x: 80, y: 125 }, turned, -90),
  ])
    assert.deepEqual(point, { x: 75, y: 50 });

  assert.deepEqual(pointOnSurface({ x: 140, y: 115 }, wide, 0), {
    x: 110,
    y: 65,
  });
  assert.deepEqual(pointOnSurface({ x: 65, y: 160 }, turned, 90), {
    x: 110,
    y: 65,
  });
  assert.deepEqual(pointOnSurface({ x: 95, y: 90 }, turned, -90), {
    x: 110,
    y: 65,
  });
});

test("each physical inset follows its edge through either turn", () => {
  const physical = { top: 1, right: 2, bottom: 3, left: 4 };
  assert.deepEqual(surfaceInsets(physical, 0), physical);
  assert.deepEqual(surfaceInsets(physical, 90), {
    top: 2,
    right: 3,
    bottom: 4,
    left: 1,
  });
  assert.deepEqual(surfaceInsets(physical, -90), {
    top: 4,
    right: 1,
    bottom: 2,
    left: 3,
  });
});
