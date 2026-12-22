import type * as T from "three";
import type { Game, GameEvent, Power } from "../sim/types";
import type { Theme } from "../art/themes";
import type { Stage } from "../sim/stage";

export type View = "menu" | "chase" | "cockpit" | "outro";
/** What the match loop hands to the scene for one display frame. */
export type Frame = {
  game: Game;
  /** Interpolated x, z, heading for each car: [x0, z0, a0, x1, ...]. Use these for anything visible. */
  poses: Float32Array;
  /** Interpolated height of the wheels of each car. Above the floor while the car is in the air. */
  heights: Float32Array;
  view: View;
  /** The car the camera follows. The UI keeps it on a falling player for a moment. */
  focus: number;
  /** All events since the previous frame. */
  events: GameEvent[];
  /** Elapsed display seconds, 0 while paused. */
  dt: number;
  reduced: boolean;
};
export type Scene = {
  render(frame: Frame): void;
  /** Builds and compiles everything a round needs, so its first frame does not stutter. */
  prepare(game: Game): Promise<void>;
  dispose(): void;
};

export type Tier = "low" | "mid" | "high";
export type Quality = {
  tier: Tier;
  dpr: number;
  shadows: boolean;
  post: boolean;
};

/** Draw the new stages instead of the old round floor. Goes away once the physics drives on them. */
export const USE_STAGES: boolean = false;

export const CAR_COUNT = 8;
export const FLASH_COUNT = 4;
/**
 * Uniform objects shared by reference between materials, written once per frame by the owner.
 * The floor uses them to draw contact shadows, neon light pools and explosion light in one draw.
 */
export type SharedUniforms = {
  uTime: { value: number };
  /** xy = x,z. z = heading. w = 1 grounded and visible, 0 absent. Owner: cars. */
  uCarPose: { value: T.Vector4[] };
  /** rgb = team glow, w = strength. Owner: cars. */
  uCarGlow: { value: T.Vector4[] };
  /** Height of the wheels per car. A floor far above or below it takes no shadow or light. Owner: cars. */
  uCarHeight: { value: Float32Array };
  /** xyz = position, w = radius. Owner: vfx. */
  uFlashPos: { value: T.Vector4[] };
  /** rgb already multiplied by strength. Owner: vfx. */
  uFlashColor: { value: T.Vector3[] };
  /** Unit vector toward the key light, world space. Owner: engine. */
  uSun: { value: T.Vector3 };
  uSunColor: { value: T.Color };
};
/** Handed to every part each frame. */
export type PartFrame = Frame & {
  clock: number;
  theme: Theme;
  /** Shape, height and solids of the floor. Shared and read-only. */
  stage: Stage;
  /** Collapses so far, and the phase that shakes now (0 = none), from floorState(). */
  floor: { fallen: number; warning: number };
  /** @deprecated Radii of the old circular floor. Goes away when no part reads it. */
  info: { outer: number; inner: number; warning: number };
  camera: T.PerspectiveCamera;
  quality: Quality;
};
export type PartContext = {
  renderer: T.WebGLRenderer;
  shared: SharedUniforms;
  /** Current prefiltered environment made from the arena sky. Read it each time it is needed. */
  environment(): T.Texture;
  quality(): Quality;
};
/** One visual system. Parts never import each other. They talk through SharedUniforms and events. */
export type Part = {
  root: T.Object3D;
  /** Called when the round configuration changes and from prepare(). Must be cheap when nothing changed. */
  sync(game: Game, view: View): void;
  update(frame: PartFrame): void;
  dispose(): void;
};
export const POWER_COLORS: Record<Power, number> = {
  shield: 0x46faff,
  magnet: 0xf178ee,
  shockwave: 0xffda37,
  freeze: 0x9bdfff,
  repair: 0x65ffad,
  ghost: 0xb6a3ff,
};
