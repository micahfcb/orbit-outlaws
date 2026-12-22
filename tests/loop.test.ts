import test from "node:test";
import assert from "node:assert/strict";
import { createLoop, steadyDt, turnBetween, TICK } from "../src/match/loop.ts";
import type { Game } from "../src/sim/types.ts";

const fake = () =>
  ({
    cars: Array.from({ length: 8 }, (_, id) => ({
      id,
      x: 0,
      y: 0,
      z: 0,
      a: 0,
    })),
  }) as unknown as Game;
/** Drive one car at 12 m/s and return how far it moved on screen in each frame. */
function drive(stamps: number[]) {
  const game = fake(),
    loop = createLoop();
  loop.reset(game);
  const moves: number[] = [];
  let shown = 0,
    ticks = 0;
  for (let i = 1; i < stamps.length; i++) {
    loop.advance(game, steadyDt((stamps[i] - stamps[i - 1]) / 1000), () => {
      game.cars[0].x += 12 * TICK;
      ticks++;
    });
    moves.push(loop.poses[0] - shown);
    shown = loop.poses[0];
  }
  return { moves: moves.slice(3), ticks };
}
const stamps = (hz: number, round: number, frames = 600) =>
  Array.from({ length: frames }, (_, i) =>
    round ? Math.round((i * 1000) / hz / round) * round : (i * 1000) / hz,
  );
for (const [hz, round] of [
  [60, 1],
  [60, 0.1],
  [59.94, 0],
  [120, 1],
  [120, 0.1],
  [50, 1],
  [90, 0.1],
] as const)
  test(`cars move evenly at ${hz} Hz with ${round} ms timestamps`, () => {
    const { moves } = drive(stamps(hz, round)),
      even = 12 / hz;
    // Without blending, 50 Hz alternates 0.2 and 0.4 m: 100% uneven.
    for (const m of moves)
      assert.ok(Math.abs(m - even) < even * 0.03, `${m} against ${even}`);
  });
test("time is neither lost nor invented", () => {
  for (const hz of [50, 60, 90, 120]) {
    const { ticks } = drive(stamps(hz, 0, hz * 10 + 1));
    assert.ok(Math.abs(ticks - 600) <= 1, `${hz} Hz ran ${ticks}`);
  }
});
test("heading blends the short way across the wrap", () => {
  assert.ok(Math.abs(turnBetween(3.1, -3.1) - (Math.PI * 2 - 6.2)) < 1e-9);
  const game = fake(),
    loop = createLoop();
  game.cars[0].a = 3.1;
  loop.reset(game);
  loop.advance(game, TICK / 2 + TICK * 0.25, () => {
    game.cars[0].a = -3.1;
  });
  const shown = loop.poses[2];
  assert.ok(shown >= 3.1 - 1e-6 && shown <= Math.PI * 2 - 3.1 + 1e-6);
});
test("a step that throws is spent, and the next frame carries on", () => {
  const game = fake(),
    loop = createLoop();
  loop.reset(game);
  assert.throws(() =>
    loop.advance(game, TICK, () => {
      throw new Error("bad");
    }),
  );
  assert.equal(
    loop.advance(game, TICK, () => {}),
    1,
  );
});
test("a stalled tab drops time instead of spiralling", () => {
  const game = fake(),
    loop = createLoop();
  loop.reset(game);
  assert.ok(loop.advance(game, 5, () => {}) <= 12);
  assert.ok(loop.advance(game, TICK, () => {}) <= 1);
});

test("height is blended like the position", () => {
  const game = fake();
  const loop = createLoop();
  loop.reset(game);
  const from = game.cars[0].y;
  loop.advance(game, TICK, () => void (game.cars[0].y += 1));
  assert.ok(loop.heights[0] > from && loop.heights[0] < from + 1);
});
