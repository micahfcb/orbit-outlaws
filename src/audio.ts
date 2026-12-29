import type { Arena, Car, Game, GameEvent } from "./sim/types.ts";
import { RADIUS } from "./sim/rules.ts";
import type { Ending } from "./match/progress.ts";
import type { MatchAudio, Screen } from "./match/match.ts";
import type { TerrainKind } from "./match/terrain.ts";
import { MusicClock } from "./music.ts";
import { bake, hz, patches, type Cue } from "./audio/cues.ts";
import { scoreStep } from "./audio/score.ts";

const MUSIC_LEVEL = 0.55;
const EFFECT_LIMIT = 12;
const WORLD_LIMIT = 6;
const MUSIC_LIMIT = 9;
const PAN = 0.72;
const CONTACT = 2 * RADIUS;
export const REAR_WARNING_GAP = 0.92;
export const REAR_WARNING_REPEAT = 2.2;
type Group = "local" | "world" | "danger" | "music";
type Place = { gain: number; pan: number };
type Threat = Place & { sourceId: number };

function position(
  x: number,
  z: number,
  poses: Float32Array,
  listener: number,
  out: Place,
) {
  const i = listener * 3;
  const dx = x - poses[i],
    dz = z - poses[i + 1],
    heading = poses[i + 2];
  const distance = Math.hypot(dx, dz);
  out.pan =
    (PAN * (dx * Math.cos(heading) + dz * Math.sin(heading))) /
    Math.max(9, distance);
  out.gain = (listener === 0 ? 0.6 : 0.46) / (1 + (distance / 12) ** 2);
}

/**
 * A side approach can turn into a rear ram as the driver steers away.
 * Predict the relative crossing and leave room for both cars to turn.
 */
export function rearThreat(game: Game, out: Threat, skipId = -1) {
  const me = game.cars[0];
  out.gain = 0;
  out.pan = 0;
  out.sourceId = -1;
  if (!me || me.fallen || me.hp <= 0 || me.ghost > 0) return;
  const sin = Math.sin(me.a),
    cos = Math.cos(me.a);
  // Barriers keep more rivals in range. Wait for a closer, more clearly rearward threat.
  const walled = game.config.walls;
  const range = walled ? 11 : 12;
  const flank = walled ? 0.08 : 0.28;
  const crossingWidth = walled ? 4.3 : 4.6;
  let best = Infinity;
  for (let i = 0; i < game.cars.length; i++) {
    const rival = game.cars[i];
    if (
      rival.id === skipId ||
      rival.team === me.team ||
      rival.fallen ||
      rival.hp <= 0 ||
      rival.ghost > 0 ||
      rival.freeze > 0 ||
      Math.abs(rival.y - me.y) > 1.5
    )
      continue;
    const dx = rival.x - me.x,
      dz = rival.z - me.z;
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq < 16 || distanceSq > range * range) continue;
    const distance = Math.sqrt(distanceSq);
    const behind = dz * cos - dx * sin;
    if (behind < -flank * distance) continue;
    const aim = (-dx * Math.sin(rival.a) + dz * Math.cos(rival.a)) / distance;
    if (aim < 0.34) continue;
    const side = dx * cos + dz * sin;

    const vx = rival.vx - me.vx,
      vz = rival.vz - me.vz;
    const approach = -(dx * vx + dz * vz);
    if (approach < 0.3 * distance) continue;
    const speedSq = vx * vx + vz * vz;
    const miss = Math.abs(dx * vz - dz * vx) / Math.sqrt(speedSq);
    const lead =
      approach / speedSq -
      Math.sqrt(Math.max(0, CONTACT * CONTACT - miss * miss) / speedSq);
    // Turning away can put the driver's rear in a crossing rival's path.
    const turningAway = side * (me.vx * cos + me.vz * sin) > 5;
    const closeFlank =
      distance < 11.3 &&
      miss < 3.5 &&
      (turningAway || behind > distance * 0.12);
    const crossing =
      lead >= 0.27 &&
      lead <= 1.65 &&
      miss <= crossingWidth &&
      (aim >= 0.62 || closeFlank);
    // Give a fast, curving approach a little more room than a straight crossing.
    const closing = approach / distance;
    const eta = (distance - CONTACT) / closing;
    const turboCutIn =
      rival.boosting &&
      behind > 0 &&
      aim > 0.48 &&
      eta >= 0.38 &&
      eta < 1.25 &&
      miss < crossingWidth + 1.5;
    if (!crossing && !turboCutIn) continue;
    const score = distance + 0.6 * miss;
    if (score >= best) continue;

    best = score;
    out.gain = Math.min(1, 0.58 + (14 - distance) / 23);
    out.pan = (PAN * side) / distance;
    out.sourceId = rival.id;
  }
}

