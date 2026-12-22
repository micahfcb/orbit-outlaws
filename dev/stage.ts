/**
 * Visual test stage. Not part of the production build.
 *
 *   npx vite --host 127.0.0.1 --port 5301 --strictPort
 *   http://127.0.0.1:5301/dev/stage.html?arena=ice&fire=hit&age=0.12&ui=0
 *
 * The page renders `warm` seconds of fixed 60 Hz steps, fires `fire`, renders `age` more seconds,
 * then stops. The same URL gives the same picture every time (Math.random is seeded).
 * It is ready to photograph when document.title is "Stage: ready" (window.stage.ready === true).
 *
 * SCENE
 *   arena    lava ice crumble solar glacier meteor reactor comet eclipse core frost void  (lava)
 *   view     chase | menu | cockpit | outro                                                (chase)
 *   vehicle  0-7, the player's car. Car i drives model (i + vehicle) % 8                       (0)
 *   walls    1 = Wreck It rails                                                                (0)
 *   teams    0 = free-for-all colours                                                          (1)
 *   tier     low | mid | high. Read by the engine, so it also works in the real app
 *   reduced  1 = reduced motion                                                                (0)
 *   focus    the car the camera follows                                                        (0)
 *   touch    1 = pretend to be a touch device, to test the choice of the tier                    (0)
 *   dpr      overrides devicePixelRatio, before the tier's own limit
 * CARS
 *   layout   pack = all eight in front of the camera
 *            duel = one rival touching the player's front, the rest far away
 *            edge = the player drives along the outer rim
 *            over = the player crosses the outer rim at an angle, for falls
 *            spawn = the real start positions                                               (pack)
 *   off      out = the player has just crossed the outer edge, in = the edge of the pit
 *   winner   team number of the winner, for view=outro
 * NEW STAGES (when USE_STAGES is on, or with stages=1)
 *   stages   1 = place the cars on the stage of the arena, 0 = on the old round floor   (USE_STAGES)
 *   floor    plain = a grey test floor of the stage instead of the arena part
 *   spot     x,z,a = the player's place, a in degrees (0 looks to -Z, 90 to +X). Height comes from
 *            the floor. Without it the player stands on the first start place. The layouts work
 *            around it: edge and over go to the nearest edge, spawn uses all eight start places
 *   lane     n or n,part = the player on route n, `part` (0 to 1) along it, heading along it
 *   lift     metres above the floor. The player is in the air                                    (0)
 *   ride     1 = the player drives ahead at `speed` and follows the floor, over ledges too
 *            lane = the same, along the route
 *   view     whole = a high oblique picture of the whole stage, without haze
 *            with tilt (degrees above the horizon, 52), spin (degrees, 0) and zoom (1)
 *   cam      x,y,z,tx,ty,tz[,fov] = a free camera from a place to a target, for close pictures
 *   fallen   n = right after the n-th collapse. With collapse=warn or now: the one after that
 *   around   moves the player along the lane, degrees. 0 looks to the planet, 180 away from it   (0)
 *   speed    player speed in m/s                                                              (12)
 *   turn     -1..1, steady steering, so the car leans and the camera rolls                     (0)
 *   boost    car ids on turbo, for example 0,4
 *   wreck    car ids at zero health        hurt   car ids at 45 health
 *   fall     car ids that leave the floor when `fire` happens (also sends the fall event)
 *   hit      car ids inside the hit flash
 *   shield magnet freeze ghost             car ids with that effect active
 * TIME
 *   time     round time in seconds. It drives the collapse of crumble eclipse frost void      (5)
 *   collapse warn = 1 s before the next part falls. now = it falls when `fire` happens
 *   intro    1 = arrive from the garage at round time 0, to see the opening camera move        (0)
 *   warm     seconds rendered before `fire`, so springs and fades settle                     (1.5)
 *   fire     event kinds, comma separated: hit bump block wreck fall power charge
 *            on a stage also: land thud bounce pad. force = their speed in m/s                 (11)
 *   dive     0 to 1 = the hit came out of a drop or down a hill
 *   power    which power the power event uses                                             (shield)
 *   who      the car that wreck, fall, power and charge happen to
 *   panel    where a hit lands: rear or side                                                 (rear)
 *   at       event place relative to the player, metres: right,forward                       (0,3)
 *   age      seconds rendered after `fire`                                                  (0.12)
 *   motion   freeze = stop after `age`. slow = effects go on at 0.25 speed. live = real speed
 *            play = run the real simulation with computer drivers and the player's car straight
 *                                                                                         (freeze)
 * PAGE
 *   ui       0 hides the buttons and numbers                                                   (1)
 *   hide     parts to leave out: sky,light,arena,cars,vfx
 *   seed     random seed                                                                       (7)
 *
 * window.stage (for `orca eval`)
 *   ready            true when the picture is final
 *   fire("hit,wreck", {power, at: [right, forward]})   then step(0.1) when frozen
 *   step(seconds)    render fixed steps now           set({arena: "ice"})  change parameters, reload
 *   motion(mode)     freeze | slow | live | play
 *   info()           draws, triangles, JS ms, tier and programs compiled after ready, last frame
 *   parts()          the same counts per part, drawn alone. Restores the picture afterwards
 *   bench(n)         CPU ms for n frames: median and 95th percentile
 *   game, scene, three: {scene, renderer}             live objects to inspect
 */
