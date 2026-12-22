import test from "node:test";
import assert from "node:assert/strict";
import { MusicClock, musicStep, MUSIC_STEP } from "../src/music.ts";
test("original music has drums, chords, bass, melody and a stable 64-step loop", () => {
  const first = musicStep(0);
  for (const kind of ["kick", "hat", "bass", "lead", "pad"])
    assert.ok(first.some((n) => n.kind === kind));
  assert.ok(musicStep(2).some((n) => n.kind === "snare"));
  assert.notEqual(
    musicStep(0).find((n) => n.kind === "bass")?.note,
    musicStep(16).find((n) => n.kind === "bass")?.note,
  );
  assert.deepEqual(musicStep(0), musicStep(64));
  assert.ok(MUSIC_STEP > 0);
});
test("music clock starts once, pauses without emissions, resumes without catchup", () => {
  const clock = new MusicClock(),
    output: { step: number; time: number }[] = [];
  const emit = (step: number, time: number) => output.push({ step, time });
  clock.start(10);
  clock.start(10.02);
  clock.schedule(10, emit);
  assert.deepEqual(output, [{ step: 0, time: 10.04 }]);
  clock.stop();
  clock.schedule(40, emit);
  assert.equal(output.length, 1);
  clock.start(40);
  clock.schedule(40, emit);
  assert.equal(output.length, 2);
  assert.equal(output[1].step, 1);
  assert.equal(output[1].time, 40.04);
});
test("music clock discards a background stall rather than scheduling a burst", () => {
  const clock = new MusicClock();
  clock.start(0);
  let count = 0;
  clock.schedule(100, () => count++);
  assert.equal(count, 1);
});
test("the last cars add layers to the same phrase", () => {
  const calm = musicStep(3),
    hot = musicStep(3, 1);
  assert.deepEqual(hot.slice(0, calm.length), calm);
  assert.ok(hot.length > calm.length);
});
