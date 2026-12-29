import type {
  Arena,
  Car,
  Config,
  Game,
  GameEvent,
  Panel,
  Power,
} from "../sim/types.ts";
import type { Frame, Scene, View } from "../scene/contract.ts";
import type { PrefsStore } from "../prefs.ts";
import type { Stage } from "../sim/stage.ts";
import { bearing } from "../radar.ts";
import { powerNames } from "../voice.ts";
import { arenaNames } from "../catalog.ts";
import { createCoach, type Coach, type Cue, type Lesson } from "./coach.ts";
import { createControls } from "./controls.ts";
import { createFocus } from "./focus.ts";
import { createLoop, steadyDt, TICK } from "./loop.ts";
import { CHARGE_SECONDS, LAST_RUSH } from "../sim/rules.ts";
import { timeLeft } from "../game.ts";
import { createPowerReady } from "./powerReady.ts";
import { canPressAgain } from "./retry.ts";
import {
  createTerrain,
  JUMP,
  onFallingPart,
  type TerrainKind,
} from "./terrain.ts";
import {
  createTrick,
  DIVE,
  trickOf,
  trickWords,
  type Trick,
} from "./tricks.ts";
import {
  earnedStars,
  endingOf,
  freshStats,
  nextArena,
  nextPace,
  observe,
  sharperRivals,
  STARS,
  starsFor,
  type Ending,
  type RoundStats,
} from "./progress.ts";

export type Screen =
  | "garage"
  | "countdown"
  | "playing"
  | "paused"
  | "outro"
  | "result";
export type RoundResult = {
  ending: Ending;
  /** Stars of this round, and the ones new for this arena. */
  stars: number;
  saved: number;
  fresh: number;
  stats: RoundStats;
  streak: number;
  sharper: boolean;
  trick: Trick;
  /** The stage that comes after this one. */
  next: Arena;
};
/** What React may render from. Every field changes on events, never per frame. */
export type Hud = {
  screen: Screen;
  count: number;
  go: boolean;
  /** One letter per car: o working, x wrecked, - out. */
  crew: string;
  power: Power | null;
  powerReady: boolean;
  fuelled: boolean;
  wrecked: boolean;
  fallen: boolean;
  frozen: boolean;
  /** Own running powers, joined with a space. */
  active: string;
  /** The camera has left the fallen child and follows someone else. */
  watching: boolean;
  fast: boolean;
  crumbling: boolean;
  /** The last ten seconds of a round with a clock, counted down. Otherwise 0. */
  closing: number;
  cue: Cue;
  result: RoundResult | null;
  error: string;
};
/** One-off moments for the HUD. They animate elements directly, without React. */
export type Signal =
  | { kind: "struck"; how: Panel | "bump" | "block"; angle: number }
  | { kind: "struckRival"; id: number; how: Panel; firstRear: boolean }
  /** The child came down from a drop. smash: the drop ended in a ram. */
  | { kind: "jump"; smash: boolean }
  | { kind: "knockout" }
  /** The trick of the stage worked, for the first time this round. */
  | { kind: "trick"; trick: Trick; fresh: boolean }
  | { kind: "square"; index: number }
  | { kind: "charge" }
  | { kind: "power"; power: Power }
  /** The held power would do nothing now, so it stays in the slot. */
  | { kind: "notNow"; power: Power };

const BEAT = 0.8;
const OUTRO = 2.6;
const OUTRO_SKIP = 0.8;
const WATCH_BEFORE_FAST = 3;
const SLOW_SECONDS = 0.85;
/**
 * The world stands still for a moment when the child lands a good ram: seconds for the rear, and
 * for another strong hit. Never twice within HOLD_REST.
 */
const HOLD_REAR = 0.07,
  HOLD_STRONG = 0.04,
  HOLD_REST = 0.6,
  /** Closing speed in m/s of a strong hit. */
  STRONG = 14,
  /** Effects creep on during a hold, so the picture stays alive. */
  CREEP = 0.12;
/** Joy stays special: seconds of rest before the next one, and jumps cheered in one round. */
const JOY_REST = 8,
  SMASH_REST = 4,
  MOST_JUMPS = 4;
/** Seconds that the picture and the beeps of a falling part last. */
const SHOW_WARNING = 3.5;
const LAST_SECONDS = 10;
/** Seconds without a picture before the child is offered a restart. */
const DARK_LIMIT = 5;
const DARK_MESSAGE = "The picture did not come back.";
const TOO_MANY_BAD_FRAMES = 40;

