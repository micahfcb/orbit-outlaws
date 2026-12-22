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

/** With walls nobody can fall, so a clock ends the round. In open rounds there is none. */
export const ROUND_LIMIT = 150;
/**
 * The last seconds before the limit: a fresh charge this often, and every working car pulls
 * the others with a magnet that always has `magnet` seconds left.
 */
export const LAST_RUSH = { seconds: 20, every: 5, magnet: 0.5 } as const;

/** How long the cars keep rolling after the round is decided. */
export const OUTRO_SECONDS = 3.5;

/** With walls, charges after this time only bring powers for the attack. */
export const ATTACK_ONLY_AFTER = 60;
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
  /** How fast the car follows its nose, per second. Low = slippery. */
  grip: number;
  /** Multiplies every car's speed. */
  speed: number;
  collapse?: { start: number; interval: number; count: number };
};
export const LEVELS: Record<Arena, Level> = {
  lava: { grip: 3.5, speed: 1 },
  ice: { grip: 1.9, speed: 1 },
  crumble: {
    grip: 3.5,
    speed: 1,
    collapse: { start: 27, interval: 18, count: 4 },
  },
  solar: { grip: 3.5, speed: 1 },
  glacier: { grip: 1.9, speed: 1 },
  meteor: { grip: 4.8, speed: 1 },
  reactor: { grip: 3.8, speed: 1 },
  comet: { grip: 3.8, speed: 1.15 },
  eclipse: {
    grip: 3.5,
    speed: 1,
    collapse: { start: 36, interval: 20, count: 4 },
  },
  core: { grip: 3.8, speed: 1.1 },
  frost: {
    grip: 1.7,
    speed: 1,
    collapse: { start: 32, interval: 20, count: 4 },
  },
  void: {
    grip: 3.5,
    speed: 1,
    collapse: { start: 24, interval: 14, count: 4 },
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
  /** It also fights a shove that would end up to this far off the floor. */
  brace: 2.5,
} as const;

/** Warning time before a part of the floor falls: enough to drive off the biggest one. */
export const WARNING_SECONDS = 6;

/** A ram in turbo shoves this much harder. The damage stays the same. */
export const TURBO_RAM = 0.4;
/** Share of a shove that still moves a frozen car. */
export const FROZEN_SLIDE = 0.4;

export const DEFAULT_CHALLENGE = 0.5;
export function challengeOf(config: Config): number {
  const c = config.challenge ?? DEFAULT_CHALLENGE;
  return Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : DEFAULT_CHALLENGE;
}

/** Share of the full force of rivals' turbo rams that a player feels: none for a new driver. */
export const roughness = (config: Config) =>
  Math.max(0, (challengeOf(config) - 0.2) / 0.8);