import * as T from "three";
import { createGame, floorState, getStage, heightAt, step as simulate } from "../src/game";
import { createScene } from "../src/scene";
import { USE_STAGES } from "../src/scene/contract";
import type { Frame, View } from "../src/scene/contract";
import { radii } from "../src/scene/radii";
import type { Arena, Car, Game, GameEvent, Power } from "../src/sim/types";
import { createRide, holdCamera, placer, plainFloor, wholeView } from "./stages";

const params = new URLSearchParams(location.search);
const text = (name: string, fallback: string) => params.get(name) ?? fallback;
const number = (name: string, fallback: number) =>
  params.has(name) ? Number(params.get(name)) : fallback;
const flag = (name: string, fallback: boolean) =>
  params.has(name) ? params.get(name) !== "0" : fallback;
const words = (name: string) => text(name, "").split(",").filter(Boolean);
const ids = (name: string) => words(name).map(Number);
const DT = 1 / 60;

let randomState = number("seed", 7);
Math.random = () => {
  randomState = (randomState + 0x6d2b79f5) | 0;
  let t = Math.imul(randomState ^ (randomState >>> 15), 1 | randomState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
if (flag("touch", false))
  Object.defineProperty(navigator, "maxTouchPoints", { value: 5 });
if (params.has("dpr"))
  Object.defineProperty(window, "devicePixelRatio", {
    value: number("dpr", 1),
  });

// Count GPU work without touching the app.
const work = { draws: 0, triangles: 0, programs: 0 };
{
  const gl = WebGL2RenderingContext.prototype;
  const wrap = (name: string, count: (a: number[]) => void) => {
    const table = gl as unknown as Record<string, (...a: never[]) => unknown>;
    const original = table[name];
    table[name] = function (this: unknown, ...a: never[]) {
      count(a);
      return original.apply(this, a);
    };
  };
  const draw = (mode: number, count: number, instances: number) => {
    work.draws++;
    if (mode === 4) work.triangles += (count / 3) * instances;
    if (mode === 5 || mode === 6) work.triangles += (count - 2) * instances;
  };
  wrap("drawElements", (a) => draw(a[0], a[1], 1));
  wrap("drawArrays", (a) => draw(a[0], a[2], 1));
  wrap("drawElementsInstanced", (a) => draw(a[0], a[1], a[4]));
  wrap("drawArraysInstanced", (a) => draw(a[0], a[2], a[3]));
  wrap("linkProgram", () => work.programs++);
}

// three.js announces its renderer and scene to this hook, so the app needs no debug door.
type ThreeObject = {
  isScene?: boolean;
  add(o: unknown): void;
  fog: { density: number };
  isWebGLRenderer?: boolean;
  children: { name: string; visible: boolean; isCamera?: boolean }[];
};
const three: { scene?: ThreeObject; renderer?: ThreeObject } = {};
const hook = new EventTarget();
hook.addEventListener("observe", (e) => {
  const o = (e as CustomEvent<ThreeObject>).detail;
  if (o.isScene) three.scene ??= o;
  if (o.isWebGLRenderer) three.renderer ??= o;
});
// The name is split because the publish check reads a whole one as an unfilled placeholder.
(window as unknown as Record<string, unknown>)["__THREE_" + "DEVTOOLS__"] = hook;

const vehicle = number("vehicle", 0);
const collapse = text("collapse", "");
const game = createGame({
  arena: text("arena", "lava") as Arena,
  teams: flag("teams", true),
  walls: flag("walls", false),
  vehicle,
} as Parameters<typeof createGame>[0]) as unknown as Game;
for (const c of game.cars) c.magnet ??= 0;

game.time = number("time", 5);
if (params.has("winner")) game.winner = number("winner", 0);
const onStage = flag("stages", USE_STAGES);
const stageOf = getStage(game.config.arena);
if (onStage) {
  const plan = stageOf.collapse,
    done = number("fallen", 0);
  if (plan && (done || collapse)) {
    const at = (n: number) => plan.start + (n - 1) * plan.interval;
    if (done) game.time = at(done) + number("time", 5);
    if (collapse) game.time = at(done + 1) - (collapse === "now" ? 0.1 : 1);
  }
} else if (collapse) {
  // Find the moment the first ring falls by asking the simulation.
  game.time = 0;
  const start = radii(game).outer;
  while (game.time < 90 && radii(game).outer === start) game.time += 0.05;
  game.time -= collapse === "now" ? 0.1 : 1;
}
const fallTime = game.time + 0.1;

/** Where the others stand in layout=pack: ahead, right, turn. */
const PACK = [
  [7, -4.6, 0.25],
  [12, 4.2, -0.4],
  [19, -7.5, 0.7],
  [8.5, 2.4, 0.1],
  [14, -2.2, 2.4],
  [17, 8.4, -1.1],
  [22, 0.8, 0.5],
];
function layoutOnStage(kind: string) {
  const player = game.cars[0],
    on = placer(game);
  const [laneNumber, part = 0] = words("lane").map(Number);
  const spot = words("spot").map(Number);
  let home = params.has("lane") ? on.onLane(laneNumber, part) : { ...on.starts[0] };
  if (spot.length > 1)
    home = { x: spot[0], z: spot[1], a: ((spot[2] ?? 0) * Math.PI) / 180 };
  if (params.has("off")) home = on.atEdge(home, 0.9, true);
  else if (kind === "edge") home = on.atEdge(home, -3);
  else if (kind === "over") {
    home = on.atEdge(home, 0.9, true);
    home.a += 0.5;
  }
  game.cars.forEach((c, i) => Object.assign(c, on.starts[i]));
  Object.assign(player, { x: home.x, z: home.z, a: home.a });
  const f = { x: Math.sin(player.a), z: -Math.cos(player.a) };
  const place = (c: Car, ahead: number, right: number, turn: number) => {
    const x = player.x + f.x * ahead - f.z * right,
      z = player.z + f.z * ahead + f.x * right;
    Object.assign(c, on.settle(x, z, player), { a: player.a + turn });
  };
  if (kind === "pack")
    game.cars.slice(1).forEach((c, i) => place(c, PACK[i][0], PACK[i][1], PACK[i][2]));
  if (kind === "duel") place(game.cars[4], 3.5, 0.3, 0.2);
  for (const c of game.cars) c.y = heightAt(stageOf, c.x, c.z);
  player.y += number("lift", 0);
  player.air = number("lift", 0) > 0;
}
function layout(kind: string) {
  const { outer, inner } = radii(game);
  const player = game.cars[0];
  if (onStage) return layoutOnStage(kind);
  const lane = kind === "edge" ? outer - 3 : (outer + inner) / 2 + 3;
  const along = number("around", 0) * (Math.PI / 180);
  const over = kind === "over";
  if (kind !== "spawn")
    Object.assign(player, {
      x: Math.sin(along) * (over ? outer + 0.4 : lane),
      z: Math.cos(along) * (over ? outer + 0.4 : lane),
      a: Math.PI / 2 - along + (over ? 0.9 : 0),
    });
  const f = { x: Math.sin(player.a), z: -Math.cos(player.a) };
  const place = (c: Car, ahead: number, right: number, turn: number) =>
    Object.assign(c, {
      x: player.x + f.x * ahead - f.z * right,
      z: player.z + f.z * ahead + f.x * right,
      a: player.a + turn,
    });
  if (kind === "pack") {
    game.cars.slice(1).forEach((c, i) => {
      place(c, PACK[i][0], PACK[i][1], PACK[i][2]);
      // Stay on the ring floor of small arenas.
      const r = Math.hypot(c.x, c.z),
        safe = Math.min(outer - 2, Math.max(inner + 2, r));
      c.x *= safe / r;
      c.z *= safe / r;
    });
  }
  if (kind === "duel" || kind === "edge" || over)
    game.cars.slice(1).forEach((c, i) => {
      const a = Math.PI + i * 0.35 - 0.9;
      Object.assign(c, { x: Math.sin(a) * lane, z: Math.cos(a) * lane, a });
    });
  if (kind === "duel") place(game.cars[4], 3.5, 0.3, 0.2);
}
layout(text("layout", "pack"));

if (params.has("off") && !onStage) {
  // The player has just crossed the outer edge, or the edge of the pit, straight outward.
  const p = game.cars[0],
    { outer, inner } = radii(game),
    hole = params.get("off") === "in";
  const r = hole ? inner - 0.5 : outer + 0.5,
    a = hole ? 3.6 : 0.5;
  Object.assign(p, {
    x: Math.sin(a) * r,
    z: Math.cos(a) * r,
    a: hole ? -a : Math.PI - a,
  });
}

const speed = number("speed", 12),
  turn = number("turn", 0);
const has = (name: string, c: Car) => ids(name).includes(c.id);
function dress(c: Car) {
  const moving = c.id === 0 ? speed : text("layout", "pack") === "duel" ? 0 : 6;
  c.vx = Math.sin(c.a) * moving;
  c.vz = -Math.cos(c.a) * moving;
  c.boosting = has("boost", c);
  c.fuel = c.boosting ? 12 : 0;
  c.hp = has("wreck", c) ? 0 : has("hurt", c) ? 45 : 100;
  c.hit = has("hit", c) ? 0.25 : 0;
  for (const p of ["shield", "magnet", "freeze", "ghost"] as const)
    c[p] = has(p, c) ? 3 : 0;
}
game.cars.forEach(dress);

const ride = createRide();
/** Drives the player along, for views and effects that need the terrain to pass by. */
function driveAlong(dt: number) {
  const p = game.cars[0];
  if (text("ride", "") === "lane") {
    const lane = stageOf.lanes[Number(words("lane")[0] ?? 0) % stageOf.lanes.length];
    let near = 0,
      best = 1e9;
    lane.forEach(([x, z], i) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < best) [best, near] = [d, i];
    });
    const [x, z] = lane[(near + 7) % lane.length],
      want = Math.atan2(x - p.x, p.z - z) - p.a;
    const off = Math.atan2(Math.sin(want), Math.cos(want));
    p.a += Math.max(-2.05, Math.min(2.05, off * 3)) * dt;
  }
  p.x += Math.sin(p.a) * speed * dt;
  p.z -= Math.cos(p.a) * speed * dt;
  p.vx = Math.sin(p.a) * speed;
  p.vz = -Math.cos(p.a) * speed;
}

