import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, type MatchAudio, type Sim } from "../src/match/match.ts";
import { createPrefs, makeDefaults, type Prefs } from "../src/prefs.ts";
import type { Frame } from "../src/scene/contract.ts";
import { getStage } from "../src/game.ts";
import type { Stage } from "../src/sim/stage.ts";
import type { Arena, Car, Game, GameEvent } from "../src/sim/types.ts";

/** A tiny scripted simulation. `script` runs inside each step. */
function setup(
  over: Partial<Prefs> = {},
  prepare = () => Promise.resolve(),
  stageOf?: (arena: Arena) => Stage | null,
) {
  const world = {
    script: (_g: Game) => {},
    rendered: [] as { view: string; focus: number; dt: number }[],
    steps: 0,
    renderFails: 0,
    floor: { fallen: 0, warning: 0 },
  };
  const sim: Sim = {
    createGame: (config) => ({
      config,
      time: 0,
      winner: null,
      events: [],
      cars: Array.from(
        { length: 8 },
        (_, id) =>
          ({
            id,
            team: id < 4 ? 0 : 1,
            x: id * 5,
            z: 20,
            a: 0,
            vx: 0,
            vz: 0,
            hp: 100,
            fallen: false,
            fuel: 0,
            power: null,
            shield: 0,
            ghost: 0,
            freeze: 0,
            magnet: 0,
            boosting: false,
          }) as unknown as Car,
      ),
    }),
    step(game) {
      world.steps++;
      game.time += 1 / 60;
      game.events = [];
      world.script(game);
    },
    floorState: () => world.floor,
  };
  const silent = new Proxy({}, { get: () => () => {} }) as MatchAudio;
  const prefs = createPrefs({
    load: () => ({ ...makeDefaults(false), ...over }),
    save() {},
  });
  const match = createMatch({
    sim,
    prefs,
    stageOf,
    audio: silent,
    voice: { say() {}, unlock() {}, stop() {} },
  });
  match.attach({
    render(f: Frame) {
      if (world.renderFails-- > 0) throw new Error("render");
      world.rendered.push({ view: f.view, focus: f.focus, dt: f.dt });
    },
    prepare,
    dispose() {},
  });
  let now = 1000;
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++)
      match.frame((now += 1000 / 60));
  };
  const start = async () => {
    match.frame((now += 16));
    match.play();
    await Promise.resolve();
    await Promise.resolve();
    run(2.6);
    assert.equal(match.hud().screen, "playing");
  };
  return { world, sim, match, prefs, run, start, clock: () => now };
}
const emit = (game: Game, ...events: GameEvent[]) => {
  game.events = events;
};

