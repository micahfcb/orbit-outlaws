import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { base, effectMaterial, Pool } from "./pool";
import type { VfxUniforms } from "./pool";

/** A rounded toy-racer outline. Smooth normals let only its soft rim light up. */
function carShape() {
  const parts: T.BufferGeometry[] = [];
  const pebble = (
    x: number, y: number, z: number,
    w: number, h: number, l: number,
  ) => parts.push(new T.SphereGeometry(1, 10, 7).scale(w, h, l).translate(x, y, z));
  pebble(0, 0.75, -0.1, 1.05, 0.5, 2);
  pebble(0, 1.2, 0.1, 0.62, 0.5, 0.85);
  for (const side of [-1, 1]) {
    pebble(side * 0.85, 0.95, 0.9, 0.46, 0.46, 1.05);
    pebble(side * 0.95, 0.5, -1.15, 0.3, 0.44, 0.5);
  }
  const merged = mergeGeometries(parts)!;
  for (const g of parts) g.dispose();
  return merged.deleteAttribute("uv");
}

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2;
varying vec4 vColor;
varying vec2 vLook;
void main() {
  float t = (uTime - a0.w) / a1.y;
  if (t < 0. || t >= 1.) { hide(); return; }
  float s = sin(a1.x), c = cos(a1.x);
  vec3 p = position * (1. + t * a1.z), n = normal;
  p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) + a0.xyz;
  n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  float rim = 1. - abs(dot(n, normalize(cameraPosition - p)));
  vColor = vec4(a2.rgb, a2.a * (1. - t) * (1. - t));
  vLook = vec2(rim, p.y);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec4 vColor;
varying vec2 vLook;
void main() {
  float lines = .6 + .4 * sin(vLook.y * 26. - uTime * 9.);
  finish(vColor.rgb, vColor.a * (.05 + pow(vLook.x, 2.2) * .95) * lines, .9);
}`;

/** Fading afterimages of a car. */
export class Echoes {
  readonly pool: Pool;
  private clock = 0;
  constructor(uniforms: VfxUniforms, order: number) {
    this.pool = new Pool({
      shape: carShape(),
      material: effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { ...uniforms },
      }),
      capacity: 12,
      vectors: 3,
      order,
    });
  }
  begin(clock: number) {
    this.clock = clock;
  }
  emit(
    x: number,
    z: number,
    heading: number,
    color: T.Color,
    power: number,
    alpha: number,
    life: number,
    grow = 0,
    y = 0,
    delay = 0,
  ) {
    const born = this.clock + delay;
    this.pool.data.set(
      [
        x, y + base.y, z, born,
        heading, life, grow, 0,
        color.r * power, color.g * power, color.b * power, alpha,
      ],
      this.pool.next(born + life),
    );
  }
}
