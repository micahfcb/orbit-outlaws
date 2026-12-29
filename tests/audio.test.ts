import assert from "node:assert/strict";
import test from "node:test";
import { AudioRig, rearThreat } from "../src/audio.ts";
import { bake, patches, RATE } from "../src/audio/cues.ts";
import { scoreStep } from "../src/audio/score.ts";
import type { Car, Game } from "../src/sim/types.ts";

const config = { arena: "lava", teams: true, walls: false } as const;
const driver = {
  id: 0,
  team: 0,
  x: 0,
  y: 0,
  z: 0,
  a: 0,
  vx: 0,
  vz: -11,
  hp: 100,
} as Car;

test("rear warning picks the closest aligned rival and preserves its side", () => {
  const right = { ...driver, id: 1, team: 1, x: 1.5, z: 8, vz: -17 };
  const left = { ...right, id: 2, x: -1.2, z: 6 };
  const game = { config, cars: [driver, right, left] } as Game;
  const warning = { gain: 0, pan: 0, sourceId: -1 };
  rearThreat(game, warning);
  assert.ok(warning.gain > 0.7);
  assert.ok(warning.pan < 0);
  left.ghost = 1;
  rearThreat(game, warning);
  assert.ok(warning.pan > 0);
  left.ghost = 0;
  rearThreat(game, warning, left.id);
  assert.equal(warning.sourceId, right.id);
});

test("rear warning catches a closing flank before it reaches the rear", () => {
  const rival = {
    ...driver,
    id: 1,
    team: 1,
    x: 8.5,
    z: 1,
    a: -Math.PI / 2,
    vx: -13,
    vz: -12,
  };
  const game = { config, cars: [driver, rival] } as Game;
  const warning = { gain: 0, pan: 0, sourceId: -1 };
  rearThreat(game, warning);
  assert.equal(warning.sourceId, 1);
  assert.ok(warning.pan > 0);
  rival.vx = 13;
  rearThreat(game, warning);
  assert.equal(warning.gain, 0);
});

test("rear warning ignores rivals outside the driver's immediate path", () => {
  const rival = { ...driver, id: 1, team: 1, x: 1.5, z: 8, vz: -17 };
  const warning = { gain: 1, pan: -1, sourceId: -1 };
  for (const variant of [
    { team: 0 },
    { ghost: 0.5 },
    { hp: 0 },
    { fallen: true },
    { freeze: 0.5 },
    { z: -8 },
    { z: 18 },
    { x: 6 },
    { vz: -11 },
    { a: Math.PI },
    { y: 3 },
  ]) {
    rearThreat(
      { config, cars: [driver, { ...rival, ...variant }] } as Game,
      warning,
    );
    assert.deepEqual(
      warning,
      { gain: 0, pan: 0, sourceId: -1 },
      JSON.stringify(variant),
    );
  }
});

test("the score adds action layers and drops to the pad in the quiet bar", () => {
  const hear = (
    step: number,
    phrase: number,
    heat: number,
    arena: Game["config"]["arena"] = "lava",
  ) => {
    const cues: string[] = [];
    scoreStep(arena, step, phrase, heat, (cue) => cues.push(cue));
    return cues;
  };
  assert.ok(hear(0, 0, 1).includes("kick"));
  assert.ok(!hear(0, 0, 0).includes("kick"));
  assert.ok(!hear(7, 0, 1).includes("kick"));
  assert.ok(hear(7, 0, 2).includes("kick"));
  assert.deepEqual(hear(56, 1, 2), ["padTone", "padTone"]);
  assert.ok(hear(0, 0, 1, "lava").includes("brass"));
  assert.ok(hear(0, 0, 1, "comet").includes("pulse"));
  assert.ok(hear(0, 0, 1, "ice").includes("lead"));
});

test("every baked take starts and ends at zero and contains finite samples", () => {
  const context = {
    createBuffer(_channels: number, length: number, rate: number) {
      const pcm = new Float32Array(length);
      assert.equal(rate, RATE);
      return { getChannelData: () => pcm } as unknown as AudioBuffer;
    },
  };
  for (const cue of Object.keys(patches) as (keyof typeof patches)[]) {
    for (let take = 0; take < (patches[cue][2] ?? 1); take++) {
      const data = bake(context, cue, take).getChannelData(0);
      assert.equal(data[0], 0, cue);
      assert.equal(data.at(-1), 0, cue);
      let peak = 0;
      for (const sample of data) peak = Math.max(peak, Math.abs(sample));
      assert.ok(Math.abs(peak - patches[cue][0]) < 0.001, cue);
    }
  }
});

test("events and mode changes before unlock leave the rig silent", () => {
  const rig = new AudioRig();
  rig.stage("playing");
  rig.settings(true, true);
  rig.count(1);
  rig.crumble(false);
  rig.nextStage();
  assert.equal(rig.ctx, null);
  assert.equal(rig.voices, 0);
  rig.dispose();
});
