import * as T from "three";
import type { SharedUniforms } from "../contract";
import type { Look } from "./looks";

/** Uniforms every arena material shares by reference. Written once per frame by index.ts. */
export function createArenaUniforms(shared: SharedUniforms) {
  const color = () => ({ value: new T.Color() });
  return {
    ...shared,
    /** Outer radius now, inner radius, rise of the rim furniture 0..1, collapse flare 0..1. */
    uEdge: { value: new T.Vector4(40, 0, 1, 0) },
    /** Per collapse ring from the outside: seconds since it fell (below 0 = whole), warning 0..1. */
    uRing: {
      value: Array.from({ length: 4 }, () => new T.Vector4(-1, 0, 0, 0)),
    },
    /** Warning radius (0 = none), progress 0..1, pulse 0..1, 1 = motion allowed. */
    uWarn: { value: new T.Vector4(0, 0, 0, 1) },
    uBase: color(),
    uTone: color(),
    uGroove: color(),
    uPaint: color(),
    uRim: color(),
    uGlow: color(),
    uAccent: color(),
    uSkyLight: color(),
    uGroundLight: color(),
    uHaze: color(),
    uSheen: color(),
    uSurface: { value: null as T.Texture | null },
  };
}
export type ArenaUniforms = ReturnType<typeof createArenaUniforms>;

export function applyLook(u: ArenaUniforms, look: Look) {
  u.uBase.value.setHex(look.base);
  u.uTone.value.setHex(look.tone);
  u.uGroove.value.setHex(look.groove);
  u.uPaint.value.setHex(look.paint);
  u.uRim.value.setHex(look.rim);
  u.uGlow.value.setHex(look.glow);
  u.uAccent.value.setHex(look.accent);
  u.uSkyLight.value.setHex(look.sky);
  u.uGroundLight.value.setHex(look.ground);
  u.uHaze.value.setHex(look.haze);
  u.uSheen.value.setHex(look.sheen);
}

/** Finish of every arena fragment shader: engine tone mapping, colour space and fog. */
export const FINISH = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;
