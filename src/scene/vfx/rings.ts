import * as T from "three";
import { base, effectMaterial, NOISE, Pool } from "./pool";
import type { VfxUniforms } from "./pool";

const SEGMENTS = 56;

/** A flat band (part 0) and a wall standing on its front edge (part 1). position = angle, across, part. */
function ringShape() {
  const points: number[] = [],
    index: number[] = [];
  for (const part of [0, 1])
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      points.push(a, 0, part, a, 1, part);
      if (i === SEGMENTS) continue;
      const k = part * (SEGMENTS + 1) * 2 + i * 2;
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setIndex(index);
  return g;
}

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2, a3, a4;
varying vec4 vColor;
varying vec4 vRing; // angle, across, part, life
varying vec3 vMore; // additive, 1 = lies on the floor, style
varying vec2 vSpot;
void main() {
  float age = uTime - a0.w, t = age / a1.w;
  if (t < 0. || t >= 1. || (position.z > .5 && a3.w <= 0.)) { hide(); return; }
  bool steady = mod(a4.w, 2.) > .5, lies = a4.w < 1.5;
  float grow = steady ? t : outCubic(t);
  float front = mix(a1.x, a1.y, grow), band = a1.z * (1. - t * .55);
  float r = position.z > .5 ? front : max(0., front - band * (1. - position.y));
  vec3 n = normalize(a3.xyz);
  vec3 u = normalize(abs(n.y) > .9 ? vec3(1., 0., 0.) : cross(n, vec3(0., 1., 0.)));
  vec3 w = cross(n, u);
  vec3 p = a0.xyz + anchored(a4.y) + (u * cos(position.x) + w * sin(position.x)) * r;
  // It rolls over hills and down ledges. A small one near a ledge keeps to its own level.
  if (lies) {
    float home = terrain(a0.xz + anchored(a4.y).xz).x, reach = max(1.2, a1.y * .22);
    if (a1.y > 7.) reach = 99.;
    p.y = clamp(terrain(p.xz).x, home - reach, home + reach) + .07;
    n = vec3(0., 1., 0.);
  }
  vSpot = p.xz;
  if (position.z > .5) p += n * position.y * a3.w * sin(min(1., t * 1.3 + .12) * 3.1416);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  vColor = vec4(a2.rgb, a2.a * (1. - t * t));
  vRing = vec4(position.x, position.y, position.z, t);
  vMore = vec3(a4.z, lies ? 1. : 0., a4.x);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec4 vColor;
varying vec4 vRing;
varying vec3 vMore;
varying vec2 vSpot;
${NOISE}
void main() {
  float x = vRing.y, a, hot;
  if (vRing.z > .5) {
    // The wall: bright at the floor, torn at the top.
    float tongues = noise(vec2(vRing.x * 9., x * 1.5 - uTime * 5.)) * .65 + noise(vec2(vRing.x * 23., x * 3. - uTime * 8.)) * .35;
    a = smoothstep(x * 1.05, x * 1.05 + .45, tongues + .25) * (1. - x) * .75;
    hot = smoothstep(.3, 0., x) * .7;
  } else {
    float line = smoothstep(.55, .84, x) * smoothstep(1., .88, x);
    float body = pow(x, 2.2) * .6 * smoothstep(1., .9, x);
    if (vMore.z > .5) body *= .35 + 1.2 * noise(vec2(vRing.x * 14., x * 2. + vRing.w * 3.));
    else body *= .8;
    a = line + body;
    hot = line * line * .45;
  }
  // Waves run a little past the floor's edge, then thin out.
  if (vMore.y > .5) a *= mix(1., .15, smoothstep(0., -1.5, terrain(vSpot).y));
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  finish(mix(vColor.rgb, vec3(peak * 1.15), hot * HEAT), a * vColor.a, vMore.x);
}`;

export type RingOptions = {
  /** Radius at birth and at death. */
  from: number;
  to: number;
  band: number;
  life: number;
  color: T.Color;
  power?: number;
  alpha?: number;
  /** Height of the wall on the front edge. */
  wall?: number;
  /** Streaky, for shockwaves. */
  rough?: boolean;
  /** Constant speed instead of a fast start. */
  steady?: boolean;
  additive?: number;
  /** Direction the ring faces. Default up. */
  /** Hangs level at its own height. Default: lies on the floor and follows it. */
  free?: boolean;
  nx?: number;
  nz?: number;
  anchor?: number;
  delay?: number;
};

/** Expanding or closing rings, flat on the floor or standing in the contact plane. */
export class Rings {
  readonly pool: Pool;
  private clock = 0;
  constructor(uniforms: VfxUniforms, order: number) {
    this.pool = new Pool({
      shape: ringShape(),
      material: effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { ...uniforms },
        doubleSide: true,
        onFloor: true,
      }),
      capacity: 28,
      vectors: 5,
      order,
    });
  }
  begin(clock: number) {
    this.clock = clock;
  }
  emit(x: number, y: number, z: number, r: RingOptions) {
    const born = this.clock + (r.delay ?? 0) - base.lead,
      power = r.power ?? 1;
    const upright = r.nx !== undefined || r.nz !== undefined;
    this.pool.data.set(
      [
        x, r.anchor === undefined ? y + base.y : y, z, born,
        r.from, r.to, r.band, r.life,
        r.color.r * power, r.color.g * power, r.color.b * power, r.alpha ?? 1,
        r.nx ?? 0, upright ? 0 : 1, r.nz ?? 0, r.wall ?? 0,
        r.rough ? 1 : 0, r.anchor ?? -1, r.additive ?? 1, (r.steady ? 1 : 0) + (r.free || upright ? 2 : 0),
      ],
      this.pool.next(born + r.life),
    );
  }
}
