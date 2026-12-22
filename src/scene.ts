import { createArenaPart } from "./scene/arena";
import { createCarsPart } from "./scene/cars";
import type { Scene, SceneOptions } from "./scene/contract";
import { createEngine } from "./scene/engine";
import { createVfxPart } from "./scene/vfx";

/** Starts the 3D scene on a canvas. Throws when WebGL is not available. */
export function createScene(
  canvas: HTMLCanvasElement,
  options: SceneOptions = {},
): Scene {
  return createEngine(
    canvas,
    { arena: createArenaPart, cars: createCarsPart, vfx: createVfxPart },
    options,
  );
}
