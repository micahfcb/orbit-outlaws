import test from "node:test";
import assert from "node:assert/strict";
import { goalResult, nextGoal } from "../src/match/goalResult.ts";
import { canPressAgain } from "../src/match/retry.ts";

test("round stars take precedence over small saved marks and only open goals beckon", () => {
  assert.equal(goalResult("win", 2, 7), "saved");
  assert.equal(goalResult("rear", 2, 7), "earned");
  assert.equal(goalResult("rolling", 2, 7), "saved");
  assert.equal(goalResult("trick", 2, 7), "open");
  assert.equal(nextGoal(2, 7), "trick");
  assert.equal(nextGoal(0, 15), undefined);
});

test("Again ignores a pre-fall press and requires a new press at least 500 ms later", () => {
  assert.equal(canPressAgain(1000, 990), false);
  assert.equal(canPressAgain(1000, 1499), false);
  assert.equal(canPressAgain(1000, 1500), true);
  assert.equal(canPressAgain(null, 0), true);
});