const canvas = document.querySelector("canvas")!;
const freeCamera = params.has("cam") || params.get("view") === "whole";
const scene = createScene(canvas);
if (freeCamera) {
  const camera = three.scene!.children.find((o) => o.isCamera) as unknown as T.PerspectiveCamera;
  const [x, y, z, tx, ty, tz, fov = 50] = words("cam").map(Number);
  const deg = Math.PI / 180;
  holdCamera(camera, () =>
    params.has("cam")
      ? { from: new T.Vector3(x, y, z), to: new T.Vector3(tx, ty, tz), fov }
      : wholeView(
          stageOf,
          canvas.clientWidth / canvas.clientHeight,
          number("tilt", 52) * deg,
          number("spin", 0) * deg,
          number("zoom", 1),
        ),
  );
  if (!params.has("cam"))
    Object.defineProperty(three.scene!.fog, "density", { get: () => 0, set: () => {} });
}
if (params.get("floor") === "plain") {
  let shown = -1,
    ground = plainFloor(game);
  const refresh = () => {
    const { fallen } = floorState(game);
    if (fallen === shown) return;
    shown = fallen;
    ground.removeFromParent();
    three.scene!.add((ground = plainFloor(game)));
  };
  refresh();
  setInterval(refresh, 100);
}
const poses = new Float32Array(24);
const heights = new Float32Array(8);
let queue: GameEvent[] = [];
let mode = "freeze";
let lastMs = 0;

