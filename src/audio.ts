import type { Car, Game, GameEvent, Power } from "./sim/types.ts";
import type { Ending } from "./match/progress.ts";
import type { MatchAudio, Screen } from "./match/match.ts";
import type { TerrainKind } from "./match/terrain.ts";
import { MusicClock, musicStep } from "./music.ts";
import { bearing } from "./radar.ts";

type Place = { gain: number; pan: number };
type Shape = {
  to?: number;
  type?: OscillatorType;
  delay?: number;
  attack?: number;
  cutoff?: number;
  place?: Place;
};
const HERE: Place = { gain: 1, pan: 0 };
/** Quiet, far sounds are dropped first when this many are already playing. */
const BUSY = 34;
const MUSIC_LEVEL = 0.42;
/** Quieter than this, a sound of the floor is not worth a voice. */
const NEAR = 0.12;

/** How loud and on which side a place on the floor is heard from the followed car. */
function placeOf(
  px: number,
  pz: number,
  mine: boolean,
  poses: Float32Array,
  listener: number,
): Place {
  const x = poses[listener * 3],
    z = poses[listener * 3 + 1],
    d = Math.hypot(px - x, pz - z),
    near = 1 / (1 + (d / 12) ** 2);
  return {
    gain: (mine ? 1 : near * 0.62) * (listener !== 0 ? 0.45 : 1),
    pan:
      d < 0.5
        ? 0
        : Math.sin(bearing(x, z, poses[listener * 3 + 2], px, pz)) *
          Math.min(1, d / 9) *
          0.75,
  };
}

/**
 * Original synthesized sound. Everything runs into one limiter, so a pile-up never distorts.
 *   effects, engine -> master -> limiter -> speakers
 *   music -> duck ----^
 */
export class AudioRig implements MatchAudio {
  ctx: AudioContext | null = null;
  /** One-shot voices playing now. Must return to 0 in silence. */
  voices = 0;
  private master!: GainNode;
  private effects!: GainNode;
  private musicBus!: GainNode;
  private duckGain!: GainNode;
  private noise!: AudioBuffer;
  private engine!: {
    low: OscillatorNode;
    high: OscillatorNode;
    tone: BiquadFilterNode;
    gain: GainNode;
    pan: StereoPannerNode;
    windTone: BiquadFilterNode;
    wind: GainNode;
  };
  private sound = true;
  private music = true;
  private hidden = false;
  private screen: Screen = "garage";
  private clock = new MusicClock();
  private timer: ReturnType<typeof setInterval> | null = null;
  private heat = 0;
  private skip = 0;
  private wasBoosting = false;