test("a won round plays the outro, then shows and saves the stars", async () => {
  const { world, match, prefs, run, start } = setup();
  await start();
  world.script = (g) => {
    emit(
      g,
      {
        kind: "hit",
        id: 4,
        x: 0,
        z: 0,
        damage: 40,
        panel: "rear",
        sourceId: 0,
      },
      { kind: "wreck", id: 4, x: 0, z: 0, sourceId: 0 },
    );
    g.winner = 0;
  };
  run(0.1);
  assert.equal(match.hud().screen, "outro");
  match.skipOutro();
  assert.equal(match.hud().screen, "outro", "too early to skip");
  // Slow motion on the child's own final knockout.
  assert.ok(world.rendered.at(-1)!.dt < 0.006);
  assert.equal(world.rendered.at(-1)!.view, "outro");
  run(1);
  match.skipOutro();
  assert.equal(match.hud().screen, "result");
  assert.deepEqual(prefs.get().stars, { lava: 7 });
  assert.deepEqual(
    [prefs.get().wins, prefs.get().challenge, match.hud().result?.fresh],
    [1, 0.2, 7],
  );
});
test("reduced motion has no slow motion, and the outro ends by itself", async () => {
  const { world, match, run, start } = setup({ reduced: true });
  await start();
  world.script = (g) => {
    emit(g, { kind: "wreck", id: 4, x: 0, z: 0, sourceId: 0 });
    g.winner = 0;
  };
  run(0.1);
  assert.ok(world.rendered.at(-1)!.dt > 0.016);
  run(2.6);
  assert.equal(match.hud().screen, "result");
});
test("after a fall the camera waits, then follows a friend, then time doubles", async () => {
  const { world, match, prefs, run, start } = setup({ challenge: 0.5 });
  await start();
  match.round.current.cars[0].fallen = true;
  run(1.4);
  assert.deepEqual([match.focus, match.hud().fallen], [0, true]);
  run(0.3);
  assert.equal(match.focus, 1);
  let before = world.steps;
  run(1);
  assert.equal(world.steps - before, 60);
  run(1);
  before = world.steps;
  run(1);
  assert.equal(world.steps - before, 120);
  assert.equal(match.hud().fast, true);
  // Leaving for a new round after being out makes the next one kinder.
  match.play();
  assert.equal(prefs.get().challenge, 0.4);
  assert.equal(match.round.current.config.challenge, 0.4);
  assert.equal(match.hud().fallen, false);
});
test("bad frames are skipped, and only a lasting failure stops the game", async () => {
  const { world, match, run, start } = setup();
  const quiet = console.error;
  console.error = () => {};
  try {
    await start();
    let fails = 3;
    world.script = () => {
      if (fails-- > 0) throw new Error("step");
    };
    world.renderFails = 2;
    const t = match.round.current.time;
    run(1);
    assert.equal(match.hud().error, "");
    assert.ok(match.round.current.time > t + 0.9);
    world.renderFails = 1e9;
    run(1);
    assert.notEqual(match.hud().error, "");
  } finally {
    console.error = quiet;
  }
});
test("GO waits for a slow scene, but never longer than three seconds", () => {
  const { match, run } = setup({}, () => new Promise(() => {}));
  run(0.1);
  match.play();
  run(4);
  assert.equal(match.hud().screen, "countdown");
  run(1.6);
  assert.equal(match.hud().screen, "playing");
});
test("pause stops time and frees every control", async () => {
  const { world, match, run, start } = setup();
  await start();
  match.controls.turboDown(1, 0);
  match.controls.wheelDown(2, 1);
  match.pause();
  const before = world.steps;
  run(0.5);
  assert.equal(world.steps, before);
  assert.equal(world.rendered.at(-1)!.dt, 0);
  assert.deepEqual(
    [match.controls.input.turbo, match.controls.target],
    [false, 0],
  );
  match.resume();
  run(0.1);
  assert.ok(world.steps > before);
});
test("steady play changes nothing React listens to", async () => {
  const { match, run, start } = setup();
  await start();
  run(8);
  let changes = 0;
  match.subscribe(() => changes++);
  // The rear hint may come or go once in this time.
  run(5);
  assert.ok(changes <= 1, String(changes));
});
test("a power that would do nothing says not now, and a used one does not", async () => {
  const { world, match, run, start } = setup();
  await start();
  const heard: string[] = [];
  match.onSignal((s) => heard.push(s.kind));
  const me = match.round.current.cars[0];
  me.power = "repair";
  assert.equal(match.usePower(), true);
  run(0.1);
  assert.deepEqual(heard, ["notNow"]);
  world.script = (g) => {
    if (!me.power) return;
    me.power = null;
    emit(g, { kind: "power", id: 0, x: 0, z: 0, power: "repair" });
  };
  match.usePower();
  run(0.1);
  assert.deepEqual(heard, ["notNow", "power"]);
});
test("queued thumb taps are delivered on the charge tick and cleared on pause or wreck", async () => {
  for (const stop of [null, "pause", "wreck"] as const) {
    const { world, match, run, start, clock } = setup();
    await start();
    const g = match.round.current;
    g.time = 13.9;
    match.controls.turboDown(1, clock());
    match.controls.turboUp(1, clock() + 1);
    match.usePower(clock(), 2);
    const presses: number[] = [];
    world.script = () => {
      if (stop === "wreck" && g.time < 13.95) g.cars[0].hp = 0;
      if (match.controls.input.tap || match.controls.input.power) {
        assert.equal(
          match.controls.input.tap && match.controls.input.power,
          true,
        );
        presses.push(g.time);
      }
    };
    if (stop === "pause") {
      match.pause();
      match.resume();
    }
    run(0.2);
    assert.deepEqual(
      presses.map((t) => t.toFixed(4)),
      stop ? [] : ["14.0000"],
    );
  }
});
test("a drop is cheered once, and a drop that ends in a ram gets the bigger joy", async () => {
  const { world, match, run, start } = setup(
    { arena: "reactor" },
    undefined,
    getStage,
  );
  await start();
  const joys: boolean[] = [];
  match.onSignal((s) => s.kind === "jump" && joys.push(s.smash));
  const me = match.round.current.cars[0];
  Object.assign(me, { x: 0, z: 40, y: 0 });
  const drop = () => {
    me.y = 3;
    run(0.05);
    me.air = true;
    run(0.2);
    me.air = false;
    me.y = 0;
  };
  drop();
  run(1);
  assert.deepEqual(joys, [false]);
  drop();
  run(0.1);
  let once = true;
  world.script = (g) => {
    if (!once) return;
    once = false;
    emit(g, {
      kind: "hit",
      id: 4,
      x: 0,
      z: 0,
      damage: 25,
      panel: "side",
      sourceId: 0,
      dive: 1,
    });
  };
  run(1);
  assert.deepEqual(joys, [false, true]);
});