export type Sim = {
  createGame(config: Config): Game;
  step(game: Game, input: import("../sim/types.ts").Input): void;
  /** Collapses so far, and the one that is about to come, or 0. */
  floorState(game: Game): { fallen: number; warning: number };
  /** Seconds until the clock ends the round, or null without a clock. */
  timeLeft?(game: Game): number | null;
};
/** The parts of the sound rig a match uses. */
export type MatchAudio = {
  unlock(): void;
  click(): void;
  count(beat: number): void;
  square(index: number, waiting: boolean): void;
  chargeTick(step: number): void;
  notNow(): void;
  result(ending: Ending): void;
  /** `underDriver`: the child's car stands on the part that falls next. */
  crumble(collapsed: boolean, underDriver?: boolean): void;
  /** The stage family colours the music. */
  arena?(arena: Config["arena"]): void;
  /** Every frame of play: warns of a rival that closes in from behind. */
  threat?(game: Game): void;
  nextStage?(): void;
  events(
    events: readonly GameEvent[],
    game: Game,
    poses: Float32Array,
    listener: number,
  ): void;
  /** `size`: the height of the drop in metres. */
  terrain(
    kind: TerrainKind,
    size: number,
    car: Car,
    poses: Float32Array,
    listener: number,
  ): void;
  jump(smash: boolean): void;
  trick(): void;
  frame(state: {
    active: boolean;
    speed: number;
    boosting: boolean;
    steer: number;
    calm: boolean;
    /** 0 calm to 1 final duel. */
    heat: number;
  }): void;
  stage(screen: Screen): void;
};