function render(dt: number) {
  if (mode === "play") {
    simulate(game as never, {
      steer: 0,
      turbo: false,
      tap: false,
      power: false,
    });
    queue.push(...game.events);
  } else {
    const p = game.cars[0];
    p.a += turn * 2.05 * dt;
    if (turn) {
      p.x += Math.sin(p.a) * speed * dt;
      p.z -= Math.cos(p.a) * speed * dt;
      p.vx = Math.sin(p.a) * speed;
      p.vz = -Math.cos(p.a) * speed;
    }
    if (onStage && dt > 0) {
      if (flag("ride", false)) driveAlong(dt);
      // Without a drive, a lifted car stays in the air for the picture.
      if (flag("ride", false) || turn || !number("lift", 0)) ride(stageOf, p, dt);
    }
  }
  for (const c of game.cars) {
    poses.set([c.x, c.z, c.a], c.id * 3);
    heights[c.id] = c.y;
  }
  const events = queue;
  queue = [];
  work.draws = work.triangles = 0;
  const t = performance.now();
  scene.render({
    game,
    poses,
    heights,
    view: (freeCamera ? "chase" : text("view", "chase")) as View,
    focus: number("focus", 0),
    events,
    dt,
    reduced: flag("reduced", false),
  } satisfies Frame);
  lastMs = performance.now() - t;
}

