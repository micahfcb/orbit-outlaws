import * as T from "three";
import { base, effectMaterial, Pool } from "./pool";
import { terrain } from "../terrain";
import type { VfxUniforms } from "./pool";

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2, a3, a4, a5;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vColor; // a = heat left
mat3 turn(vec3 axis, float a) {
  float s = sin(a), c = cos(a), o = 1. - c;
  return mat3(
    o * axis.x * axis.x + c, o * axis.x * axis.y + axis.z * s, o * axis.z * axis.x - axis.y * s,
    o * axis.x * axis.y - axis.z * s, o * axis.y * axis.y + c, o * axis.y * axis.z + axis.x * s,
    o * axis.z * axis.x + axis.y * s, o * axis.y * axis.z - axis.x * s, o * axis.z * axis.z + c);
}
void main() {
  float age = uTime - a0.w, t = age / a1.w;
  if (t < 0. || t >= 1.) { hide(); return; }
  vec3 shape = position;
  // Pieces that fly at the lens shrink instead of covering the picture.
  shape *= smoothstep(1.5, 6., distance(cameraPosition, a0.xyz + a1.xyz * min(age, .3)));
  // Taper pinches one end, which turns a plate into a shard or a spike.
  shape.xz *= mix(1., 1. - a2.w, position.y + .5);
  vec3 p = a0.xyz, body;
  float mode = a5.y, k = a5.w, end = 1. - smoothstep(.8, 1., t);
  if (mode > 1.5) {
    // Confetti: falls slowly, sways and turns, then lies on the floor.
    float move = (1. - exp(-k * age)) / k;
    p += a1.xyz * move;
    p.y -= a5.z * (age - move) / k;
    float up = smoothstep(.05, .6, p.y - a5.x);
    p.xz += vec2(sin(age * 3.1 + a4.w), cos(age * 2.3 + a4.w)) * .35 * up;
    p.y = max(p.y, a5.x);
    end *= smoothstep(1.5, 7., distance(cameraPosition, p));
    body = turn(normalize(a4.xyz), a4.w + (age * 6.) * up) * (shape * a2.xyz * end);
  } else if (mode > .5) {
    // A spike shoots out of the floor along its axis, waits and sinks back.
    float up = outBack(min(1., age / .16)) * (1. - smoothstep(.62, 1., t));
    vec3 axis = normalize(a4.xyz), side = normalize(cross(axis, vec3(.3, .1, 1.)));
    body = mat3(side, axis, cross(side, axis)) * ((shape + vec3(0., .42, 0.)) * a2.xyz * vec3(1., up, 1.));
  } else {
    // Debris: a thrown arc, one bounce, then rest. a5.x = landing time, or -1 where there is no floor.
    float move = (1. - exp(-k * age)) / k, g = a5.z;
    p.xz += a1.xz * move;
    float land = a5.x, turns = length(a4.xyz) * move * k;
    if (land < 0. || age < land) p.y += a1.y * age - .5 * g * age * age;
    else {
      float up = (g * land - a1.y) * .42, s = min(age - land, 2. * up / g);
      p.y = terrain(p.xz).x + .5 * min(a2.x, a2.z) + up * s - .5 * g * s * s;
    }
    body = turn(normalize(a4.xyz), turns * 5.) * (shape * a2.xyz * end);
  }
  vWorld = p + body;
  vUv = uv;
  vColor = vec4(a3.rgb, a3.w < 0. ? a3.w : a3.w * (1. - t) * (1. - t));
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSunColor;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vColor;
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 view = normalize(cameraPosition - vWorld);
  if (dot(n, view) < 0.) n = -n;
  float key = smoothstep(-.05, .35, dot(n, uSun));
  // Negative heat marks paper: it glows evenly, so party colours stay bright at night.
  float paper = step(vColor.a, -.001);
  float shine = pow(max(0., dot(reflect(-uSun, n), view)), 18.);
  vec2 e = abs(vUv - .5);
  float edge = smoothstep(.4, .47, max(e.x, e.y));
  vec3 color = vColor.rgb * (vec3(.2, .24, .38) + min(uSunColor, vec3(1.4)) * key * .95);
  color += (edge * .3 + shine * .7) * (vColor.rgb * .6 + .12);
  // Fresh from the blast the edges glow, then they cool.
  color = mix(color, vColor.rgb * (.75 + key * .6), paper);
  color += (vec3(3.2, .75, .1) * edge + vec3(.9, .16, .02)) * max(0., vColor.a);
  // Lit surfaces keep their brightness on every tier.
  finish(color / uGain, 1., 0.);
}`;

export type SolidOptions = {
  life: number;
  /** Width, length, thickness in metres. */
  size: [number, number, number];
  taper?: number;
  color: T.Color;
  /** Red-hot edges at birth, 0 to 1. -1 = paper that ignores shadow. */
  heat?: number;
  gravity?: number;
  drag?: number;
  delay?: number;
};

/** Small solid pieces: car parts, ice shards, floor chips, confetti. */
export class Solids {
  readonly pool: Pool;
  private clock = 0;
  constructor(
    uniforms: VfxUniforms,
    order: number,
  ) {
    this.pool = new Pool({
      shape: new T.BoxGeometry(1, 1, 1).deleteAttribute("normal"),
      material: effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { ...uniforms },
        solid: true,
      }),
      capacity: 170,
      vectors: 6,
      order,
    });
  }
  begin(clock: number) {
    this.clock = clock;
  }

  private write(
    mode: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    s: SolidOptions,
    ax: number,
    ay: number,
    az: number,
    phase: number,
    extra: number,
    gravity: number,
    drag: number,
  ) {
    const born = this.clock + (s.delay ?? 0),
      d = this.pool.data;
    let o = this.pool.next(born + s.life);
    d[o++] = x;
    d[o++] = y;
    d[o++] = z;
    d[o++] = born;
    d[o++] = vx;
    d[o++] = vy;
    d[o++] = vz;
    d[o++] = s.life;
    d[o++] = s.size[0];
    d[o++] = s.size[1];
    d[o++] = s.size[2];
    d[o++] = s.taper ?? 0;
    d[o++] = s.color.r;
    d[o++] = s.color.g;
    d[o++] = s.color.b;
    d[o++] = s.heat ?? 0;
    d[o++] = ax;
    d[o++] = ay;
    d[o++] = az;
    d[o++] = phase;
    d[o++] = extra;
    d[o++] = mode;
    d[o++] = gravity;
    d[o] = drag;
  }

  /** Throws a piece. It bounces once where there is floor and falls into space where there is none. */
  toss(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    s: SolidOptions,
  ) {
    y += base.y;
    const g = s.gravity ?? 16,
      k = s.drag ?? 1.1,
      rest = 0.5 * Math.min(s.size[0], s.size[2]);
    // Where it comes down depends on the height there, so guess, look and correct.
    let floor = terrain.height(x, z),
      land = 0,
      tx = x,
      tz = z;
    const above = y > floor - 0.1;
    for (let i = 0; i < 2; i++) {
      land = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, y - floor - rest))) / g;
      const move = (1 - Math.exp(-k * land)) / k;
      tx = x + vx * move;
      tz = z + vz * move;
      if (terrain.round) break;
      floor = terrain.height(tx, tz);
    }
    const lands = above && terrain.onFloor(tx, tz);
    const r = () => Math.random() * 2 - 1;
    this.write(
      0, x, y, z, vx, vy, vz, s,
      r() * 1.4 + 0.2, r() * 1.4, r() * 1.4, 0,
      lands ? land : -1, g, k,
    );
  }

  /** A spike that grows from the floor toward (dx, up, dz). */
  spike(x: number, z: number, dx: number, up: number, dz: number, s: SolidOptions) {
    this.write(1, x, terrain.height(x, z) - 0.05, z, 0, 0, 0, s, dx, up, dz, 0, 0, 0, 1);
  }

  flutter(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    s: SolidOptions,
  ) {
    const r = () => Math.random() * 2 - 1;
    this.write(
      2, x, y + base.y, z, vx, vy, vz, s,
      r(), r() + 0.1, r(), Math.random() * 6,
      terrain.onFloor(x, z) ? terrain.height(x, z) + 0.05 : base.y - 30, s.gravity ?? 7, s.drag ?? 2.6,
    );
  }
}
