/** Every rule number of the game. Units: metres, seconds, health points. */
import type { Arena, Config, Power } from "./types.ts";

export const DT = 1 / 60;
export const CARS = 8;
/** Collision radius of a car. */
export const RADIUS = 1.5;

export const HEALTH = 100;
export const DAMAGE = { side: 25, rear: 40 } as const;
/** Wrecks deal this share of the normal damage. */
export const WRECK_DAMAGE = 0.5;

export const CHARGE_SECONDS = 14;
export const FUEL_SECONDS = 20;
/** Turbo spent by one tap. */
export const TAP_SECONDS = 1;

export const SPEED = { normal: 12, turbo: 21, wreck: 1.65 } as const;
/** Steering in radians per second. Turbo turns wider, so it must be aimed. */
export const TURN = { normal: 2.05, turbo: 1.5 } as const;
/** How fast a shove fades, per second. A shove of 17 m/s carries a car about 10 m. */
export const SHOVE_DECAY = 1.7;

/** A fall or wreck this soon after a rival's shove is credited to that rival. */
export const CREDIT_SECONDS = 2.5;
/** Fall speed gained per second. Stronger than on Earth, so jumps stay short. */
export const GRAVITY = 16;
/** Share of the grip that is left in the air. The wheel still turns the car. */
export const AIR_GRIP = 0.6;
/** Speed lost uphill and gained downhill, per metre of rise per metre. Sideways pull. */
export const SLOPE = { up: 0.5, down: 1.1, pull: 6 } as const;
/** A higher step than this is a wall. */
export const CLIMB = 0.5;
/** A car falls when its middle is this far over the edge. */
export const OVERHANG = 0.75;
/** A speed pad drives cars up to this speed, and gains this much per second. */
export const PAD = { speed: 25, push: 60 } as const;
/** A springy bumper throws a car back at least this fast. */
export const BUMPER_SPEED = 14;
/** Most extra damage and shove of a ram out of a drop or down a hill. */
export const DIVE_BONUS = 0.2;

/** How long the cars keep rolling after the round is decided. */
export const OUTRO_SECONDS = 3.5;

export const POWERS: readonly Power[] = [
  "shield",
  "magnet",
  "shockwave",
  "freeze",
  "repair",
  "ghost",
];
export const SHIELD_SECONDS = 7;
export const GHOST_SECONDS = 5;
export const REPAIR_HEALTH = 35;
export const FREEZE = { seconds: 2.6, range: 28, minCos: 0.25 } as const;
export const MAGNET = { seconds: 5, range: 19, pull: 11 } as const;
export const SHOCKWAVE = { range: 18, force: 26, fade: 30 } as const;

export type Level = {
  outer: number;
  /** Radius of the hole. 0 = solid floor. */
  inner: number;
  /** How fast the car follows its nose, per second. Low = slippery. */
  grip: number;
  /** Multiplies every car's speed. */
  speed: number;
  /** The curb of a new driver also fights a shove that ends up to this far off the floor. */
  brace?: number;
  collapse?: { start: number; interval: number; size: number; count: number };
};
export const LEVELS: Record<Arena, Level> = {
  lava: { outer: 38, inner: 11, grip: 3.5, speed: 1 },
  ice: { outer: 38, inner: 0, grip: 1.9, speed: 1 },
  crumble: {
    outer: 38,
    inner: 0,
    grip: 3.5,
    speed: 1,
    brace: 3,
    collapse: { start: 27, interval: 18, size: 4, count: 4 },
  },
  solar: { outer: 42, inner: 16, grip: 3.5, speed: 1 },
  glacier: { outer: 42, inner: 10, grip: 1.9, speed: 1 },
  meteor: { outer: 30, inner: 0, grip: 4.8, speed: 1 },
  reactor: { outer: 33, inner: 12, grip: 3.8, speed: 1 },
  comet: { outer: 46, inner: 0, grip: 3.8, speed: 1.15 },
  eclipse: {
    outer: 44,
    inner: 10,
    grip: 3.5,
    speed: 1,
    collapse: { start: 36, interval: 20, size: 3, count: 4 },
  },
  core: { outer: 46, inner: 15, grip: 3.8, speed: 1.1 },
  frost: {
    outer: 40,
    inner: 0,
    grip: 1.7,
    speed: 1,
    collapse: { start: 32, interval: 20, size: 3, count: 4 },
  },
  void: {
    outer: 36,
    inner: 0,
    grip: 3.5,
    speed: 1,
    brace: 2,
    collapse: { start: 24, interval: 14, size: 3, count: 4 },
  },
};
/**
 * The curb that keeps a new driver on an open floor. Full up to challenge `full`, gone from
 * `none`. It starts to act `soft` metres before the last moment and aims `margin` metres
 * inside the edge.
 */
export const CURB = {
  full: 0.2,
  none: 0.6,
  margin: 1.5,
  soft: 6,
} as const;

/** Warning time before a part of the floor falls: enough to drive off the biggest one. */
export const WARNING_SECONDS = 6;

export const DEFAULT_CHALLENGE = 0.5;
export function challengeOf(config: Config): number {
  const c = config.challenge ?? DEFAULT_CHALLENGE;
  return Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : DEFAULT_CHALLENGE;
}