function fire(
  kinds: string,
  options: { power?: Power; at?: [number, number] } = {},
) {
  const p = game.cars[0];
  const [right, ahead] =
    options.at ??
    (text("at", "0,3").split(",").map(Number) as [number, number]);
  const x = p.x + Math.sin(p.a) * ahead + Math.cos(p.a) * right,
    z = p.z - Math.cos(p.a) * ahead + Math.sin(p.a) * right;
  for (const kind of kinds.split(",").filter(Boolean) as GameEvent["kind"][]) {
    const contact = kind === "hit" || kind === "bump" || kind === "block";
    const own = !["hit", "bump", "block", "wreck", "fall"].includes(kind);
    const id = params.has("who") ? number("who", 4) : own ? 0 : 4;
    const car = game.cars[id];
    const event: GameEvent = {
      kind,
      id,
      x: contact ? x : car.x,
      z: contact ? z : car.z,
    };
    if (contact) Object.assign(event, { sourceId: 0, speed: 14 });
    else if (own && kind !== "power") Object.assign(event, { speed: number("force", 11) });
    if (params.has("dive")) Object.assign(event, { dive: number("dive", 1) });
    if (kind === "hit") {
      const panel = text("panel", "rear");
      Object.assign(event, { damage: panel === "rear" ? 40 : 25, panel });
      car.hit = 0.3;
    }
    if (kind === "wreck") car.hp = 0;
    if (kind === "fall") car.fallen = true;
    if (kind === "power") {
      event.power = options.power ?? (text("power", "shield") as Power);
      if (event.power !== "shockwave" && event.power !== "repair")
        game.cars[event.power === "freeze" ? 4 : 0][event.power] = 3;
    }
    queue.push(event);
  }
}

function step(seconds: number) {
  for (let i = Math.round(seconds / DT); i > 0; i--) render(DT);
  show();
}

const info = () => {
  const { programs, ...counts } = work;
  return {
    ...counts,
    ms: +lastMs.toFixed(2),
    compiledAfterReady: programs - programsAtReady,
    buffer: `${canvas.width}x${canvas.height}`,
    tier: params.get("tier") ?? "auto",
  };
};
let programsAtReady = 0;

