import * as T from "three";
import { base, effectMaterial, NOISE, Pool } from "./pool";
import type { VfxUniforms } from "./pool";

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2, a3;
varying vec3 vBall;
varying vec3 vLook; // rim, life, seed
varying float vStyle;
${NOISE}
float lumps(vec3 p) {
  return noise(p.xy + p.z * 1.7) * .6 + noise(p.yz * 2.1 + p.x * 1.3) * .4;
}
void main() {
  float age = uTime - a0.w, t = age / a1.w;
  if (t < 0. || t >= 1.) { hide(); return; }
  float grow = outCubic(min(1., t * 1.5));
  float height = lumps(position * 1.9 + a2.w + vec3(0., -age * 1.6, 0.));
  float r = mix(a1.x, a1.y, grow) * (.72 + height * .62);
  float move = (1. - exp(-2.4 * age)) / 2.4;
  vec3 p = a0.xyz + a2.xyz * move + anchored(a3.x);
  // It keeps clear of the lens in the cockpit.
  p += position * min(r, distance(cameraPosition, p) * .28);
  // It rests on the floor, except below it in the pit.
  if (a3.z > .5) p.y = max(p.y, terrain(p.xz).x + .02);
  vec3 view = normalize(cameraPosition - p);
  vBall = position * 2.2 + a2.w;
  vLook = vec3(dot(view, position), t, height);
  vStyle = a3.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec3 vBall;
varying vec3 vLook;
varying float vStyle;
${NOISE}
void main() {
  float t = vLook.y;
  float n = noise(vBall.xy * 1.6 + vBall.z + vec2(0., -uTime * 1.4)) * .55
          + noise(vBall.yz * 3.4 + vBall.x - uTime * .9) * .3 + vLook.z * .15;
  // The ball burns away in holes that grow from the noise.
  float left = n - (t - .34) * 1.55;
  if (left < .02) discard;
  // Heat falls with age, on the high lumps and toward the outline. Hard steps give the toon look.
  float heat = 1.16 - t * 1.5 - vLook.z * .34 + vLook.x * .46 - n * .35;
  vec3 smoke = vec3(.055, .035, .075), red = vec3(.95, .1, .04), orange = vec3(2.1, .5, .05),
       gold = vec3(2.9, 1.5, .22), white = vec3(3.3, 2.9, 1.7);
  if (vStyle > .5) { smoke = vec3(.05, .16, .34); red = vec3(.1, .45, .95); orange = vec3(.3, 1.1, 1.8); gold = vec3(.8, 1.9, 2.3); white = vec3(2.4, 2.9, 3.); }
  vec3 color = mix(smoke, red, smoothstep(.2, .24, heat));
  color = mix(color, orange, smoothstep(.38, .42, heat));
  color = mix(color, gold, smoothstep(.6, .64, heat));
  color = mix(color, white, smoothstep(.86, .9, heat));
  // Embers glow along the burning edge of each hole.
  color = mix(orange * 1.2, color, smoothstep(.02, .07, left));
  finish(color, 1., 0.);
}`;

/** Solid toon fireballs that burn away in holes instead of fading, so nothing turns to grey mist. */
export class Fireballs {
  readonly pool: Pool;
  private clock = 0;
  constructor(uniforms: VfxUniforms, order: number) {
    this.pool = new Pool({
      shape: new T.IcosahedronGeometry(1, 5)
        .deleteAttribute("normal")
        .deleteAttribute("uv"),
      material: effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { ...uniforms },
        solid: true,
      }),
      capacity: 12,
      vectors: 4,
      order,
    });
  }
  begin(clock: number) {
    this.clock = clock;
  }
  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    from: number,
    to: number,
    life: number,
    delay = 0,
    anchor = -1,
    cold = false,
  ) {
    const born = this.clock + delay - base.lead;
    this.pool.data.set(
      [
        x, anchor < 0 ? y + base.y : y, z, born,
        from, to, 0, life,
        vx, vy, vz, Math.random() * 20,
        anchor, cold ? 1 : 0, y > 0 ? 1 : 0, 0,
      ],
      this.pool.next(born + life),
    );
  }
}
