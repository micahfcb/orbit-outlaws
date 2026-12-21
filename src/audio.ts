import type { Car, GameEvent } from "./game.ts";
import { MusicClock, musicStep } from "./music.ts";
/** Original Web Audio score: engine harmonics and tiny arcade stingers. */
export class AudioRig {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  engine: OscillatorNode | null = null;
  engineGain: GainNode | null = null;
  pan: StereoPannerNode | null = null;
  enabled = true;
  musicEnabled = true;
  musicGain: GainNode | null = null;
  musicClock = new MusicClock();
  musicTimer: ReturnType<typeof setInterval> | null = null;
  hidden = false;
  musicPaused = false;
  noise: AudioBuffer | null = null;
  syncMusic() {
    if (!this.ctx || !this.master) return;
    const on =
      this.enabled && this.musicEnabled && !this.hidden && !this.musicPaused;
    this.master.gain.setTargetAtTime(
      this.enabled && !this.hidden ? 0.25 : 0,
      this.ctx.currentTime,
      0.04,
    );
    this.musicGain?.gain.setTargetAtTime(
      on ? 1 : 0,
      this.ctx.currentTime,
      0.06,
    );
    if (on) {
      this.musicClock.start(this.ctx.currentTime);
      if (this.musicTimer === null)
        this.musicTimer = setInterval(() => this.scheduleMusic(), 30);
      this.scheduleMusic();
    } else {
      this.musicClock.stop();
      if (this.musicTimer !== null) clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
  scheduleMusic() {
    const ctx = this.ctx,
      bus = this.musicGain;
    if (!ctx || !bus) return;
    this.musicClock.schedule(ctx.currentTime, (step, time) => {
      for (const note of musicStep(step)) {
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(note.volume, time + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + note.duration);
        gain.connect(bus);
        if (note.kind === "hat" || note.kind === "snare") {
          const source = ctx.createBufferSource();
          source.buffer = this.noise;
          const filter = ctx.createBiquadFilter();
          filter.type = "highpass";
          filter.frequency.value = note.kind === "hat" ? 6500 : 1700;
          source.connect(filter).connect(gain);
          source.start(time);
          source.stop(time + note.duration);
        } else {
          const osc = ctx.createOscillator();
          osc.type = note.kind === "bass" ? "sawtooth" : "triangle";
          const hz = 440 * Math.pow(2, (note.note - 69) / 12);
          osc.frequency.setValueAtTime(note.kind === "kick" ? 130 : hz, time);
          if (note.kind === "kick")
            osc.frequency.exponentialRampToValueAtTime(35, time + 0.16);
          const filter = ctx.createBiquadFilter();
          filter.frequency.value = note.kind === "bass" ? 400 : 1800;
          osc.connect(filter).connect(gain);
          osc.start(time);
          osc.stop(time + note.duration + 0.01);
        }
      }
    });
  }
  unlock() {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = "playback";
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.25;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0;
        this.musicGain.connect(this.master);
        this.noise = this.ctx.createBuffer(
          1,
          this.ctx.sampleRate,
          this.ctx.sampleRate,
        );
        const samples = this.noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.random() * 2 - 1;
        this.engine = this.ctx.createOscillator();
        this.engine.type = "sawtooth";
        const filter = this.ctx.createBiquadFilter();
        filter.frequency.value = 230;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;
        this.pan = this.ctx.createStereoPanner();
        this.engine
          .connect(filter)
          .connect(this.engineGain)
          .connect(this.pan)
          .connect(this.master);
        this.engine.start();
      }
      void this.ctx.resume();
      this.syncMusic();
    } catch {
      /* The game remains playable when audio is unavailable. */
    }
  }
  tone(
    freq: number,
    duration = 0.12,
    type: OscillatorType = "sine",
    volume = 0.2,
    delay = 0,
    end = freq,
  ) {
    if (!this.ctx || !this.master || !this.enabled) return;
    const t = this.ctx.currentTime + delay,
      osc = this.ctx.createOscillator(),
      gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(10, end), t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration);
  }
  click() {
    this.tone(700, 0.055, "triangle", 0.13, 0, 350);
  }
  countdown(final: boolean) {
    this.tone(final ? 880 : 440, final ? 0.3 : 0.13, "square", 0.12);
  }
  result(win: boolean) {
    (win ? [440, 554, 659, 880] : [330, 277, 220]).forEach((f, i) =>
      this.tone(f, 0.35, "triangle", 0.3, i * 0.12),
    );
  }
  events(events: GameEvent[]) {
    for (const e of events) {
      if (e.kind === "hit")
        this.tone(
          e.id === 0 ? 110 : 180,
          0.16,
          "sawtooth",
          e.id === 0 ? 0.4 : 0.12,
          0,
          35,
        );
      if (e.kind === "wreck") this.tone(95, 0.6, "sawtooth", 0.24, 0, 15);
      if (e.kind === "fall") this.tone(400, 0.7, "triangle", 0.2, 0, 35);
      if (e.id === 0 && e.kind === "charge")
        [660, 880, 1320].forEach((f, i) =>
          this.tone(f, 0.22, "sine", 0.23, i * 0.08),
        );
      if (e.id === 0 && e.kind === "power")
        this.tone(220, 0.4, "sine", 0.32, 0, 1100);
    }
  }
  update(car: Car, active: boolean, steer: number) {
    if (!this.ctx || !this.engine || !this.engineGain || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(
      this.enabled && !this.hidden ? 0.25 : 0,
      t,
      0.05,
    );
    this.engine.frequency.setTargetAtTime(
      38 + Math.hypot(car.vx, car.vz) * 2 + (car.boosting ? 35 : 0),
      t,
      0.09,
    );
    this.engineGain.gain.setTargetAtTime(
      active && !car.fallen ? 0.07 : 0,
      t,
      0.1,
    );
    this.pan?.pan.setTargetAtTime(steer * 0.35, t, 0.1);
  }
  dispose() {
    this.musicPaused = true;
    this.syncMusic();
    void this.ctx?.close();
  }
}