test("jump cheers stay special: they rest in between and stop after four", async () => {
  const { match, run, start } = setup(
    { arena: "crumble" },
    undefined,
    getStage,
  );
  await start();
  const at: number[] = [],
    game = match.round.current,
    me = game.cars[0];
  match.onSignal((s) => s.kind === "jump" && at.push(game.time));
  Object.assign(me, { x: 0, z: 40, y: 0 });
  for (let i = 0; i < 30; i++) {
    me.y = 3;
    run(0.05);
    me.air = true;
    run(0.2);
    me.air = false;
    me.y = 0;
    run(2.75);
  }
  assert.equal(at.length, 4);
  for (let i = 1; i < 4; i++) assert.ok(at[i] - at[i - 1] >= 8);
});
test("the falling floor card shows for a moment, and longer for a child on that part", async () => {
  const stage = getStage("crumble"),
    { grid: g } = stage;
  const spot = (phase: number) => {
    for (let i = 0; i < g.phase.length; i++)
      if (g.phase[i] === phase && g.edge[i] > 4)
        return {
          x: g.x0 + (i % g.nx) * g.step,
          z: g.z0 + Math.floor(i / g.nx) * g.step,
        };
    throw new Error("no such part");
  };
  for (const [phase, still] of [
    [0, false],
    [1, true],
  ] as const) {
    const { world, match, run, start } = setup(
      { arena: "crumble" },
      undefined,
      getStage,
    );
    await start();
    Object.assign(match.round.current.cars[0], spot(phase));
    world.floor.warning = 1;
    run(1);
    assert.equal(match.hud().crumbling, true);
    run(4);
    assert.equal(match.hud().crumbling, still, `part ${phase}`);
  }
});

