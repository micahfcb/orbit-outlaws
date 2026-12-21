import type { Car, GameEvent } from './game.ts'
/** Original Web Audio score: engine harmonics and tiny arcade stingers. */
export class AudioRig {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  engine: OscillatorNode | null = null
  engineGain: GainNode | null = null
  pan: StereoPannerNode | null = null
  enabled = true
  unlock() {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain(); this.master.gain.value = .25; this.master.connect(this.ctx.destination)
        this.engine = this.ctx.createOscillator(); this.engine.type = 'sawtooth'
        const filter = this.ctx.createBiquadFilter(); filter.frequency.value = 230
        this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0
        this.pan = this.ctx.createStereoPanner()
        this.engine.connect(filter).connect(this.engineGain).connect(this.pan).connect(this.master)
        this.engine.start()
      }
      void this.ctx.resume()
    } catch { /* The game remains playable when audio is unavailable. */ }
  }
  tone(freq: number, duration = .12, type: OscillatorType = 'sine', volume = .2, delay = 0, end = freq) {
    if (!this.ctx || !this.master || !this.enabled) return
    const t = this.ctx.currentTime + delay, osc = this.ctx.createOscillator(), gain = this.ctx.createGain()
    osc.type = type; osc.frequency.setValueAtTime(freq, t); osc.frequency.exponentialRampToValueAtTime(Math.max(10, end), t + duration)
    gain.gain.setValueAtTime(volume, t); gain.gain.exponentialRampToValueAtTime(.0001, t + duration)
    osc.connect(gain).connect(this.master); osc.start(t); osc.stop(t + duration)
  }
  click() { this.tone(700, .055, 'triangle', .13, 0, 350) }
  countdown(final: boolean) { this.tone(final ? 880 : 440, final ? .3 : .13, 'square', .12) }
  result(win: boolean) { (win ? [440, 554, 659, 880] : [330, 277, 220]).forEach((f, i) => this.tone(f, .35, 'triangle', .3, i * .12)) }
  events(events: GameEvent[]) {
    for (const e of events) {
      if (e.kind === 'hit') this.tone(e.id === 0 ? 110 : 180, .16, 'sawtooth', e.id === 0 ? .4 : .12, 0, 35)
      if (e.kind === 'wreck') this.tone(95, .6, 'sawtooth', .24, 0, 15)
      if (e.kind === 'fall') this.tone(400, .7, 'triangle', .2, 0, 35)
      if (e.id === 0 && e.kind === 'charge') [660, 880, 1320].forEach((f, i) => this.tone(f, .22, 'sine', .23, i * .08))
      if (e.id === 0 && e.kind === 'power') this.tone(220, .4, 'sine', .32, 0, 1100)
    }
  }
  update(car: Car, active: boolean, steer: number) {
    if (!this.ctx || !this.engine || !this.engineGain || !this.master) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.enabled ? .25 : 0, t, .05)
    this.engine.frequency.setTargetAtTime(38 + Math.hypot(car.vx, car.vz) * 2 + (car.boosting ? 35 : 0), t, .09)
    this.engineGain.gain.setTargetAtTime(active && !car.fallen ? .07 : 0, t, .1)
    this.pan?.pan.setTargetAtTime(steer * .35, t, .1)
  }
  dispose() { void this.ctx?.close() }
}