export function createMatch(deps: {
  sim: Sim;
  prefs: PrefsStore;
  audio: MatchAudio;
  /** The shape of an arena. Without it, nothing reacts to hills and ledges. */
  stageOf?(arena: Arena): Stage | null;
  voice: { say(text: string): void; unlock(): void; stop(): void };
}) {
  const { sim, prefs, audio, voice } = deps;
  const config = (): Config => {
    const p = prefs.get();
    return {
      arena: p.arena,
      teams: p.teams,
      walls: p.walls,
      vehicle: p.vehicle,
      challenge: p.challenge,
    };
  };
  const controls = createControls(),
    focus = createFocus(),
    loop = createLoop();
  const round = { current: sim.createGame(config()) };
  loop.reset(round.current);

  let scene: Scene | null = null;
  let last = 0,
    beatClock = 0,
    outroClock = 0,
    goClock = 0,
    watchClock = 0,
    badFrames = 0,
    slow = false,
    prepared = true,
    ticket = 0,
    outroFocus = 0;
  /** Seconds since the browser took the graphics away, or -1. */
  let dark = -1;
  let refused: Power | null = null;
  let fellAt: number | null = null;
  let resumeTo: Screen = "playing";
  let square = 0,
    chargeSecond = 0,
    fallen = 0,
    warned = 0,
    warnedAt = -1,
    warnedOnIt = -9;
  let stats = freshStats();
  let hold = 0,
    heldAt = -9;
  let stage: Stage | null = null;
  let trick = createTrick("dive", null);
  let powerReady = createPowerReady();
  let trickOpen = false;
  const terrain = createTerrain();
  /** Round time of the newest landing, and whether the cheer for it is still due. */
  let landed = -9,
    cheer = false,
    jumps = 0,
    lastJoy = -99,
    lastSmash = -99;
  let coach: Coach = createCoach(prefs.get().learned, learn);
  let lastHud = "";
  const events: GameEvent[] = [];
  const frame: Frame = {
    game: round.current,
    poses: loop.poses,
    heights: loop.heights,
    view: "menu",
    focus: 0,
    events,
    dt: 0,
    reduced: false,
  };

  let hud: Hud = blank("garage");
  const hudListeners = new Set<() => void>(),
    frameListeners = new Set<() => void>(),
    signalListeners = new Set<(s: Signal) => void>();
  function set(patch: Partial<Hud>) {
    let changed = false;
    for (const key in patch)
      if (hud[key as keyof Hud] !== patch[key as keyof Hud]) changed = true;
    if (!changed) return;
    hud = { ...hud, ...patch };
    for (const listener of [...hudListeners]) listener();
  }
  const signal = (s: Signal) => {
    for (const listener of signalListeners) listener(s);
  };
  function learn(lesson: Lesson) {
    const known = prefs.get().learned;
    if (!known.includes(lesson)) prefs.set({ learned: [...known, lesson] });
  }
  const show = (screen: Screen, patch: Partial<Hud> = {}) => {
    set({ ...patch, screen });
    audio.stage(screen);
  };

  function prepare() {
    const mine = ++ticket;
    prepared = false;
    const done = () => {
      if (mine === ticket) prepared = true;
    };
    if (!scene) return done();
    try {
      scene.prepare(round.current).then(done, done);
    } catch {
      done();
    }
  }
  /**
   * The stars cheered so far are kept. A child who is out and leaves counts as a loss for the pace,
   * so the next round is kinder.
   */
  function leaveRound() {
    const me = round.current.cars[0],
      live =
        hud.screen === "playing" ||
        (hud.screen === "paused" && resumeTo === "playing");
    if (!live || round.current.winner !== null) return;
    const { challenge, losses, stars } = prefs.get(),
      { arena } = round.current.config,
      had = stars[arena] ?? 0,
      now = had | earnedStars(stats);
    if (now !== had) prefs.set({ stars: { ...stars, [arena]: now } });
    if (me.fallen || me.hp <= 0)
      prefs.set(nextPace({ challenge, losses }, "loss"));
  }
  function newRound() {
    round.current = sim.createGame(config());
    loop.reset(round.current);
    controls.clear();
    focus.reset();
    stats = freshStats();
    stage = deps.stageOf?.(round.current.config.arena) ?? null;
    const { arena, walls } = round.current.config;
    trick = createTrick(trickOf(arena, walls), stage);
    trickOpen = !((prefs.get().stars[arena] ?? 0) & STARS.trick);
    powerReady = createPowerReady();
    fellAt = null;
    hold = 0;
    heldAt = -9;
    terrain.reset(stage, round.current);
    landed = -9;
    cheer = false;
    jumps = 0;
    lastJoy = lastSmash = -99;
    coach = createCoach(prefs.get().learned, learn, stage);
    beatClock = outroClock = goClock = watchClock = badFrames = 0;
    square = chargeSecond = warned = fallen = 0;
    warnedAt = -1;
    warnedOnIt = -9;
    slow = false;
    events.length = 0;
    refused = null;
    lastHud = "";
  }
  /** Says what is new: the name after a change of stage, and the trick until it has its star. */
  function announce(named: boolean) {
    const { arena, walls } = round.current.config,
      { stars, learned } = prefs.get(),
      open = !((stars[arena] ?? 0) & STARS.trick) && learned.includes("rear");
    const words = [
      named && arenaNames[arena],
      open && trickWords[trickOf(arena, walls)].spoken,
    ].filter(Boolean);
    if (words.length) voice.say(words.join(". "));
  }
  function playNext() {
    const next = hud.result?.next;
    if (next) prefs.set({ arena: next });
    start(true);
  }
  function start(named: boolean) {
    audio.unlock();
    voice.unlock();
    if (named && audio.nextStage) audio.nextStage();
    else audio.click();
    leaveRound();
    newRound();
    audio.arena?.(round.current.config.arena);
    prepare();
    announce(named);
    show("countdown", { ...blank("countdown"), crew: crewOf(round.current) });
    audio.count(3);
  }
  const play = () => start(false);
  function garage() {
    leaveRound();
    newRound();
    voice.stop();
    show("garage", blank("garage"));
  }
  /** Choices changed in the garage. */
  function refresh() {
    if (hud.screen !== "garage") return;
    round.current = sim.createGame(config());
    audio.arena?.(round.current.config.arena);
    loop.reset(round.current);
  }
  function pause() {
    if (hud.screen !== "playing" && hud.screen !== "countdown") return;
    resumeTo = hud.screen;
    controls.clear();
    voice.stop();
    show("paused");
  }
  function resume() {
    if (hud.screen !== "paused" || dark >= 0) return;
    controls.clear();
    audio.unlock();
    show(resumeTo);
  }

  /** The browser took the graphics away, or gave them back. A round never runs unseen. */
  function context(lost: boolean) {
    dark = lost ? 0 : -1;
    if (lost) pause();
    else if (hud.error === DARK_MESSAGE) set({ error: "" });
  }
  function waitInTheDark(dt: number) {
    dark += dt;
    pause();
    if (dark > DARK_LIMIT) set({ error: DARK_MESSAGE });
  }

  function finish() {
    const game = round.current,
      p = prefs.get(),
      ending = endingOf(game),
      stars = starsFor(game, stats),
      had = p.stars[p.arena] ?? 0,
      me = game.cars[0],
      win = ending === "win",
      streak = win ? p.streak + 1 : ending === "draw" ? p.streak : 0;
    const pace = nextPace(
      { challenge: p.challenge, losses: p.losses },
      ending,
      me.fallen ? "fallen" : me.hp > 0 ? "rolling" : "wrecked",
      streak,
    );
    const allStars = { ...p.stars, [p.arena]: had | stars };
    prefs.set({
      wins: p.wins + Number(win),
      streak,
      best: Math.max(p.best, streak),
      stars: allStars,
      ...pace,
    });
    slow = win && stats.lastKnockoutMine && !p.reduced;
    outroClock = 0;
    outroFocus = starCar(game);
    controls.clear();
    audio.result(ending);
    show("outro", {
      cue: null,
      go: false,
      crumbling: false,
      closing: 0,
      crew: crewOf(game),
      result: {
        ending,
        stars,
        saved: had,
        fresh: stars & ~had,
        stats,
        streak,
        sharper: sharperRivals(p.challenge, pace.challenge),
        trick: trickOf(p.arena, game.config.walls),
        next: nextArena(p.arena, allStars),
      },
    });
  }

  const tick = () => {
    const game = round.current,
      me = game.cars[0],
      working = me.hp > 0 && !me.fallen,
      charging = chargeOnNextTick(game);
    controls.prepareTick(last, me.fuel > 0, me.power !== null, charging);
    const pressed = controls.input.power;
    const asked = me.power;
    sim.step(game, controls.input);
    controls.spent();
    if (me.fallen && fellAt === null) {
      fellAt = last;
      controls.clear();
    } else if (working && me.hp <= 0) controls.clearActions();
    if (
      pressed &&
      !game.events.some((e) => e.kind === "power" && e.id === 0) &&
      !me.fallen
    ) {
      refused = asked ?? me.power;
      powerReady.refuse(game.time);
    }
    if (game.events.length) {
      observe(stats, game.events);
      for (const e of game.events) events.push(e);
    }
    terrain.observe(game, moment);
    if (trick.observe(game, sim.floorState(game))) cheerTrick(game);
    if (game.winner === null) return !holds(game);
    finish();
    return false;
  };
  /** True when this tick holds a good ram by the child, so the world stops for a moment. */
  function holds(game: Game) {
    if (prefs.get().reduced || game.time - heldAt < HOLD_REST) return false;
    for (const e of game.events) {
      if (e.kind !== "hit" || e.sourceId !== 0 || !e.damage) continue;
      const strong = (e.speed ?? 0) >= STRONG || (e.dive ?? 0) >= DIVE;
      hold = Math.max(
        hold,
        e.panel === "rear" ? HOLD_REAR : strong ? HOLD_STRONG : 0,
      );
    }
    if (hold > 0) heldAt = game.time;
    return hold > 0;
  }
  function cheerTrick(game: Game) {
    const { arena, walls } = game.config,
      fresh = !((prefs.get().stars[arena] ?? 0) & STARS.trick);
    stats.trick = true;
    signal({ kind: "trick", trick: trickOf(arena, walls), fresh });
    audio.trick();
    voice.say(fresh ? "Trick star!" : "Super trick!");
    // One joy at a time.
    cheer = false;
    lastJoy = lastSmash = game.time;
  }

  function moment(kind: TerrainKind, car: Car, size: number) {
    audio.terrain(kind, size, car, loop.poses, focus.id);
    if (car.id !== 0) return;
    if (kind === "leap") coach.done("jump");
    if (kind === "land" && size >= JUMP && car.hp > 0) {
      coach.done("jump");
      landed = round.current.time;
      cheer = true;
    }
  }
  function joy(smash: boolean) {
    const { time } = round.current;
    cheer = false;
    if (smash ? time - lastSmash < SMASH_REST : !jumpIsSpecial(time)) return;
    signal({ kind: "jump", smash });
    audio.jump(smash);
    if (smash || !jumps) voice.say(smash ? "Super smash!" : "Nice jump!");
    if (smash) lastSmash = time;
    else jumps++;
    lastJoy = time;
  }
  const jumpIsSpecial = (time: number) =>
    jumps < MOST_JUMPS && time - lastJoy >= JOY_REST;

  /** The result stands. The simulation only rolls the cars to a halt. */
  const rollOut = () => sim.step(round.current, controls.input);

  function buildUp(game: Game) {
    const me = game.cars[0];
    if (me.fallen) return;
    const phase = game.time % CHARGE_SECONDS,
      nextSquare = Math.floor((phase / CHARGE_SECONDS) * 3),
      waiting = me.hp > 0 && me.fuel <= 0;
    if (nextSquare !== square) {
      if (nextSquare > square) {
        audio.square(nextSquare, waiting);
        signal({ kind: "square", index: nextSquare - 1 });
      }
      square = nextSquare;
    }
    const left = Math.ceil(CHARGE_SECONDS - phase);
    if (left !== chargeSecond) {
      chargeSecond = left;
      if (waiting && left <= 4) audio.chargeTick(4 - left);
    }
  }
  function watchFloor(game: Game) {
    const floor = sim.floorState(game);
    if (floor.fallen > fallen) audio.crumble(true);
    fallen = floor.fallen;
    if (!floor.warning) {
      warnedAt = -1;
      return false;
    }
    if (warnedAt < 0) warnedAt = game.time;
    // Long enough to see which part it is. A child on that part keeps the warning.
    const underDriver =
      !!stage && onFallingPart(stage, game.cars[0], floor.warning);
    if (underDriver) warnedOnIt = game.time;
    const tell =
      game.time - warnedAt < SHOW_WARNING || game.time - warnedOnIt < 1;
    if (tell) {
      const beep = Math.floor(game.time * 1.25);
      if (beep !== warned) {
        warned = beep;
        audio.crumble(false, underDriver);
      }
    }
    return tell;
  }
  /** The clock of a round with walls: silent until the last ten seconds, then a beat for each. */
  function closing(game: Game) {
    const left = sim.timeLeft?.(game) ?? null;
    if (left === null || left > LAST_SECONDS) return 0;
    const now = Math.max(1, Math.ceil(left));
    if (now !== hud.closing) {
      audio.count(now);
      if (now === LAST_SECONDS) voice.say("Ten seconds!");
    }
    return now;
  }
  function tell(game: Game) {
    for (const e of events) {
      const me = game.cars[0];
      if (e.kind === "hit" && (e.damage ?? 0) > 0) {
        if (e.sourceId === 0 && e.id !== 0)
          signal({
            kind: "struckRival",
            id: e.id,
            how: e.panel ?? "side",
            firstRear: e.panel === "rear" && stats.rears === 1,
          });
        if (e.sourceId === 0 && e.panel === "rear") coach.done("rear");
        if (e.sourceId === 0 && (e.dive ?? 0) >= DIVE) joy(true);
      }
      const contact =
        e.kind === "hit" || e.kind === "block" || e.kind === "bump";
      if (contact && (e.id === 0 || (e.kind === "bump" && e.sourceId === 0))) {
        const other = game.cars[e.id === 0 ? (e.sourceId ?? -1) : e.id];
        signal({
          kind: "struck",
          how: e.kind === "hit" ? (e.panel ?? "side") : (e.kind as "bump"),
          angle: other
            ? bearing(me.x, me.z, me.a, other.x, other.z)
            : bearing(me.x, me.z, me.a, e.x, e.z),
        });
      }
      if (
        (e.kind === "wreck" || e.kind === "fall") &&
        e.id !== 0 &&
        e.sourceId === 0
      )
        signal({ kind: "knockout" });
      if (e.id !== 0) continue;
      if (e.kind === "charge") {
        signal({ kind: "charge" });
        if (me.power) voice.say(powerNames[me.power]);
      }
      if (e.kind === "power" && e.power) {
        coach.done("power");
        signal({ kind: "power", power: e.power });
        voice.say(`${powerNames[e.power]}!`);
      }
    }
  }
  /** Copies the few facts React shows. Cheap string first, so most frames stop here. */
  function publish(game: Game, crumbling: boolean, closing: number, cue: Cue) {
    const me = game.cars[0],
      crew = crewOf(game),
      fuelled = me.fuel > 0,
      wrecked = me.hp <= 0 && !me.fallen,
      frozen = me.freeze > 0 && !me.fallen,
      active =
        `${me.shield > 0 ? "shield " : ""}${me.ghost > 0 ? "ghost " : ""}${me.magnet > 0 ? "magnet" : ""}`.trim();
    const watching = focus.away,
      fast = me.fallen && watchClock > WATCH_BEFORE_FAST,
      go = goClock > 0;
    const key = `${crew}${me.power}${powerReady.ready}${fuelled}${wrecked}${frozen}${active}${watching}${fast}${go}${crumbling}${closing}-${cue}${me.fallen}`;
    if (key === lastHud) return;
    lastHud = key;
    set({
      crew,
      power: me.power,
      powerReady: powerReady.ready,
      fuelled,
      wrecked,
      frozen,
      active,
      watching,
      fast,
      go,
      crumbling,
      closing,
      cue,
      fallen: me.fallen,
    });
  }

  function advance(dt: number) {
    const game = round.current,
      screen = hud.screen;
    controls.frame(dt);
    if (screen === "countdown") {
      beatClock += dt;
      const beat = 3 - Math.floor(beatClock / BEAT);
      if (beat > 0 && beat !== hud.count) {
        audio.count(beat);
        set({ count: beat });
      }
      const cue = coach.update(game, controls.input.steer, false, dt);
      if (cue !== hud.cue) set({ cue });
      // GO waits for the 3D engine, but never longer than 3 s.
      if (beat <= 0 && (prepared || beatClock > 3 * BEAT + 3)) {
        audio.count(0);
        goClock = 0.9;
        controls.spent();
        show("playing", { go: true });
      }
      return dt;
    }
    if (screen === "playing") {
      const me = game.cars[0];
      goClock = Math.max(0, goClock - dt);
      if (hold > 0) {
        // Real time runs on. The rest of this frame belongs to the world again.
        const rest = dt - hold;
        hold = Math.max(0, -rest);
        if (rest <= 0) return dt * CREEP;
        dt = rest;
      }
      watchClock = me.fallen ? watchClock + dt : 0;
      const pace = watchClock > WATCH_BEFORE_FAST ? 2 : 1;
      loop.advance(game, dt * pace, tick);
      if (hud.screen !== "playing") return dt;
      powerReady.update(game);
      focus.update(game, dt);
      buildUp(game);
      // Wait a moment: the landing may still end in a ram, and that is the bigger joy.
      if (cheer && game.time - landed > 0.35) {
        if (me.fallen) cheer = false;
        else joy(false);
      }
      publish(
        game,
        watchFloor(game),
        closing(game),
        coach.update(game, controls.input.steer, true, dt, powerReady.coach),
      );
      return dt * pace;
    }
    if (screen === "outro" || screen === "result") {
      outroClock += dt;
      const worldDt =
        slow && screen === "outro" && outroClock < SLOW_SECONDS ? dt * 0.3 : dt;
      loop.advance(game, worldDt, rollOut);
      if (screen === "outro" && outroClock >= OUTRO) {
        outroClock = 0;
        show("result");
      }
      return worldDt;
    }
    return screen === "paused" ? 0 : dt;
  }

  function draw(dt: number) {
    const game = round.current,
      screen = hud.screen,
      p = prefs.get(),
      over = screen === "outro" || screen === "result";
    const view: View =
      screen === "garage"
        ? "menu"
        : over
          ? "outro"
          : focus.away
            ? "chase"
            : p.camera;
    frame.game = game;
    frame.view = view;
    frame.focus = over ? outroFocus : focus.id;
    frame.dt = dt;
    frame.reduced = p.reduced;
    scene?.render(frame);
  }
  function hear(game: Game) {
    const heard = game.cars[focus.id],
      playing = hud.screen === "playing";
    if (events.length) audio.events(events, game, loop.poses, focus.id);
    if (playing) audio.threat?.(game);
    let working = 0;
    for (const c of game.cars) if (!c.fallen && c.hp > 0) working++;
    audio.frame({
      active: playing && !heard.fallen,
      speed: Math.hypot(heard.vx, heard.vz),
      boosting: heard.boosting,
      steer: controls.input.steer,
      calm: focus.away,
      heat: playing ? Math.max(0, Math.min(1, (6 - working) / 3)) : 0,
    });
  }
  function trouble(error: unknown) {
    badFrames += 2;
    if (badFrames === 2) console.error("Orbit Outlaws: bad frame", error);
    if (badFrames > TOO_MANY_BAD_FRAMES)
      set({ error: "The 3D engine stopped." });
  }

  return {
    /** The live game. It is replaced at the start of each round. */
    round,
    controls,
    poses: loop.poses,
    heights: loop.heights,
    hud: () => hud,
    subscribe(listener: () => void) {
      hudListeners.add(listener);
      return () => void hudListeners.delete(listener);
    },
    /** Runs after every display frame, for wheel, radar and gauges. */
    onFrame(listener: () => void) {
      frameListeners.add(listener);
      return () => void frameListeners.delete(listener);
    },
    onSignal(listener: (s: Signal) => void) {
      signalListeners.add(listener);
      return () => void signalListeners.delete(listener);
    },
    get focus() {
      return focus.id;
    },
    attach(next: Scene | null) {
      scene = next;
    },
    /** Builds the chosen round ahead of time, from the idle garage. */
    warmUp() {
      if (hud.screen === "garage") prepare();
    },
    /** One display frame. A failure in one part never stops the next frame. */
    frame(now: number) {
      const dt = last ? steadyDt(Math.min((now - last) / 1000, 0.1)) : 0;
      last = now;
      if (hud.error) return;
      if (dark >= 0) waitInTheDark(dt);
      let worldDt = 0;
      events.length = 0;
      const before = badFrames;
      try {
        worldDt = advance(dt);
      } catch (error) {
        trouble(error);
      }
      try {
        if (events.length) tell(round.current);
        if (refused) {
          signal({ kind: "notNow", power: refused });
          audio.notNow();
          refused = null;
        }
        hear(round.current);
      } catch (error) {
        trouble(error);
      }
      try {
        draw(worldDt);
      } catch (error) {
        trouble(error);
      }
      try {
        for (const listener of frameListeners) listener();
      } catch (error) {
        trouble(error);
      }
      if (badFrames === before && badFrames > 0) badFrames--;
    },
    play,
    playNext,
    garage,
    refresh,
    pause,
    resume,
    context,
    skipOutro() {
      if (hud.screen !== "outro" || outroClock <= OUTRO_SKIP) return;
      outroClock = 0;
      show("result");
    },
    usePower(at = performance.now(), pointer?: number) {
      const me = round.current.cars[0];
      if (hud.screen !== "playing" || me.fallen || (!me.power && me.hp <= 0))
        return false;
      controls.firePower({ at, pointer }, me.power !== null);
      return true;
    },
    retryFromPress(at: number) {
      if (!canPressAgain(fellAt, at)) return false;
      play();
      return true;
    },
    trickRemaining() {
      const game = round.current,
        me = game.cars[0];
      return trickOpen && !me.fallen && me.hp > 0
        ? trick.remaining(game.time)
        : 0;
    },
    changeCamera() {
      prefs.set({
        camera: prefs.get().camera === "chase" ? "cockpit" : "chase",
      });
    },
  };
}
export type Match = ReturnType<typeof createMatch>;

