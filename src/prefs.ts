import type { Arena } from "./sim/types.ts";
import { levels } from "./catalog.ts";
import { LESSONS, type Lesson } from "./match/coach.ts";
import { ALL_STARS, FIRST_CHALLENGE, countStars } from "./match/progress.ts";
import { createStore } from "./store.js";

export type Prefs = {
  arena: Arena;
  teams: boolean;
  walls: boolean;
  camera: "chase" | "cockpit";
  sound: boolean;
  music: boolean;
  /** Speaks power names. */
  voice: boolean;
  vehicle: number;
  reduced: boolean;
  wins: number;
  streak: number;
  best: number;
  /** Star bits collected per arena, see match/progress.ts. */
  stars: Partial<Record<Arena, number>>;
  /** How sharp the rivals drive, 0 to 1. Never shown. */
  challenge: number;
  /** Losses in a row. */
  losses: number;
  /** Picture hints the child has already acted on. */
  learned: Lesson[];
};

export const makeDefaults = (reduced: boolean): Prefs => ({
  arena: "lava",
  teams: true,
  walls: false,
  camera: "chase",
  sound: true,
  music: true,
  voice: true,
  vehicle: 0,
  reduced,
  wins: 0,
  streak: 0,
  best: 0,
  stars: {},
  challenge: FIRST_CHALLENGE,
  losses: 0,
  learned: [],
});

const whole = (n: unknown) => Math.max(0, Math.floor(Number(n)) || 0);
const flag = (v: unknown, fallback: boolean) =>
  typeof v === "boolean" ? v : fallback;

/** Repairs saves from older versions, and broken ones, field by field. */
export function cleanPrefs(s: Partial<Prefs>, defaults: Prefs): Prefs {
  const known = new Set<string>(levels.map((l) => l.id));
  const stars: Prefs["stars"] = {};
  if (s.stars && typeof s.stars === "object")
    for (const [arena, bits] of Object.entries(s.stars))
      if (known.has(arena) && whole(bits) & ALL_STARS)
        stars[arena as Arena] = whole(bits) & ALL_STARS;
  const pace = s.challenge;
  return {
    arena: known.has(String(s.arena)) ? (s.arena as Arena) : defaults.arena,
    teams: flag(s.teams, defaults.teams),
    walls: flag(s.walls, defaults.walls),
    camera: s.camera === "cockpit" ? "cockpit" : "chase",
    sound: flag(s.sound, defaults.sound),
    music: flag(s.music, defaults.music),
    voice: flag(s.voice, defaults.voice),
    vehicle:
      Number.isInteger(s.vehicle) && s.vehicle! >= 0 && s.vehicle! < 8
        ? s.vehicle!
        : 0,
    reduced: flag(s.reduced, defaults.reduced),
    wins: whole(s.wins),
    streak: whole(s.streak),
    best: whole(s.best),
    stars,
    challenge:
      typeof pace === "number" && Number.isFinite(pace)
        ? Math.max(0, Math.min(1, pace))
        : defaults.challenge,
    losses: whole(s.losses),
    learned: Array.isArray(s.learned)
      ? LESSONS.filter((l) => s.learned!.includes(l))
      : [],
  };
}

export const totalStars = (prefs: Prefs) =>
  Object.values(prefs.stars).reduce((n, bits) => n + countStars(bits ?? 0), 0);

type Backing = { load(): Prefs; save(prefs: Prefs): unknown };
/** One live copy of the choices, saved on every change. React and the match read the same one. */
export function createPrefs(backing: Backing) {
  let value = backing.load();
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(patch: Partial<Prefs>) {
      value = { ...value, ...patch };
      backing.save(value);
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
export type PrefsStore = ReturnType<typeof createPrefs>;

export function browserPrefs() {
  const defaults = makeDefaults(
    matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  return createPrefs(
    createStore(defaults, {
      validate: (s: Partial<Prefs>) => cleanPrefs(s, defaults),
    }) as Backing,
  );
}
