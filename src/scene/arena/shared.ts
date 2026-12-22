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
    /** Outer radius at the start, plate ring width, plate length, number of rings that can fall. */
    uPlan: { value: new T.Vector4(38, 4, 4, 0) },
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

/** Moves the shards of a falling ring. aFix = shard centre x, z, ring (1 and up), random. */
export const FALL = /* glsl */ `
attribute vec4 aFix;
uniform vec4 uRing[4];
uniform vec4 uWarn;
uniform float uTime;
vec3 spin(vec3 v,vec3 k,float a){ float c=cos(a); return v*c+cross(k,v)*sin(a)+k*dot(k,v)*(1.-c); }
/** Returns 0 while whole, then 0..1 as the shard falls away. */
float fall(inout vec3 p,inout vec3 n){
  if(aFix.z<.5) return 0.;
  vec4 ring=uRing[int(aFix.z+.5)-1];
  float seed=aFix.w;
  p.y-=ring.y*(.03+.05*seed)*(.6+.4*sin(uTime*(17.+9.*seed)+seed*40.)*uWarn.w);
  if(ring.x<0.) return 0.;
  vec3 c=vec3(aFix.x,0.,aFix.y); vec2 er=normalize(c.xz);
  // A crack runs around the ring, so neighbours let go one after another.
  float t=max(0.,ring.x-.26*(.5+.5*sin(atan(c.x,c.z)*5.+seed*2.)));
  vec3 k=normalize(vec3(er.y,0.,-er.x)+(vec3(fract(seed*7.1),fract(seed*13.7),fract(seed*5.3))-.5)*1.3);
  float a=t*(.5+1.1*seed)+t*t*(.8+1.5*fract(seed*3.7));
  p=c+spin(p-c,k,a); n=spin(n,k,a);
  // The blast throws the plates up first, so the fall shows from the middle of the floor too.
  p.y+=t*(4.4+3.*seed)*(.35+.65*uWarn.w)-t*t*7.5-.16*min(ring.x*9.,1.);
  p.xz+=er*t*(1.2+2.5*seed);
  if(ring.x>2.4) p=vec3(0.,-400.,0.);
  return clamp(ring.x/1.7,.02,1.);
}`;

/** Finish of every arena fragment shader: engine tone mapping, colour space and fog. */
export const FINISH = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;
