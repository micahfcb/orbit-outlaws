import { STARS } from "../src/match/progress.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/store.js";
import {
  cleanPrefs,
  createPrefs,
  makeDefaults,
  totalStars,
  type Prefs,
} from "../src/prefs.ts";

const defaults = makeDefaults(false);
const load = (saved: string | null) =>
  createPrefs(
    createStore(defaults, {
      storage: { getItem: () => saved, setItem() {} },
      validate: (s: Partial<Prefs>) => cleanPrefs(s, defaults),
    } as never) as never,
  ).get();

test("a save from the first version keeps every choice and gains safe defaults", () => {
  const old = {
    arena: "ice",
    teams: false,
    walls: true,
    camera: "cockpit",
    sound: false,
    music: false,
    vehicle: 3,
    reduced: true,
    wins: 7,
    streak: 2,
    best: 4,
  };
  const p = load(JSON.stringify(old));
  assert.deepEqual({ ...p, ...old }, p);
  assert.deepEqual(
    [p.voice, p.stars, p.challenge, p.losses, p.learned],
    [true, {}, 0.15, 0, []],
  );
});
test("broken saves are repaired field by field", () => {
  const p = load(
    JSON.stringify({
      arena: "moon",
      vehicle: 99,
      wins: "x",
      teams: "yes",
      challenge: 40,
      stars: { lava: 31, moon: 7, ice: "2", frost: null },
      learned: ["steer", 4, "fly"],
    }),
  );
  assert.deepEqual(
    [p.arena, p.vehicle, p.wins, p.teams, p.challenge],
    ["lava", 0, 0, true, 1],
  );
  assert.deepEqual(p.stars, { lava: 15, ice: 2 });
  assert.equal(totalStars(p), 5);
  assert.deepEqual(p.learned, ["steer"]);
  for (const bad of [null, "", "{", "[]", "null", '{"stars":[],"learned":{}}'])
    assert.equal(load(bad).arena, "lava");
});
test("stars saved before the fourth goal keep their meaning", () => {
  const p = load('{"stars":{"lava":7,"ice":5}}');
  assert.deepEqual(p.stars, { lava: 7, ice: 5 });
  assert.deepEqual([STARS.win, STARS.rear, STARS.rolling], [1, 2, 4]);
  assert.equal(totalStars(p), 5);
});
test("changes are saved and announced once", () => {
  let saved = 0,
    heard = 0;
  const prefs = createPrefs({ load: () => defaults, save: () => saved++ });
  const stop = prefs.subscribe(() => heard++);
  prefs.set({ wins: 1 });
  stop();
  prefs.set({ wins: 2 });
  assert.deepEqual([saved, heard, prefs.get().wins], [2, 1, 2]);
});