export class AudioRig implements MatchAudio {
  ctx: AudioContext | null = null;
  voices = 0;
  private graph!: {
    master: GainNode;
    local: GainNode;
    world: GainNode;
    musicBus: GainNode;
    limiter: DynamicsCompressorNode;
    trim: GainNode;
    engine: {
      low: OscillatorNode;
      high: OscillatorNode;
      gain: GainNode;
      pan: StereoPannerNode;
      filter: BiquadFilterNode;
    };
  } | null;
  private releases = new Set<() => void>();
  private musicVoices = 0;
  private worldVoices = 0;
  private sound = true;
  private music = true;
  private hidden = false;
  private screen: Screen = "garage";
  private arenaId: Arena = "lava";
  private clock = new MusicClock();
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextEngine = 0;
  private wasBoosting = false;
  private turboPending = false;
  private activity = 0;
  private barActivity = 0;
  private livelyUntil = 0;
  private phrase = -1;
  private quietUntil = 0;
  private dangerUntil = 0;
  private rewardUntil = 0;
  private lastThreat = -Infinity;
  private lastThreatSource = -1;
  private lastFloor = -Infinity;
  private threatPlace = { gain: 0, pan: 0, sourceId: -1 };
  private eventPlace = { gain: 0, pan: 0 };
  private talking = false;
  private mixMusic = -1;
  private mixWorld = -1;
  private mixLocal = -1;
  private bank = new Map<Cue, AudioBuffer[]>();
  private cueList = Object.keys(patches) as Cue[];
  private warmIndex = 0;
  private take = 0;