const ram = (over: Partial<GameEvent> = {}): GameEvent => ({
  kind: "hit",
  id: 4,
  x: 0,
  z: 0,
  damage: 40,
  panel: "rear",
  sourceId: 0,
  speed: 20,
  ...over,
});
test("a good ram holds the world for a moment, and the clock loses nothing else", async () => {
  const { world, match, run, start } = setup();
  await start();
  let due: GameEvent | null = ram();
  world.script = (g) => {
    if (due) emit(g, due);
    due = null;
  };
  const frames = (n: number) => {
    const before = world.steps;
    run(n / 60);
    return world.steps - before;
  };
  frames(1);
  const time = match.round.current.time;
  // Four frames of 16.7 ms: 70 ms are not over yet.
  assert.equal(frames(4), 0);
  assert.equal(match.round.current.time, time);
  const dt = world.rendered.at(-1)!.dt;
  assert.ok(dt > 0 && dt < 0.004, `the picture creeps on: ${dt}`);
  // A press during the hold is not lost.
  match.controls.firePower();
  let asked = false;
  world.script = () => (asked ||= !!match.controls.input.power);
  const after = frames(12);
  assert.ok(after >= 10 && after <= 12, `${after} steps after the hold`);
  assert.ok(asked);
  // The next one within 0.6 s runs through.
  world.script = (g) => emit(g, ram());
  assert.ok(frames(6) >= 5);
});
test("weak hits, hits on the child and calm mode never hold the world", async () => {
  for (const [event, prefs] of [
    [ram({ panel: "side", speed: 6 }), {}],
    [ram({ id: 0, sourceId: 4 }), {}],
    [ram({ damage: 0 }), {}],
    [ram(), { reduced: true }],
  ] as const) {
    const { world, run, start } = setup(prefs);
    await start();
    world.script = (g) => emit(g, event);
    const before = world.steps;
    run(0.5);
    assert.ok(world.steps - before >= 29, JSON.stringify([event, prefs]));
  }
});
test("a win leads to the next stage, and nothing is built behind the stars", async () => {
  const built: string[] = [];
  const { world, match, prefs, run, start } = setup();
  match.attach({
    render() {},
    prepare: (g) => (built.push(g.config.arena), Promise.resolve()),
    dispose() {},
  });
  await start();
  world.script = (g) => (g.winner = 0);
  run(6);
  assert.equal(match.hud().result?.next, "ice");
  // One arena object serves all stages: a build now would empty the picture of the winner.
  assert.deepEqual(built, ["lava"]);
  assert.equal(match.round.current.config.arena, "lava");
  world.script = () => {};
  match.playNext();
  assert.deepEqual(built, ["lava", "ice"]);
  assert.equal(prefs.get().arena, "ice");
  assert.equal(match.round.current.config.arena, "ice");
  assert.equal(match.round.current.time, 0);
  // Again after a win still plays the same stage.
  await Promise.resolve();
  world.script = (g) => (g.winner = 0);
  run(10);
  match.play();
  assert.equal(match.round.current.config.arena, "ice");
});
test("after a loss, next still works", async () => {
  const { world, match, run, start } = setup();
  await start();
  world.script = (g) => (g.winner = 1);
  run(8);
  match.playNext();
  assert.equal(match.round.current.config.arena, "ice");
});
test("the trick is cheered once a round and earns its star", async () => {
  const { world, match, prefs, run, start } = setup({ arena: "crumble" });
  await start();
  const seen: string[] = [];
  match.onSignal((s) => {
    if (s.kind === "trick") seen.push(`${s.trick} ${s.fresh}`);
    if (s.kind === "jump") seen.push("jump");
  });
  world.script = (g) => emit(g, ram({ dive: 0.5 }));
  run(0.5);
  assert.deepEqual(seen, ["dive true"]);
  world.script = (g) => (g.winner = 0);
  run(0.1);
  assert.equal(prefs.get().stars.crumble, 15);
});
test("a cheered star is kept when the child leaves the round early", async () => {
  const { world, match, prefs, run, start } = setup({ arena: "crumble" });
  await start();
  world.script = (g) => emit(g, ram({ dive: 0.5 }));
  run(0.5);
  world.script = (g) => {
    g.cars[0].fallen = true;
  };
  run(0.5);
  match.play();
  assert.equal(prefs.get().stars.crumble, 10);
  match.garage();
  assert.equal(prefs.get().stars.crumble, 10);
});
test("without graphics the round waits, comes back paused, or offers a restart", async () => {
  const { world, match, run, start } = setup();
  await start();
  match.context(true);
  assert.equal(match.hud().screen, "paused");
  const before = world.steps;
  match.resume();
  run(3);
  assert.deepEqual([match.hud().screen, match.hud().error], ["paused", ""]);
  match.context(false);
  run(6);
  assert.deepEqual([match.hud().screen, match.hud().error], ["paused", ""]);
  assert.equal(world.steps, before);
  match.resume();
  assert.equal(match.hud().screen, "playing");
  match.context(true);
  run(5.5);
  assert.notEqual(match.hud().error, "");
  // Better late than never.
  match.context(false);
  assert.equal(match.hud().error, "");
  assert.equal(match.hud().screen, "paused");
});
test("a round with a clock counts its last ten seconds, and only those", async () => {
  const { match, run, start, sim } = setup();
  sim.timeLeft = (g) => Math.max(0, 14 - g.time);
  await start();
  const seen: number[] = [];
  match.subscribe(() => {
    const n = match.hud().closing;
    if (n && n !== seen.at(-1)) seen.push(n);
  });
  run(3);
  assert.deepEqual(seen, []);
  run(10.5);
  assert.deepEqual(seen, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
});
