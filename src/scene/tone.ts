import * as T from "three";

/**
 * One film curve for the whole game. With post-processing it runs once in the final pass.
 * Without it, three.js runs the same code at the end of every material.
 * It rolls bright neon off toward white but keeps far more hue than the stock ACES curve.
 */
export const TONE = /* glsl */ `
vec3 filmCurve(vec3 x) {
  x *= .62;
  return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
}
vec3 film(vec3 c) {
  c = max(c, 0.);
  float peak = max(max(c.r, c.g), max(c.b, 1e-4));
  return mix(c * (filmCurve(vec3(peak)).r / peak), filmCurve(c), .5);
}
`;

T.ShaderChunk.tonemapping_pars_fragment =
  T.ShaderChunk.tonemapping_pars_fragment.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }",
    `${TONE}
vec3 CustomToneMapping( vec3 color ) { return film( color * toneMappingExposure ); }`,
  );
