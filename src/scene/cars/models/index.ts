import { Kit } from "../kit";
import { blaze } from "./blaze";
import { comet } from "./comet";
import { nova } from "./nova";
import { orbit } from "./orbit";
import { phantom } from "./phantom";
import { titan } from "./titan";
import { viper } from "./viper";
import { volt } from "./volt";

export type Jet = { x: number; y: number; z: number; r: number };
export type Model = {
  /** Where flames leave the car. */
  jets: Jet[];
  /** Draws the solid car into `k` and its windows into `g`. */
  build(k: Kit, g: Kit): void;
};
/** The order is part of the game. */
export const MODELS: Model[] = [nova, comet, titan, orbit, viper, volt, phantom, blaze];

/** detail: 0 far, 1 near, 2 garage hero. */
export function buildModel(index: number, detail: 0 | 1 | 2) {
  const body = new Kit(detail),
    glass = new Kit(detail);
  MODELS[index].build(body, glass);
  return {
    body: body.finish(),
    glass: glass.triangles ? glass.finish() : null,
    pivots: body.pivots,
    triangles: body.triangles + glass.triangles,
  };
}