function setHidden(names: string[]) {
  for (const o of three.scene?.children ?? []) {
    if (!o.name) continue;
    // The engine writes `visible` every frame. A fixed property wins over it.
    delete (o as { visible?: boolean }).visible;
    if (names.includes(o.name))
      Object.defineProperty(o, "visible", {
        get: () => false,
        set: () => {},
        configurable: true,
        enumerable: true,
      });
    else o.visible = true;
  }
}
const partNames = ["sky", "arena", "cars", "vfx"];
const always = [
  ...words("hide"),
  ...(params.get("floor") === "plain" ? ["arena"] : []),
];

function parts() {
  const measure = (hidden: string[]) => {
    setHidden([...hidden, ...always]);
    render(0);
    return { draws: work.draws, triangles: Math.round(work.triangles) };
  };
  const none = measure(partNames);
  const result: Record<string, typeof none> = { engine: none };
  for (const name of partNames) {
    const m = measure(partNames.filter((n) => n !== name));
    result[name] = {
      draws: m.draws - none.draws,
      triangles: m.triangles - none.triangles,
    };
  }
  result.all = measure([]);
  return result;
}

function bench(frames = 300) {
  const times: number[] = [];
  for (let i = 0; i < frames; i++) {
    render(DT);
    times.push(lastMs);
  }
  times.sort((a, b) => a - b);
  const at = (p: number) => +times[Math.floor(p * (frames - 1))].toFixed(2);
  return { median: at(0.5), p95: at(0.95), max: at(1) };
}

let last = 0;
function loop(now: number) {
  const elapsed = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (mode !== "freeze") {
    if (mode === "play") render(DT);
    else {
      if (mode === "live" || mode === "slow") game.time += elapsed;
      render(mode === "slow" ? elapsed * 0.25 : elapsed);
    }
    show();
  }
  schedule();
}
/** A background tab gets no animation frames, so a timer takes over there. */
function schedule() {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    loop(performance.now());
  };
  requestAnimationFrame(once);
  setTimeout(once, 60);
}

function show() {
  if (!flag("ui", true)) return;
  document.querySelector("#info")!.textContent = Object.entries(info())
    .map(
      ([k, v]) =>
        `${k} ${typeof v === "number" ? Math.round(v * 100) / 100 : v}`,
    )
    .join("\n");
}

function set(next: Record<string, string | number>) {
  for (const [k, v] of Object.entries(next)) params.set(k, String(v));
  location.search = params.toString();
}

if (flag("ui", true)) {
  const panel = document.querySelector("#panel")!;
  const button = (label: string, action: () => void) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = action;
    panel.append(b);
  };
  for (const kind of ["hit", "bump", "block", "wreck", "fall", "charge"])
    button(kind, () => (fire(kind), mode === "freeze" && step(0.12)));
  for (const power of [
    "shield",
    "magnet",
    "shockwave",
    "freeze",
    "repair",
    "ghost",
  ] as Power[])
    button(
      power,
      () => (fire("power", { power }), mode === "freeze" && step(0.12)),
    );
  for (const m of ["freeze", "slow", "live", "play"])
    button(`▷ ${m}`, () => (mode = m));
}

const stage = {
  ready: false,
  game,
  scene,
  three,
  fire,
  step,
  set,
  info,
  parts,
  bench,
  motion: (m: string) => (mode = m),
};
Object.assign(window, { stage });

await scene.prepare(game);
setHidden(always);
if (flag("intro", false)) {
  const kept = params.get("view");
  params.set("view", "menu");
  game.time = 0;
  step(0.05);
  if (kept) params.set("view", kept);
  else params.delete("view");
}
step(number("warm", 1.5));
programsAtReady = work.programs;
if (collapse === "now") game.time = fallTime + 0.05;
for (const id of ids("fall")) {
  const c = game.cars[id];
  c.fallen = true;
  queue.push({ kind: "fall", id, x: c.x, z: c.z });
}
fire(text("fire", ""));
step(number("age", 0.12));
mode = text("motion", "freeze");
last = performance.now();
stage.ready = true;
document.title = "Stage: ready";
schedule();
