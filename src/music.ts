/** Original 112 BPM, eight-bar synthwave phrase. Notes are MIDI pitches. */
export const MUSIC_STEP = 60 / 112 / 2;
export type MusicNote = {
  kind: "bass" | "lead" | "pad" | "kick" | "snare" | "hat";
  note: number;
  duration: number;
  volume: number;
  /** Seconds after the step, for notes between two steps. */
  offset?: number;
};
/** `heat` runs from 0 to 1. It adds layers to the same phrase as the last cars fight it out. */
export function musicStep(step: number, heat = 0): MusicNote[] {
  const n = ((step % 64) + 64) % 64;
  const root = [45, 41, 48, 43][Math.floor(n / 16)];
  const third = Math.floor(n / 16) === 0 ? 3 : 4;
  const notes: MusicNote[] = [
    { kind: "hat", note: 0, duration: 0.045, volume: n % 2 ? 0.035 : 0.055 },
  ];
  if (n % 4 === 0)
    notes.push({ kind: "kick", note: 36, duration: 0.18, volume: 0.33 });
  if (n % 4 === 2)
    notes.push({ kind: "snare", note: 0, duration: 0.11, volume: 0.075 });
  if (n % 2 === 0)
    notes.push({
      kind: "bass",
      note: root + (n % 8 === 6 ? 12 : 0),
      duration: 0.21,
      volume: 0.13,
    });
  if (n % 16 === 0)
    for (const interval of [0, third, 7])
      notes.push({
        kind: "pad",
        note: root + 12 + interval,
        duration: MUSIC_STEP * 15,
        volume: 0.025,
      });
  if (n % 2 === 0 && n % 16 !== 14)
    notes.push({
      kind: "lead",
      note:
        root +
        24 +
        [0, 7, 12, 7, third, third === 3 ? 10 : 11, 7, third][
          Math.floor(n / 2) % 8
        ],
      duration: 0.18,
      volume: 0.065,
    });
  if (heat > 0.3) {
    notes.push({
      kind: "hat",
      note: 0,
      duration: 0.035,
      volume: 0.03,
      offset: MUSIC_STEP / 2,
    });
    if (n % 2)
      notes.push({ kind: "bass", note: root, duration: 0.15, volume: 0.1 });
  }
  if (heat > 0.6) {
    notes.push({
      kind: "lead",
      note: root + 36 + [0, third, 7, 12][n % 4],
      duration: 0.12,
      volume: 0.032,
      offset: MUSIC_STEP / 2,
    });
    if (n % 8 === 7)
      notes.push({ kind: "snare", note: 0, duration: 0.07, volume: 0.05 });
  }
  return notes;
}
/** Time-based lookahead, independent of rendering. No catch-up bursts on resume. */
export class MusicClock {
  step = 0;
  next = 0;
  running = false;
  start(now: number) {
    if (!this.running) {
      this.running = true;
      this.next = now + 0.04;
    }
  }
  stop() {
    this.running = false;
  }
  schedule(now: number, emit: (step: number, time: number) => void) {
    if (!this.running) return;
    if (this.next < now - 0.2) this.next = now + 0.04;
    while (this.next < now + 0.12) {
      emit(this.step, this.next);
      this.step = (this.step + 1) % 64;
      this.next += MUSIC_STEP;
    }
  }
}
