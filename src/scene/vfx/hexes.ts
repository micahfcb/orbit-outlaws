import * as T from "three";
import { effectMaterial, Pool } from "./pool";
import type { VfxUniforms } from "./pool";

/**
 * A dome of separate hexagon plates: the dual of a subdivided icosahedron.
 * position = corner on the unit sphere, plate = centre of its plate, rim = 0 centre, 1 border.
 */
function domeShape() {
  const source = new T.IcosahedronGeometry(1, 3).getAttribute("position");
  const plates = new Map<string, { centre: T.Vector3; corners: T.Vector3[] }>();
  const a = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  for (let i = 0; i < source.count; i += 3) {
    a.forEach((v, k) => v.fromBufferAttribute(source, i + k));
    const middle = a[0].clone().add(a[1]).add(a[2]).normalize();
    for (const v of a) {
      const key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
      if (!plates.has(key))
        plates.set(key, { centre: v.clone().normalize(), corners: [] });
      plates.get(key)!.corners.push(middle);
    }
  }
  const position: number[] = [],
    plate: number[] = [],
    rim: number[] = [];
  const u = new T.Vector3(),
    w = new T.Vector3();
  for (const { centre, corners } of plates.values()) {
    if (centre.y < -0.12) continue;
    u.set(0, 1, 0);
    if (Math.abs(centre.y) > 0.9) u.set(1, 0, 0);
    u.cross(centre).normalize();
    w.crossVectors(centre, u);
    const angle = (p: T.Vector3) => Math.atan2(p.dot(w), p.dot(u));
    corners.sort((p, q) => angle(p) - angle(q));
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % corners.length];
      position.push(...centre.toArray(), ...p.toArray(), ...q.toArray());
      for (let k = 0; k < 3; k++) plate.push(...centre.toArray());
      rim.push(0, 1, 1);
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("plate", new T.Float32BufferAttribute(plate, 3));
  g.setAttribute("rim", new T.Float32BufferAttribute(rim, 1));
  return g;
}

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2, a3;
attribute vec3 plate;
attribute float rim;
varying vec4 vColor;
varying float vRim;
varying float vFlash;
void main() {
  float age = uTime - a0.w, t = age / a1.y;
  if (t < 0. || t >= 1.) { hide(); return; }
  float jitter = fract(sin(dot(plate, vec3(12.9, 78.2, 37.7))) * 4375.5);
  float shell = 1., size = .94, alpha, flash;
  if (a1.z < .5) {
    // Snap on: plates fly in from outside, the lowest first, and flash as they lock.
    float local = clamp((age - (plate.y * .5 + jitter * .5) * .24) / .17, 0., 1.);
    shell = mix(2.1, 1., outBack(local));
    size = mix(.25, .94, local);
    float since = max(0., age - (plate.y * .5 + jitter * .5) * .24 - .15);
    flash = local >= 1. ? exp(-since * 9.) : .15;
    alpha = local * (1. - smoothstep(.55, 1., t)) * (.55 + flash);
  } else if (a1.z < 1.5) {
    // Block: a wave of light runs over the plates from the point of contact.
    float d = distance(plate, normalize(a3.xyz));
    float wave = exp(-pow((d - age * 5.5) * 3.2, 2.));
    float near = exp(-d * d * 2.4);
    flash = max(wave * .8 * (1. - t), near * exp(-age * 7.));
    shell = 1. - near * .22 * exp(-age * 9.) * sin(min(1., age * 14.) * 3.14) + wave * .06;
    alpha = (near * .9 + wave * .7) * (1. - t);
  } else {
    // Burst: plates break away.
    shell = 1. + outQuad(t) * (.5 + jitter * .9);
    size = .94 * (1. - t);
    flash = exp(-age * 8.);
    alpha = (1. - t) * .8;
  }
  // Rivals: every plate rises to a thorn.
  float thorn = a3.w * (1. - rim) * step(fract(jitter * 7.3), .62);
  vec3 p = mix(plate, position, size) * shell * (1. + .24 * thorn) * a1.x;
  p.y *= .74;
  p += a0.xyz + anchored(a1.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  // The dome is clear in the middle, so the car inside stays visible.
  vec3 view = normalize(cameraPosition - p);
  float edge = 1. - abs(dot(view, normalize(plate * vec3(1., 1.35, 1.))));
  vColor = vec4(a2.rgb, a2.a * alpha * (.3 + .7 * edge + flash * .5));
  vRim = rim;
  vFlash = flash;
}`;

const FRAGMENT = /* glsl */ `
varying vec4 vColor;
varying float vRim;
varying float vFlash;
void main() {
  float line = smoothstep(.74, .9, vRim);
  float a = line * .95 + vRim * vRim * .22 + vFlash * .5;
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  finish(mix(vColor.rgb, vec3(peak * 1.2), clamp(vFlash * .4 + line * .12, 0., 1.) * HEAT), a * vColor.a, .85);
}`;

const STYLE = { snap: 0, block: 1, burst: 2 } as const;

/** Shield domes made of hexagon plates. */
export class Hexes {
  readonly pool: Pool;
  private clock = 0;
  constructor(uniforms: VfxUniforms, order: number) {
    this.pool = new Pool({
      shape: domeShape(),
      material: effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { ...uniforms },
        doubleSide: true,
      }),
      capacity: 6,
      vectors: 4,
      order,
    });
  }
  begin(clock: number) {
    this.clock = clock;
  }
  emit(
    style: keyof typeof STYLE,
    car: number,
    color: T.Color,
    power: number,
    life: number,
    radius: number,
    thorns: boolean,
    dx = 0,
    dz = 1,
  ) {
    this.pool.data.set(
      [
        0, 0.62, 0, this.clock,
        radius, life, STYLE[style], car,
        color.r * power, color.g * power, color.b * power, 1,
        dx, 0.25, dz, thorns ? 1 : 0,
      ],
      this.pool.next(this.clock + life),
    );
  }
}