  // ---- power and routing ----
  unlock() {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = "playback";
      if (!this.ctx) this.build();
      if (this.ctx!.state !== "running") void this.ctx!.resume();
      this.sync();
    } catch {
      /* The game remains playable when audio is unavailable. */
    }
  }
  private build() {
    const ctx = new AudioContext();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -13;
    limiter.knee.value = 9;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    limiter.connect(ctx.destination);
    const bus = (value: number, to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(to);
      return g;
    };
    this.master = bus(0.8, limiter);
    this.effects = bus(0.72, this.master);
    this.duckGain = bus(MUSIC_LEVEL, this.master);
    this.musicBus = bus(0, this.duckGain);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    // Engine: two oscillators high enough for tablet speakers, plus rushing air for turbo.
    const pan = ctx.createStereoPanner();
    pan.connect(this.master);
    const gain = bus(0, pan),
      tone = ctx.createBiquadFilter();
    tone.frequency.value = 500;
    tone.Q.value = 2;
    tone.connect(gain);
    const low = ctx.createOscillator(),
      high = ctx.createOscillator(),
      half = bus(0.35, tone);
    low.type = "sawtooth";
    high.type = "square";
    low.connect(tone);
    high.connect(half);
    low.start();
    high.start();
    const wind = bus(0, pan),
      windTone = ctx.createBiquadFilter(),
      air = ctx.createBufferSource();
    windTone.type = "bandpass";
    windTone.frequency.value = 900;
    windTone.Q.value = 0.7;
    windTone.connect(wind);
    air.buffer = this.noise;
    air.loop = true;
    air.connect(windTone);
    air.start();
    this.engine = { low, high, tone, gain, pan, wind, windTone };
    this.ctx = ctx;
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
    this.screen = screen;
    if (screen !== "playing") this.quietEngine();
    this.sync();
  }
  private get audible() {
    return !!this.ctx && this.sound && !this.hidden;
  }
  private sync() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime,
      on = this.audible && this.music && this.screen !== "paused";
    this.master.gain.setTargetAtTime(this.audible ? 0.8 : 0, t, 0.04);
    this.musicBus.gain.setTargetAtTime(on ? 1 : 0, t, 0.06);
    if (on) {
      this.clock.start(t);
      this.timer ??= setInterval(() => this.score(), 30);
      this.score();
    } else {
      this.clock.stop();
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
    }
  }
  /** Pull the music down for a big moment, then let it return. */
  private duck(depth: number, hold: number) {
    if (!this.ctx) return;
    const g = this.duckGain.gain,
      t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(MUSIC_LEVEL * depth, t, 0.03);
    g.setTargetAtTime(MUSIC_LEVEL, t + hold, 0.35);
  }
  dispose() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.clock.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  // ---- voices ----
  private voice(
    source: OscillatorNode | AudioBufferSourceNode,
    filter: BiquadFilterNode | null,
    volume: number,
    start: number,
    length: number,
    attack: number,
    place: Place,
    out: AudioNode,
  ) {
    const ctx = this.ctx!,
      gain = ctx.createGain(),
      chain: AudioNode[] = [source];
    const peak = Math.max(0.0002, volume * place.gain);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    if (filter) chain.push(filter);
    chain.push(gain);
    if (place.pan) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = place.pan;
      chain.push(pan);
    }
    chain.push(out);
    for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
    this.voices++;
    source.onended = () => {
      this.voices--;
      for (let i = 0; i < chain.length - 1; i++) chain[i].disconnect();
    };
    source.start(start);
    source.stop(start + length + 0.02);
  }
  private tone(
    from: number,
    length: number,
    volume: number,
    shape: Shape = {},
  ) {
    const {
      to = from,
      type = "sine",
      delay = 0,
      attack = 0.004,
      cutoff = 0,
      place = HERE,
    } = shape;
    if (!this.audible || (this.voices > BUSY && place.gain < 0.5)) return;
    const ctx = this.ctx!,
      t = ctx.currentTime + delay,
      osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from)
      osc.frequency.exponentialRampToValueAtTime(Math.max(15, to), t + length);
    let filter: BiquadFilterNode | null = null;
    if (cutoff) {
      filter = ctx.createBiquadFilter();
      filter.frequency.value = cutoff;
    }
    this.voice(osc, filter, volume, t, length, attack, place, this.effects);
  }
  private hiss(
    kind: BiquadFilterType,
    from: number,
    length: number,
    volume: number,
    { to = from, q = 0.8, delay = 0, attack = 0.003, place = HERE } = {},
  ) {
    if (!this.audible || (this.voices > BUSY && place.gain < 0.5)) return;
    const ctx = this.ctx!,
      t = ctx.currentTime + delay,
      source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = 0.85 + Math.random() * 0.3;
    filter.type = kind;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    if (to !== from)
      filter.frequency.exponentialRampToValueAtTime(to, t + length);
    this.voice(source, filter, volume, t, length, attack, place, this.effects);
  }
  /** Uneven overtones make it sound like sheet metal. */
  private clang(pitch: number, length: number, volume: number, place: Place) {
    [1, 1.51, 2.33, 3.87].forEach((ratio, i) =>
      this.tone(pitch * ratio, length / (1 + i * 0.45), volume / (1 + i), {
        type: i ? "sine" : "triangle",
        place,
      }),
    );
  }

  // ---- menus and flow ----
  click() {
    this.tone(620, 0.06, 0.22, { to: 930, type: "triangle" });
    this.hiss("highpass", 5000, 0.02, 0.08);
  }
  count(beat: number) {
    if (beat > 0) {
      const f = [784, 659, 523][beat - 1] ?? 523;
      this.tone(f, 0.2, 0.3, { type: "square", cutoff: 2200 });
      this.tone(f / 4, 0.16, 0.5, { to: 60 });
      return;
    }
    this.duck(0.5, 0.5);
    for (const f of [523, 784, 1047])
      this.tone(f, 0.55, 0.22, { type: "sawtooth", cutoff: 3200 });
    this.tone(150, 0.4, 0.7, { to: 45 });
    this.hiss("bandpass", 700, 0.5, 0.35, { to: 3600 });
  }
  /** One of the three charge squares is full. */
  square(index: number, waiting: boolean) {
    const f = [523, 659, 784][index - 1] ?? 784,
      v = waiting ? 0.26 : 0.1;
    this.tone(f, 0.16, v, { type: "triangle" });
    this.tone(f * 2, 0.26, v * 0.6, { delay: 0.05 });
  }
  /** The power stays in its slot: two soft wooden knocks. */
  notNow() {
    for (const delay of [0, 0.12])
      this.tone(delay ? 262 : 311, 0.11, 0.24, { delay, type: "triangle" });
  }
  /** Rising ticks through the last seconds before turbo. */
  chargeTick(step: number) {
    const f = 620 * Math.pow(2, (step * 3) / 12);
    this.tone(f, 0.08, 0.17, { type: "square", cutoff: 3000 });
    this.hiss("bandpass", f * 2, 0.16, 0.08, { to: f * 3, q: 3 });
  }
  star(index: number, earned: boolean) {
    if (!earned) {
      this.tone(210, 0.12, 0.16, { to: 170, type: "triangle" });
      return;
    }
    const f = [659, 831, 988, 1319][index] ?? 1319;
    this.duck(0.6, 0.35);
    this.tone(f, 0.55, 0.32, { type: "triangle" });
    this.tone(f * 2, 0.7, 0.18, { delay: 0.03 });
    this.tone(f * 3, 0.5, 0.09, { delay: 0.06 });
    this.tone(140, 0.14, 0.4, { to: 60 });
    this.hiss("highpass", 6000, 0.35, 0.1, { delay: 0.02 });
  }
  result(ending: Ending) {
    if (ending === "win") {
      this.duck(0.15, 2.1);
      const phrase = [
        [523, 0, 0.16],
        [523, 0.16, 0.1],
        [523, 0.27, 0.1],
        [698, 0.38, 0.3],
        [880, 0.7, 0.22],
        [1047, 0.94, 0.95],
      ];
      for (const [f, delay, length] of phrase) {
        const brass: Shape = { delay, type: "sawtooth", cutoff: 2500 };
        this.tone(f, length, 0.24, brass);
        this.tone(f * 1.26, length, 0.13, brass);
        this.tone(f / 2, length, 0.22, { delay, type: "triangle" });
      }
      this.hiss("highpass", 4200, 1.1, 0.2, { delay: 0.94 });
      for (let i = 0; i < 7; i++)
        this.tone(1568 * Math.pow(2, i / 6), 0.22, 0.07, {
          delay: 1 + i * 0.07,
        });
      return;
    }
    // Warm and short, ending upward: "again!"
    this.duck(0.4, 1.1);
    const notes =
      ending === "loss" ? [392, 349, 440, 523] : [440, 440, 554, 554];
    notes.forEach((f, i) => {
      const length = i === 3 ? 0.6 : 0.24,
        delay = i * 0.19;
      this.tone(f, length, 0.24, { delay, type: "triangle" });
      this.tone(f / 2, length, 0.16, { delay });
    });
  }
  crumble(collapsed: boolean) {
    if (!collapsed) {
      this.tone(330, 0.2, 0.2, { to: 262, type: "square", cutoff: 1400 });
      this.hiss("lowpass", 500, 0.3, 0.2);
      return;
    }
    this.duck(0.5, 0.9);
    this.hiss("lowpass", 420, 1.6, 0.95, { to: 90, attack: 0.04 });
    this.tone(75, 1.1, 0.7, { to: 28, attack: 0.02 });
    for (let i = 0; i < 6; i++)
      this.hiss("bandpass", 700 + Math.random() * 1400, 0.09, 0.45, {
        delay: 0.05 + i * 0.13 + Math.random() * 0.06,
        q: 2,
      });
  }

  // ---- match events ----
  events(
    events: readonly GameEvent[],
    game: Game,
    poses: Float32Array,
    listener: number,
  ) {
    if (!this.audible) return;
    for (const e of events) {
      const mine = e.id === 0 || e.sourceId === 0,
        place = placeOf(e.x, e.z, mine, poses, listener);
      if (
        (e.kind === "wreck" || e.kind === "fall") &&
        e.id !== 0 &&
        e.sourceId === 0
      )
        this.triumph();
      if (place.gain < 0.03) continue;
      if (e.kind === "bump")
        this.bump(Math.max(0.35, Math.min(1, (e.speed ?? 12) / 20)), place);
      else if (e.kind === "bounce" || e.kind === "pad" || e.kind === "thud") {
        // Only the followed car and cars close to it.
        const near = placeOf(e.x, e.z, e.id === listener, poses, listener);
        if (near.gain < NEAR) continue;
        if (e.kind === "bounce") this.spring(near);
        else if (e.kind === "pad") this.rush(near);
        else this.thud(Math.min(1, 0.3 + (e.speed ?? 8) / 26), near);
      } else if (e.kind === "block") this.block(place);
      else if (e.kind === "hit") this.hit(e, mine, place);
      else if (e.kind === "wreck") this.wreck(mine, place);
      else if (e.kind === "fall") this.fall(mine, place);
      else if (e.kind === "power" && e.power) this.power(e.power, mine, place);
      else if (e.kind === "charge" && e.id === 0)
        this.charge(game.cars[0].hp > 0);
    }
  }
  /** Drops. Only the followed car and cars close to it are heard. */
  terrain(
    kind: TerrainKind,
    size: number,
    car: Car,
    poses: Float32Array,
    listener: number,
  ) {
    if (!this.audible) return;
    const own = car.id === listener,
      place = placeOf(car.x, car.z, own, poses, listener);
    if (place.gain < NEAR) return;
    if (kind === "leap") {
      this.hiss("bandpass", 700, 0.42, 0.34, {
        to: 2300,
        attack: 0.12,
        q: 1.1,
        place,
      });
      this.tone(330, 0.36, 0.1, { to: 560, attack: 0.08, place });
    } else if (kind === "land") {
      const force = Math.min(1, 0.35 + size * 0.2);
      this.tone(130, 0.16 + force * 0.16, force, { to: 38, place });
      this.hiss("lowpass", 1300, 0.16 + force * 0.1, force * 0.5, {
        to: 220,
        place,
      });
      // A tablet speaker cannot play the deep part. This knock carries it there.
      this.tone(620, 0.12 + force * 0.08, force * 0.5, {
        to: 260,
        type: "triangle",
        place,
      });
      this.hiss("bandpass", 1500, 0.07, force * 0.4, { to: 700, place });
      // The springs settle.
      this.tone(520, 0.12, force * 0.2, {
        to: 390,
        type: "triangle",
        delay: 0.1,
        place,
      });
    }
  }
  private spring(place: Place) {
    for (let i = 0; i < 4; i++)
      this.tone(230 + i * 46, 0.13, 0.5 / (1 + i * 0.5), {
        to: 480 + i * 60,
        type: "triangle",
        delay: i * 0.085,
        place,
      });
    this.tone(150, 0.14, 0.5, { to: 70, place });
  }
  private rush(place: Place) {
    this.hiss("bandpass", 600, 0.5, 0.42, { to: 4200, attack: 0.03, place });
    this.tone(280, 0.32, 0.16, { to: 840, type: "triangle", place });
  }
  /** Into a wall or a block: dull, so it never sounds like a hit on a rival. */
  private thud(force: number, place: Place) {
    this.tone(120, 0.18, 0.7 * force, { to: 46, place });
    this.hiss("lowpass", 900, 0.12, 0.4 * force, { to: 240, place });
    this.tone(430, 0.12, 0.65 * force, { to: 250, type: "triangle", place });
  }
  /** Joy after a drop. The bigger one is for a drop that ends in a ram. */
  jump(smash: boolean) {
    if (smash) this.duck(0.35, 0.6);
    (smash ? [659, 880, 1109, 1319, 1760] : [784, 1175]).forEach((f, i) => {
      const delay = (smash ? 0.1 : 0) + i * 0.07;
      this.tone(f, smash ? 0.34 : 0.22, 0.18, { delay, type: "triangle" });
      if (smash)
        this.tone(f / 2, 0.26, 0.1, { delay, type: "sawtooth", cutoff: 2600 });
    });
  }
  /** The trick of the stage worked: a quick climb, then a bell that rings on. */
  trick() {
    this.duck(0.3, 0.9);
    [523, 698, 880, 1175].forEach((f, i) =>
      this.tone(f, 0.16, 0.2, {
        delay: 0.12 + i * 0.065,
        type: "square",
        cutoff: 3200,
      }),
    );
    for (const f of [1397, 1760, 2093])
      this.tone(f, 0.9, 0.12, { delay: 0.4, type: "triangle" });
    this.hiss("highpass", 5200, 0.6, 0.12, { delay: 0.4 });
  }
  private bump(force: number, place: Place) {
    const pitch = 330 + Math.random() * 90;
    this.clang(pitch, 0.16 + force * 0.12, 0.42 * force, place);
    this.tone(170, 0.13, 0.65 * force, { to: 62, place });
    this.hiss("bandpass", 2400, 0.06, 0.3 * force, { place });
  }
  private hit(e: GameEvent, mine: boolean, place: Place) {
    const rear = e.panel === "rear";
    if (mine) this.duck(rear ? 0.4 : 0.6, rear ? 0.35 : 0.2);
    if (rear) {
      this.tone(135, 0.5, 1, { to: 28, place });
      this.hiss("lowpass", 5200, 0.42, 0.7, { to: 260, place });
      this.clang(205, 0.45, 0.34, place);
    } else {
      this.tone(180, 0.26, 0.75, { to: 48, place });
      this.hiss("lowpass", 3400, 0.2, 0.5, { to: 500, place });
      this.clang(290, 0.26, 0.26, place);
    }
    if (e.sourceId === 0) {
      // Reward: two bright notes for a side ram, a full lift for the rear.
      (rear ? [784, 1047, 1568] : [659, 880]).forEach((f, i) =>
        this.tone(f, 0.2, 0.17, {
          delay: 0.06 + i * 0.065,
          type: "square",
          cutoff: 3600,
        }),
      );
    } else if (e.id === 0)
      this.tone(rear ? 300 : 360, 0.3, 0.26, {
        to: rear ? 85 : 150,
        type: "sawtooth",
        cutoff: 1100,
        delay: 0.03,
      });
  }
  private block(place: Place) {
    this.clang(1180, 0.55, 0.28, place);
    this.tone(1760, 0.5, 0.16, { to: 2100, place });
    this.tone(210, 0.12, 0.5, { to: 90, place });
  }
  /** The child knocked a rival out. The same joy for a wreck and for a push over the edge. */
  private triumph() {
    [523, 659, 784, 1047].forEach((f, i) => {
      const delay = 0.24 + i * 0.075;
      this.tone(f, i === 3 ? 0.5 : 0.18, 0.2, {
        delay,
        type: "sawtooth",
        cutoff: 3000,
      });
      this.tone(f * 2, 0.3, 0.08, { delay });
    });
  }
  private wreck(mine: boolean, place: Place) {
    if (mine) this.duck(0.25, 0.8);
    this.tone(120, 0.9, 1, { to: 24, place });
    this.hiss("lowpass", 6500, 0.85, 0.8, { to: 130, place });
    this.clang(150, 0.8, 0.34, place);
    for (let i = 0; i < 3; i++)
      this.tone(88 - i * 14, 0.13, 0.36, {
        to: 40,
        type: "sawtooth",
        cutoff: 700,
        delay: 0.45 + i * 0.2,
        place,
      });
  }
  private fall(mine: boolean, place: Place) {
    if (mine) this.duck(0.2, 1.2);
    // The classic long falling whistle, then a soft puff far below.
    this.tone(1650, 1.15, 0.3, { to: 210, attack: 0.03, place });
    this.tone(1670, 1.15, 0.12, {
      to: 196,
      type: "triangle",
      attack: 0.03,
      place,
    });
    this.hiss("lowpass", 900, 0.4, 0.6, { to: 120, delay: 1.12, place });
    this.tone(95, 0.35, 0.6, { to: 35, delay: 1.12, place });
  }
  private charge(working: boolean) {
    this.duck(0.45, 0.7);
    this.hiss("bandpass", 500, 0.34, 0.3, { to: 5200, q: 1.4 });
    (working ? [523, 659, 784, 1047, 1319] : [523, 659]).forEach((f, i) => {
      this.tone(f, 0.34, 0.2, { delay: 0.05 + i * 0.055, type: "triangle" });
      this.tone(f * 2, 0.4, 0.08, { delay: 0.07 + i * 0.055 });
    });
    this.tone(110, 0.3, 0.5, { to: 220, delay: 0.05 });
  }
  private power(power: Power, mine: boolean, place: Place) {
    if (mine) this.duck(0.45, 0.6);
    const p = { place };
    if (power === "shield") {
      [392, 587, 784, 1175].forEach((f, i) =>
        this.tone(f, 0.75, 0.17, { ...p, delay: i * 0.045, attack: 0.06 }),
      );
      this.hiss("bandpass", 900, 0.6, 0.22, { ...p, to: 4600, attack: 0.1 });
    } else if (power === "magnet") {
      for (let i = 0; i < 5; i++)
        this.tone(105 + i * 14, 0.17, 0.42, {
          ...p,
          to: 230 + i * 26,
          type: "sawtooth",
          cutoff: 1500,
          delay: i * 0.13,
          attack: 0.05,
        });
    } else if (power === "shockwave") {
      this.tone(320, 0.85, 1, { ...p, to: 26 });
      this.hiss("lowpass", 7500, 0.75, 0.75, { ...p, to: 160 });
      this.tone(980, 0.2, 0.2, {
        ...p,
        to: 120,
        type: "sawtooth",
        cutoff: 2500,
      });
    } else if (power === "freeze") {
      for (let i = 0; i < 8; i++)
        this.tone(1900 + Math.random() * 2300, 0.3, 0.13, {
          ...p,
          delay: i * 0.045,
        });
      this.hiss("highpass", 3200, 0.6, 0.28, { ...p, to: 8200, attack: 0.03 });
      this.tone(1500, 0.6, 0.14, { ...p, to: 320, type: "triangle" });
    } else if (power === "repair") {
      for (let i = 0; i < 4; i++) {
        this.hiss("bandpass", 3000, 0.04, 0.5, { ...p, delay: i * 0.08, q: 3 });
        this.tone(420, 0.04, 0.2, {
          ...p,
          delay: i * 0.08,
          type: "square",
          cutoff: 2000,
        });
      }
      [523, 659, 784, 1047].forEach((f, i) =>
        this.tone(f, 0.32, 0.18, {
          ...p,
          delay: 0.34 + i * 0.075,
          type: "triangle",
        }),
      );
    } else {
      // Ghost: two voices sliding past each other, slightly out of tune.
      this.tone(430, 0.5, 0.2, { ...p, to: 860, attack: 0.12 });
      this.tone(446, 0.5, 0.2, { ...p, to: 840, attack: 0.12 });
      this.tone(860, 0.65, 0.18, { ...p, to: 380, delay: 0.42, attack: 0.05 });
      this.hiss("bandpass", 1300, 0.95, 0.14, {
        ...p,
        to: 500,
        attack: 0.25,
        q: 2,
      });
    }
  }

  // ---- engine ----
  private quietEngine() {
    this.wasBoosting = false;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engine.gain.gain.setTargetAtTime(0, t, 0.09);
    this.engine.wind.gain.setTargetAtTime(0, t, 0.09);
  }
  frame(s: Parameters<MatchAudio["frame"]>[0]) {
    this.heat = s.heat;
    if (!this.ctx || !this.sound || this.screen !== "playing") return;
    if (s.active && s.boosting && !this.wasBoosting && !s.calm) {
      this.hiss("bandpass", 420, 0.55, 0.6, { to: 3400, attack: 0.02 });
      this.tone(85, 0.5, 0.55, { to: 250, type: "sawtooth", cutoff: 900 });
      this.tone(190, 0.16, 0.6, { to: 60 });
    }
    this.wasBoosting = s.active && s.boosting;
    // Twenty updates a second is smooth, because every value glides.
    if (this.skip++ % 3) return;
    const t = this.ctx.currentTime,
      e = this.engine,
      pitch = 62 + s.speed * 5.2 + (s.boosting ? 46 : 0),
      loud = s.active ? (s.calm ? 0.45 : 1) : 0;
    e.low.frequency.setTargetAtTime(pitch, t, 0.08);
    e.high.frequency.setTargetAtTime(pitch * 1.505, t, 0.08);
    e.tone.frequency.setTargetAtTime(
      360 + s.speed * 28 + (s.boosting ? 900 : 0),
      t,
      0.08,
    );
    e.gain.gain.setTargetAtTime(loud * (s.boosting ? 0.1 : 0.062), t, 0.09);
    e.wind.gain.setTargetAtTime(loud * (s.boosting ? 0.17 : 0), t, 0.07);
    e.windTone.frequency.setTargetAtTime(700 + s.speed * 45, t, 0.12);
    e.pan.pan.setTargetAtTime(s.calm ? 0 : s.steer * 0.3, t, 0.1);
  }

  // ---- music ----
  private score() {
    const ctx = this.ctx;
    if (!ctx) return;
    this.clock.schedule(ctx.currentTime, (step, time) => {
      for (const note of musicStep(step, this.heat)) {
        const at = time + (note.offset ?? 0),
          filter = ctx.createBiquadFilter();
        if (note.kind === "hat" || note.kind === "snare") {
          const source = ctx.createBufferSource();
          source.buffer = this.noise;
          filter.type = "highpass";
          filter.frequency.value = note.kind === "hat" ? 6500 : 1700;
          this.voice(
            source,
            filter,
            note.volume,
            at,
            note.duration,
            0.003,
            HERE,
            this.musicBus,
          );
          continue;
        }
        const osc = ctx.createOscillator(),
          hz = 440 * Math.pow(2, (note.note - 69) / 12);
        osc.type = note.kind === "bass" ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(note.kind === "kick" ? 130 : hz, at);
        if (note.kind === "kick")
          osc.frequency.exponentialRampToValueAtTime(35, at + 0.16);
        filter.frequency.value =
          (note.kind === "bass" ? 400 : 1800) * (1 + this.heat * 0.9);
        this.voice(
          osc,
          filter,
          note.volume,
          at,
          note.duration,
          0.012,
          HERE,
          this.musicBus,
        );
      }
    });
  }
}
