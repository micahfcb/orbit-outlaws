import * as T from "three";
import type { SharedUniforms } from "../../contract";
import { terrain } from "../../terrain";
import { createArenaUniforms } from "../shared";
import { packSeed, type Line } from "./land";

/** What all materials of a stage share by reference. Written once per frame by index.ts. */
export const createStageUniforms = (shared: SharedUniforms) => ({
  ...createArenaUniforms(shared),
  ...terrain.uniforms,
  /** Number of phases that have fallen. */
  uGone: { value: 0 },
  /** Place of the followed car, and 1 when something may stand in front of it. */
  uView: { value: new T.Vector4(0, 0, 0, 0) },
  /** The cars again, sorted for the floor: x and z in fours, and cos, sin of the turn with the way to the camera. */
  uCarX: { value: [new T.Vector4(), new T.Vector4()] },
  uCarZ: { value: [new T.Vector4(), new T.Vector4()] },
  uCarTurn: { value: Array.from({ length: 8 }, () => new T.Vector4()) },
  /** Painted signs: x, z, radius, turn. */
  uSpot: { value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0)) },
});
export type StageUniforms = ReturnType<typeof createStageUniforms>;

/**
 * Moves everything that can fall. aFix = centre x, centre z, code, packed height and random.
 * Code: phase it falls with (0 = never) + 10 * the collapse that brings it out + 0.5 for lamps.
 * uRing holds per phase: seconds since it fell (below 0 = whole), warning 0..1.
 */
export const FALL = /* glsl */ `
attribute vec4 aFix;
uniform vec4 uRing[4];
uniform vec4 uWarn;
uniform vec2 uRise;
uniform float uTime,uGone;
vec3 spin(vec3 v,vec3 k,float a){ float c=cos(a); return v*c+cross(k,v)*sin(a)+k*dot(k,v)*(1.-c); }
/** Returns 0 while whole, then 0..1 as the piece falls away. */
float fall(inout vec3 p,inout vec3 n){
  float code=aFix.z;
  if(code<.25) return 0.;
  float born=floor(code*.1+.01),rest=code-born*10.,phase=floor(rest+.1);
  if(born>.5){
    if(born>uGone+.5){ p=vec3(0.,-900.,0.); return 0.; }
    if(born>uGone-.5) p.y-=(rest-phase>.25?5.:1.)*(1.-uRise.x);
  }
  if(phase<.5) return 0.;
  vec4 ring=uRing[int(phase+.5)-1];
  float seed=fract(aFix.w); vec3 c=vec3(aFix.x,floor(aFix.w)/16.-16.,aFix.y);
  p.y-=ring.y*(.03+.05*seed)*(.6+.4*sin(uTime*(17.+9.*seed)+seed*40.)*uWarn.w);
  if(ring.x<0.) return 0.;
  vec2 er=normalize(c.xz+.01);
  // Neighbours let go one after another.
  float t=max(0.,ring.x-.3*(.5+.5*sin(c.x*.21+c.z*.17+seed*2.)));
  vec3 k=normalize(vec3(er.y,0.,-er.x)+(vec3(fract(seed*7.1),fract(seed*13.7),fract(seed*5.3))-.5)*1.3);
  float a=t*(.5+1.1*seed)+t*t*(.8+1.5*fract(seed*3.7));
  p=c+spin(p-c,k,a); n=spin(n,k,a);
  // The blast throws the plates up first, so the fall shows from the middle of the floor too.
  p.y+=t*(4.4+3.*seed)*(.35+.65*uWarn.w)-t*t*7.5-.16*min(ring.x*9.,1.);
  p.xz+=er*t*(1.2+2.5*seed);
  if(ring.x>2.4) p=vec3(0.,-900.,0.);
  return clamp(ring.x/1.7,.02,1.);
}`;

/** The numbers for Kit.move() of a part that stands beside a line. */
export function fixOf(
  line: Line,
  x: number,
  y: number,
  z: number,
  seed: number,
  lamp = false,
): [number, number, number, number] {
  const code = line.dies + 10 * line.born + (lamp && line.born ? 0.5 : 0);
  return [x, z, code, packSeed(y, seed)];
}