function blank(screen: Screen): Hud {
  return {
    screen,
    count: 3,
    go: false,
    crew: "oooooooo",
    power: null,
    powerReady: false,
    fuelled: false,
    wrecked: false,
    fallen: false,
    frozen: false,
    active: "",
    watching: false,
    fast: false,
    crumbling: false,
    closing: 0,
    cue: null,
    result: null,
    error: "",
  };
}

/** Match the simulation's charge boundary so a queued tap can run on that tick. */
function chargeOnNextTick(game: Game) {
  const before = game.time + 1e-7;
  const passes = (period: number) =>
    Math.floor((before + TICK) / period) > Math.floor(before / period);
  return (
    passes(CHARGE_SECONDS) ||
    ((timeLeft(game) ?? Infinity) < LAST_RUSH.seconds &&
      passes(LAST_RUSH.every))
  );
}
function crewOf(game: Game) {
  let s = "";
  for (const c of game.cars) s += c.fallen ? "-" : c.hp > 0 ? "o" : "x";
  return s;
}
/** The car the closing shot celebrates: the child if still in, else a working car of the winners. */
function starCar(game: Game) {
  const me = game.cars[0];
  if (game.winner === null || game.winner === -1 || game.winner === me.team)
    if (!me.fallen && me.hp > 0) return 0;
  const hero =
    game.cars.find((c) => c.team === game.winner && !c.fallen && c.hp > 0) ??
    game.cars.find((c) => !c.fallen);
  return hero?.id ?? 0;
}