  unlock() {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = "playback";
      if (!this.ctx) this.build();
      if (this.ctx?.state !== "running")
        void this.ctx?.resume().catch(() => {});
      this.sync();
    } catch {
      // Audio is optional on this device.
    }
  }

  private build() {
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.14;
    const bus = (gain: number, to: AudioNode) => {
      const node = ctx.createGain();
      node.gain.value = gain;
      node.connect(to);
      return node;
    };
    const trim = bus(0.87, ctx.destination);
    limiter.connect(trim);
    const master = bus(0.82, limiter);
    const local = bus(0.9, master);
    const world = bus(0.78, master);
    const musicBus = bus(0, master);
    const pan = ctx.createStereoPanner();
    pan.connect(world);
    const gain = bus(0, pan);
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = 1350;
    filter.connect(gain);
    const low = ctx.createOscillator(),
      high = ctx.createOscillator();
    low.type = "sawtooth";
    high.type = "triangle";
    high.frequency.value = 345;
    low.frequency.value = 125;
    low.connect(filter);
    high.connect(filter);
    low.start();
    high.start();
    this.graph = {
      master,
      local,
      world,
      musicBus,
      limiter,
      trim,
      engine: { low, high, gain, pan, filter },
    };
    this.ctx = ctx;
    // These are needed even if the first gesture goes straight to the race.
    for (const cue of [
      "click",
      "count3",
      "count2",
      "count1",
      "go",
      "bass",
      "lead",
      "brass",
      "pulse",
      "padTone",
      "kick",
      "rim",
      "hat",
    ] as const)
      this.buffer(cue, 0);
  }

  settings(sound: boolean, music: boolean) {
    this.sound = sound;
    this.music = music;
    this.sync();
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.sync();
  }

  stage(screen: Screen) {
    const previous = this.screen;
    this.screen = screen;
    if (previous === screen) return;
    if (screen !== "playing") this.clearEngine();
    if (screen === "countdown" || screen === "garage") {
      this.activity = this.barActivity = 0;
      this.livelyUntil =
        this.quietUntil =
        this.dangerUntil =
        this.rewardUntil =
          0;
      this.lastThreat = this.lastFloor = -Infinity;
      this.phrase = -1;
      this.clock.step = 0;
    }
    this.sync();
    if (screen === "paused") this.play("pause", "local", 0.9);
    if (screen === "garage") this.click();
    if (
      previous === "paused" &&
      (screen === "playing" || screen === "countdown")
    )
      this.play("resume");
  }

  /** Call at the start of a round, before the countdown. */
  arena(arena: Arena) {
    this.arenaId = arena;
  }

  /** Call each match frame with the current game. It queues a cue for the audio clock. */
  threat(game: Game) {
    if (!this.audible || this.screen !== "playing") return;
    const now = this.ctx!.currentTime;
    const elapsed = now - this.lastThreat;
    if (elapsed < REAR_WARNING_GAP) return;
    rearThreat(
      game,
      this.threatPlace,
      elapsed < REAR_WARNING_REPEAT ? this.lastThreatSource : -1,
    );
  }

  nextStage() {
    this.play("next");
  }

  private get audible() {
    return !!this.ctx && this.sound && !this.hidden;
  }

  private sync() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.graph!.master.gain.setTargetAtTime(this.audible ? 0.82 : 0, now, 0.02);
    if (this.audible) {
      this.timer ??= setInterval(() => this.score(), 25);
    } else {
      this.stopTimer();
      this.clearEngine();
    }
    this.updateMix(now);
  }

  private stopTimer() {
    this.clock.stop();
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private updateMix(now: number) {
    const danger = now < this.dangerUntil;
    const reward = now < this.rewardUntil;
    const playing = this.screen === "playing";
    const enabled =
      this.audible &&
      this.music &&
      (playing || this.screen === "garage") &&
      now >= this.quietUntil;
    const level = MUSIC_LEVEL * (playing ? 1 : 0.72);
    const music = enabled
      ? level *
        Math.min(this.talking ? 0.23 : 1, danger ? 0.18 : reward ? 0.47 : 1)
      : 0;
    const world = danger ? 0.27 : this.talking ? 0.42 : 0.78;
    const local = this.talking ? 0.54 : 0.9;
    if (this.mixMusic !== music) {
      this.graph!.musicBus.gain.setTargetAtTime(
        music,
        now,
        music < this.mixMusic ? 0.014 : 0.12,
      );
      this.mixMusic = music;
    }
    if (this.mixWorld !== world) {
      this.graph!.world.gain.setTargetAtTime(
        world,
        now,
        world < this.mixWorld ? 0.013 : 0.12,
      );
      this.mixWorld = world;
    }
    if (this.mixLocal !== local) {
      this.graph!.local.gain.setTargetAtTime(
        local,
        now,
        local < this.mixLocal ? 0.018 : 0.12,
      );
      this.mixLocal = local;
    }
    if (enabled) this.clock.start(now);
    else this.clock.stop();
  }

  private duck(length: number, danger = false) {
    if (!this.audible) return;
    const now = this.ctx!.currentTime;
    if (danger) this.dangerUntil = Math.max(this.dangerUntil, now + length);
    else this.rewardUntil = Math.max(this.rewardUntil, now + length);
    this.updateMix(now);
  }

  dispose() {
    this.stopTimer();
    for (const release of this.releases) release();
    if (this.graph) {
      const { engine, master, musicBus, world, local, limiter, trim } =
        this.graph;
      engine.low.stop();
      engine.high.stop();
      for (const node of [
        engine.low,
        engine.high,
        engine.filter,
        engine.gain,
        engine.pan,
        master,
        musicBus,
        world,
        local,
        limiter,
        trim,
      ])
        node.disconnect();
      this.graph = null;
    }
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.bank.clear();
    this.warmIndex = this.take = 0;
    this.voices = this.musicVoices = this.worldVoices = 0;
    this.mixMusic = this.mixLocal = this.mixWorld = -1;
    this.clearEngine();
  }

  private buffer(cue: Cue, take: number) {
    let takes = this.bank.get(cue);
    if (!takes) this.bank.set(cue, (takes = []));
    return (takes[take] ??= bake(this.ctx!, cue, take));
  }

  private play(
    cue: Cue,
    group: Group = "local",
    volume = 1,
    pan = 0,
    time = this.ctx?.currentTime ?? 0,
    rate = 1,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.audible || volume < 0.024) return;
    const score = group === "music",
      world = group === "world";
    if (
      score
        ? this.musicVoices >= MUSIC_LIMIT
        : this.voices - this.musicVoices >= EFFECT_LIMIT
    )
      return;
    if (world && this.worldVoices >= WORLD_LIMIT) return;
    // Leave two slots for warnings even during a local pile-up.
    if (
      !score &&
      group !== "danger" &&
      this.voices - this.musicVoices >= EFFECT_LIMIT - 2
    )
      return;
    const variants = patches[cue][2] ?? 1;
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(
      cue,
      variants === 1 ? 0 : this.take++ % variants,
    );
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    const bus = score
      ? this.graph!.musicBus
      : world
        ? this.graph!.world
        : group === "danger"
          ? this.graph!.master
          : this.graph!.local;
    const stereo = Math.abs(pan) > 0.025 ? ctx.createStereoPanner() : null;
    source.connect(gain);
    if (stereo) {
      stereo.pan.value = pan;
      gain.connect(stereo);
      stereo.connect(bus);
    } else gain.connect(bus);
    this.voices++;
    if (score) this.musicVoices++;
    if (world) this.worldVoices++;
    const release = () => {
      source.onended = null;
      this.releases.delete(release);
      source.disconnect();
      gain.disconnect();
      stereo?.disconnect();
      this.voices--;
      if (score) this.musicVoices--;
      if (world) this.worldVoices--;
    };
    this.releases.add(release);
    source.onended = release;
    source.start(time);
  }

  click() {
    this.play("click");
  }

  count(beat: number) {
    if (beat > 0 && (this.screen === "playing" || beat > 3)) {
      this.closing(beat);
    } else {
      if (!beat) this.duck(0.45);
      this.play(
        beat === 3
          ? "count3"
          : beat === 2
            ? "count2"
            : beat === 1
              ? "count1"
              : "go",
      );
    }
  }

  closing(seconds: number) {
    this.duck(0.33, true);
    this.play(
      seconds <= 3 ? "timeLow" : "time",
      "danger",
      seconds <= 3 ? 0.9 : 0.7,
    );
  }

  square(index: number, waiting: boolean) {
    this.play(
      index === 1 ? "square1" : index === 2 ? "square2" : "square3",
      "local",
      waiting ? 0.7 : 0.35,
    );
  }

  notNow() {
    this.play("empty", "local", 0.83);
  }

  chargeTick(step: number) {
    this.play(
      step === 0
        ? "tick0"
        : step === 1
          ? "tick1"
          : step === 2
            ? "tick2"
            : "tick3",
      "local",
      0.55,
    );
  }

  star(index: number, earned: boolean) {
    if (earned) this.duck(0.45);
    this.play(
      earned
        ? index === 0
          ? "star0"
          : index === 1
            ? "star1"
            : index === 2
              ? "star2"
              : "star3"
        : "noStar",
      "local",
      earned ? 0.79 : 0.63,
    );
  }

  result(ending: Ending) {
    if (!this.audible) return;
    this.quietUntil = this.ctx!.currentTime + 1.8;
    this.updateMix(this.ctx!.currentTime);
    this.play(ending, "local", ending === "win" ? 0.98 : 0.83);
  }

  crumble(collapsed: boolean, underDriver = true) {
    if (!this.audible) return;
    if (collapsed) {
      this.duck(0.73, true);
      this.play("collapse", "danger", 0.82);
    } else {
      if (underDriver) {
        this.lastFloor = this.ctx!.currentTime;
        this.duck(0.54, true);
      }
      this.play(
        "floor",
        underDriver ? "danger" : "world",
        underDriver ? 0.92 : 0.37,
      );
    }
  }

  events(
    events: readonly GameEvent[],
    game: Game,
    poses: Float32Array,
    listener: number,
  ) {
    if (!this.audible) return;
    this.arenaId = game.config.arena;
    for (const event of events) this.event(event, game, poses, listener);
  }

  private event(
    event: GameEvent,
    game: Game,
    poses: Float32Array,
    listener: number,
  ) {
    const mine = event.id === 0 || event.sourceId === 0;
    const rear = event.panel === "rear";
    const place = this.eventPlace;
    position(event.x, event.z, poses, listener, place);
    const group = mine ? "local" : "world";
    const gain = mine ? 1 : place.gain;
    const pan = place.pan;
    switch (event.kind) {
      case "hit":
        if (mine) {
          this.duck(rear ? 0.53 : 0.31, event.id === 0 && rear);
          this.livelyUntil = this.ctx!.currentTime + 4;
        }
        if (event.sourceId === 0)
          this.play(
            rear ? "rearMine" : "sideMine",
            group,
            rear ? gain : gain * 0.76,
            pan * 0.45,
          );
        else if (event.id === 0)
          this.play("hurt", rear ? "danger" : group, rear ? 0.89 : 0.73, pan);
        else this.play(rear ? "rear" : "side", group, gain, pan);
        break;
      case "bump":
        this.play(
          "bump",
          group,
          gain * Math.min(0.84, 0.32 + (event.speed ?? 12) / 31),
          pan,
        );
        break;
      case "block":
        this.play("block", group, gain * 0.76, pan);
        break;
      case "wreck":
      case "fall":
        if (event.id === 0) this.duck(event.kind === "fall" ? 1.0 : 0.72, true);
        this.play(
          event.kind,
          event.id === 0 ? "danger" : group,
          gain * 0.83,
          pan,
        );
        if (event.id !== 0 && event.sourceId === 0)
          this.play("knockout", "local", 0.87);
        break;
      case "power":
        if (!event.power) break;
        if (event.id === 0) this.duck(0.59);
        this.play(event.power, group, gain * 0.77, pan);
        break;
      case "charge":
        if (event.id === 0) {
          this.duck(0.64);
          this.play(
            game.cars[0].hp > 0 ? "charge" : "chargeWreck",
            "local",
            0.9,
          );
        }
        break;
      case "bounce":
      case "pad":
      case "thud":
        if (event.id !== listener && gain < 0.12) break;
        this.play(
          event.kind === "bounce" ? "spring" : event.kind,
          group,
          (event.id === listener ? Math.max(0.55, gain) : gain) *
            Math.min(0.9, 0.46 + (event.speed ?? 10) / 42),
          pan,
        );
        break;
      case "land":
        // Terrain observes the actual drop height and owns the landing cue.
        break;
    }
  }

  terrain(
    kind: TerrainKind,
    size: number,
    car: Car,
    poses: Float32Array,
    listener: number,
  ) {
    if (!this.audible) return;
    const place = this.eventPlace;
    position(car.x, car.z, poses, listener, place);
    const own = car.id === listener;
    if (!own && place.gain < 0.12) return;
    this.play(
      kind,
      car.id === 0 ? "local" : "world",
      (car.id === 0 ? 1 : own ? 0.55 : place.gain) *
        Math.min(0.92, 0.46 + size * 0.18),
      place.pan,
    );
  }

  jump(smash: boolean) {
    if (smash) this.duck(0.48);
    this.play(smash ? "smash" : "jump", "local", 0.75);
  }

  trick() {
    this.duck(0.74);
    this.play("trick", "local", 0.9);
  }

  private clearEngine() {
    this.wasBoosting = this.turboPending = false;
    this.threatPlace.gain = 0;
    this.nextEngine = 0;
    if (this.ctx)
      this.graph!.engine.gain.gain.setTargetAtTime(
        0,
        this.ctx.currentTime,
        0.05,
      );
  }

  frame(state: Parameters<MatchAudio["frame"]>[0]) {
    if (!this.audible || this.screen !== "playing") return;
    const now = this.ctx!.currentTime;
    const driving = state.active && !state.calm;
    this.activity = driving ? (state.heat > 0.65 ? 2 : 1) : 0;
    if (driving && state.boosting && !this.wasBoosting)
      this.turboPending = true;
    this.wasBoosting = driving && state.boosting;
    if (now < this.nextEngine) return;
    this.nextEngine = now + 0.05;
    const engine = this.graph!.engine;
    const speed = Math.min(24, state.speed);
    const boost = state.boosting ? 1 : 0;
    const pitch = 105 + speed * 5 + boost * 49;
    engine.low.frequency.setTargetAtTime(pitch, now, 0.075);
    engine.high.frequency.setTargetAtTime(pitch * 2.01, now, 0.075);
    engine.filter.frequency.setTargetAtTime(
      580 + speed * 26 + boost * 400,
      now,
      0.075,
    );
    engine.pan.pan.setTargetAtTime(driving ? state.steer * 0.24 : 0, now, 0.1);
    engine.gain.gain.setTargetAtTime(
      driving ? 0.034 + boost * 0.009 : state.active ? 0.009 : 0,
      now,
      0.075,
    );
  }

  private score() {
    if (!this.audible) return;
    const now = this.ctx!.currentTime;
    // The native speech mixer is outside Web Audio. Poll on the same audio timer.
    try {
      const speech = globalThis.speechSynthesis;
      this.talking = Boolean(speech && (speech.pending || speech.speaking));
    } catch {
      this.talking = false;
    }
    if (this.threatPlace.gain) {
      if (now - this.lastFloor > 0.48) {
        this.lastThreat = now;
        this.lastThreatSource = this.threatPlace.sourceId;
        this.duck(0.52, true);
        this.play(
          "rearDanger",
          "danger",
          this.threatPlace.gain,
          this.threatPlace.pan,
        );
      }
      this.threatPlace.gain = 0;
    }
    if (this.turboPending) {
      this.turboPending = false;
      this.livelyUntil = now + 4;
      this.play("turbo", "local", 0.84);
    }
    this.updateMix(now);
    this.clock.schedule(now, (step, time) => {
      if (!step) this.phrase++;
      if (step % 8 === 0) {
        this.barActivity =
          this.activity === 0
            ? 0
            : Math.max(this.activity, now < this.livelyUntil ? 2 : 0);
      }
      scoreStep(
        this.arenaId,
        step,
        Math.max(0, this.phrase),
        this.barActivity,
        (cue, note, gain, offset = 0) => {
          const rate = note ? hz(note) / hz(cue === "bass" ? 60 : 72) : 1;
          this.play(cue, "music", gain, 0, time + offset, rate);
        },
      );
    });
    // Spread preparation over multiple scheduler ticks. A cue can still play immediately.
    const cue = this.cueList[this.warmIndex];
    if (cue) {
      const takes = this.bank.get(cue);
      let i = 0;
      while (takes?.[i]) i++;
      if (i < (patches[cue][2] ?? 1)) this.buffer(cue, i);
      else this.warmIndex++;
    }
  }
}
