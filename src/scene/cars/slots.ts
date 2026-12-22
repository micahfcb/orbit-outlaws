/**
 * The vocabulary shared by the car geometry and the car shader.
 * Every vertex carries a slot (which paint pot) and a part (which moving piece it belongs to).
 */
export const SLOT = {
  paint: 0,
  accent: 1,
  team: 2,
  band: 3,
  dark: 4,
  rubber: 5,
  steel: 6,
  chrome: 7,
  gold: 8,
  gloss: 9,
  head: 10,
  engine: 11,
  target: 12,
  decal: 13,
  suit: 14,
  hot: 15,
} as const;
export type Slot = keyof typeof SLOT;
/** Roughness, metalness, clearcoat, glow. In the order of SLOT. */
export const SLOT_PROPS: [number, number, number, number][] = [
  [0.42, 0.12, 1, 0],
  [0.4, 0.15, 1, 0],
  [0.34, 0.1, 1, 0.22],
  [0.4, 0, 0.3, 1.7],
  [0.5, 0.35, 0.25, 0],
  [0.82, 0, 0, 0],
  [0.34, 0.85, 0, 0],
  [0.12, 1, 0.4, 0],
  [0.24, 1, 0.3, 0],
  [0.08, 0.3, 1, 0],
  [0.25, 0, 0.5, 2.6],
  [0.4, 0, 0, 2.4],
  [0.35, 0, 0.6, 1],
  [0.4, 0.1, 0.8, 0.12],
  [0.7, 0, 0.1, 0],
  [0.6, 0.2, 0, 1.1],
];
export const PART = {
  body: 0,
  /** 1 to 6. The pivot's w is the radius, negative for wheels that steer. */
  wheel: 1,
  head: 7,
  spinner: 8,
  /** Turns the other way around its own Z axis: turbine fans. */
  fan: 9,
  /** 10 to 15. They bend, then break off, in this order: 10 and 11, 12 and 13, 14 and 15. */
  loose: 10,
} as const;
export const PART_COUNT = 16;
/** Vertex flags. */
export const FLAG = { cabin: 1, friend: 2, rival: 4 } as const;

export const MODEL_COUNT = 8;
export const TEAM_CYAN = 0x46faff;
export const TEAM_CORAL = 0xff466e;
/** Free for all. The child is cyan, so every rival keeps well away from that hue, on blue ice too. */
export const SOLO_COLORS = [
  0x46faff, 0xff466e, 0xffc21f, 0xa04dff, 0x62ff3c, 0xff8a34, 0xff6df0,
  0x3a4dff,
];
/** Individual paint per model: main colour, second colour, pearl shift seen at grazing angles. */
export const PAINT: [number, number, number][] = [
  [0xf3f6fb, 0x16356f, 0xa8c8ff], // Nova: pearl ceramic
  [0xffb81c, 0x1d2452, 0xff7a1f], // Comet: sun yellow
  [0xf0701f, 0x2b2f3f, 0xff3d2e], // Titan: works orange
  [0xa587f5, 0xf4ecff, 0x5fd0ff], // Orbit: lavender
  [0x4fc832, 0x10331f, 0xd8f03a], // Viper: venom green
  [0x0d62c4, 0xf7f3e2, 0x20d8ff], // Volt: electric blue
  [0x15152e, 0x07070f, 0x9a3dff], // Phantom: midnight
  [0xa80f24, 0xffa51f, 0xff5a12], // Blaze: deep candy red
];
