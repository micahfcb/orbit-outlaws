import type { Arena } from "../sim/types.ts";
import type { Cue } from "./cues.ts";

type MusicCue =
  | "bass"
  | "lead"
  | "brass"
  | "pulse"
  | "padTone"
  | "kick"
  | "rim"
  | "hat";
type Family = {
  lead: MusicCue;
  roots: readonly number[];
  pattern: readonly number[];
};
const fire: Family = {
  lead: "brass",
  roots: [48, 53, 57, 55],
  pattern: [0, 7, 9, 12],
};
const ice: Family = {
  lead: "lead",
  roots: [48, 50, 53, 55],
  pattern: [0, 7, 11, 12],
};
const speed: Family = {
  lead: "pulse",
  roots: [48, 57, 53, 55],
  pattern: [0, 12, 9, 7],
};
const dark: Family = {
  lead: "padTone",
  roots: [45, 53, 48, 55],
  pattern: [0, 7, 12, 14],
};
const palette: Record<Arena, Family> = {
  lava: fire,
  solar: fire,
  core: fire,
  ice,
  glacier: ice,
  frost: ice,
  comet: speed,
  meteor: speed,
  reactor: speed,
  crumble: dark,
  eclipse: dark,
  void: dark,
};

export function scoreStep(
  arena: Arena,
  step: number,
  phrase: number,
  intensity: number,
  emit: (cue: Cue, midi: number, gain: number, offset?: number) => void,
) {
  const family = palette[arena];
  const bar = Math.floor(step / 8);
  const beat = step % 8;
  const root = family.roots[(bar + (phrase % 3 === 2 ? 2 : 0)) % 4];
  const third = root === 45 || root === 50 || root === 57 ? 3 : 4;
  // One quiet bar to turn the phrase around. Density changes on bar boundaries.
  const breathe = bar === 7 && phrase % 2 === 1;
  if (beat === 0) {
    emit("padTone", root + 12, 0.11);
    emit("padTone", root + 19, 0.07);
    if (!breathe && intensity > 0) emit("padTone", root + 12 + third, 0.07);
  }
  if (breathe) return;
  if (intensity > 0) {
    if (beat === 0 || beat === 4 || (intensity === 2 && beat === 7))
      emit("kick", 0, 0.23);
    if (beat === 2 || beat === 6) emit("rim", 0, 0.13);
    if (beat % 2 || intensity === 2) emit("hat", 0, beat % 2 ? 0.11 : 0.065);
    if (
      beat === 0 ||
      beat === 3 ||
      beat === 4 ||
      (intensity === 2 && beat === 6)
    )
      emit("bass", root + 12 + (beat === 6 ? 7 : 0), 0.19);
  }
  if (bar % 2 === (phrase % 3 === 1 ? 1 : 0)) {
    const index =
      beat === 0 ? 0 : beat === 2 ? 1 : beat === 3 ? 2 : beat === 6 ? 3 : -1;
    if (index !== -1)
      emit(
        family.lead,
        72 + family.pattern[index],
        family === dark ? 0.09 : 0.14,
        0.018,
      );
  } else if (intensity === 2 && (beat === 3 || beat === 7)) {
    emit(family.lead, root + 24 + (beat === 7 ? third : 7), 0.11, 0.055);
  }
}
