import * as T from "three";
import type { SharedUniforms } from "../contract";
import type { Look } from "./looks";

/** Uniforms every arena material shares by reference. Written once per frame by index.ts. */
export function createArenaUniforms(shared: SharedUniforms) {
  const color = () => ({ value: new T.Color() });
  return {
    ...shared,
    /** After a collapse: how far the lamps of the new edge have risen 0..1, and its flash 0..1. */
    uRise: { value: new T.Vector2(1, 0) },
    /** Per part of the floor that can fall: seconds since it fell (below 0 = whole), warning 0..1. */
    uRing: {
      value: Array.from({ length: 4 }, () => new T.Vector4(-1, 0, 0, 0)),
    },
    /** The part that shakes now (0 = none), progress 0..1, pulse 0..1, 1 = motion allowed. */
    uWarn: { value: new T.Vector4(0, 0, 0, 1) },
    uBase: color(),
    uTone: color(),
    uGroove: color(),
    uPaint: color(),
    uRim: color(),
    uLip: color(),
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
  u.uLip.value.setHex(look.edge ?? look.rim);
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
