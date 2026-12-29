import test from "node:test";
import assert from "node:assert/strict";
import { createControls } from "../src/match/controls.ts";

test("touch turbo pushes on the first tick", () => {
  const c = createControls();
  c.turboDown(1, 0);
  assert.equal(c.input.turbo, true);
});
test("a tap leaves one burst, a hold ends on release", () => {
  const c = createControls();
  c.turboDown(1, 0);
  c.turboUp(1, 90);
  assert.deepEqual([c.input.turbo, c.input.tap], [false, true]);
  c.spent();
  assert.equal(c.input.tap, false);
  c.turboDown(2, 1000);
  c.turboUp(2, 1900);
  assert.deepEqual([c.input.turbo, c.input.tap], [false, false]);
});
test("two thumbs work at once and stay apart", () => {
  const c = createControls();
  c.wheelDown(1, 0.8);
  c.turboDown(2, 0);
  c.wheelUp(2);
  assert.equal(c.target, 0.8);
  c.turboUp(1, 500);
  assert.equal(c.input.turbo, true);
  assert.equal(c.wheelDown(3, -1), false);
  assert.equal(c.target, 0.8);
  c.wheelUp(1);
  assert.equal(c.target, 0);
  assert.equal(c.input.turbo, true);
});
test("a cancelled touch stops turbo without a burst", () => {
  const c = createControls();
  c.turboDown(4, 0);
  c.turboUp(4, 50, true);
  assert.deepEqual([c.input.turbo, c.input.tap], [false, false]);
});
test("steering reaches 90% of the thumb within five 60 Hz frames", () => {
  const c = createControls();
  c.wheelDown(1, 1);
  for (let i = 0; i < 5; i++) c.frame(1 / 60);
  assert.ok(c.input.steer > 0.9, String(c.input.steer));
});
test("keyboard steers, boosts, and holds with touch turbo", () => {
  const c = createControls();
  c.keyDown("a", 0);
  assert.equal(c.target, -1);
  c.keyDown("d", 0);
  assert.equal(c.target, 0);
  c.keyUp("a", 900);
  assert.equal(c.target, 1);
  c.keyDown(" ", 0);
  c.turboDown(1, 0);
  c.keyUp(" ", 900);
  assert.equal(c.input.turbo, true);
  c.clear();
  assert.deepEqual(c.input, {
    steer: 0,
    turbo: false,
    tap: false,
    power: false,
  });
});
test("a quick space press is a burst, even between two ticks", () => {
  const c = createControls();
  c.keyDown(" ", 1000);
  c.keyUp(" ", 1005);
  assert.deepEqual([c.input.turbo, c.input.tap], [false, true]);
  c.spent();
  c.keyDown(" ", 2000);
  c.keyDown(" ", 2400);
  c.keyUp(" ", 2410);
  assert.equal(c.input.tap, false, "a held key is not a tap");
});

test("both empty buttons queue one action for a charge within 150 ms", () => {
  for (const [age, accepted] of [
    [149, true],
    [150, true],
    [151, false],
  ] as const) {
    const c = createControls();
    c.turboDown(1, 1000);
    c.turboUp(1, 1001);
    c.firePower({ at: 1000 }, false);
    c.prepareTick(1100, false, false, false);
    assert.deepEqual([c.input.tap, c.input.power], [false, false]);
    c.spent();
    c.prepareTick(1000 + age, false, false, true);
    assert.deepEqual([c.input.tap, c.input.power], [accepted, accepted]);
    c.spent();
    c.prepareTick(1200, true, true, false);
    assert.deepEqual([c.input.tap, c.input.power], [false, false]);
  }
});

test("cancel clears just its queued control and other pointers cannot release Turbo", () => {
  const c = createControls();
  c.firePower({ at: 1000, pointer: 2 }, false);
  c.turboDown(1, 1000);
  assert.equal(c.turboDown(3, 1001), false);
  c.turboUp(3, 1002, true);
  assert.equal(c.turboPressed, true);
  c.cancelPower(3);
  c.prepareTick(1100, false, false, true);
  assert.deepEqual([c.input.turbo, c.input.power], [true, true]);
  c.cancelPower(2);
  c.turboUp(1, 1101, true);
  c.prepareTick(1102, false, false, true);
  assert.deepEqual(
    [c.input.turbo, c.input.tap, c.input.power],
    [false, false, false],
  );
});
