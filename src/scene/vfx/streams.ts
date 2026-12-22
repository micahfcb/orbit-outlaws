import * as T from "three";
import { effectMaterial, NOISE } from "./pool";
import type { VfxUniforms } from "./pool";

const CAPACITY = 40;

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2, a3;
varying vec4 vColor;
varying vec4 vFlow; // along, across, kind, phase
void main() {
  float s = position.y, kind = a2.w;
  vec3 p, d;
  if (kind > 2.5 && kind < 3.5) {
    // Helix: a0 = foot, a1 = radius at foot, radius at top, height. a2 = turns, start angle.
    float a = a2.y + a2.x * s * 6.2832, r = mix(a1.x, a1.y, s);
    p = a0.xyz + vec3(cos(a) * r, s * a1.z, sin(a) * r);
    d = vec3(-sin(a) * r * a2.x * 6.28, a1.z, cos(a) * r * a2.x * 6.28);
  } else {
    p = mix(mix(a0.xyz, a1.xyz, s), mix(a1.xyz, a2.xyz, s), s);
    d = mix(a1.xyz - a0.xyz, a2.xyz - a1.xyz, s) + vec3(0., .0001, 0.);
    if (kind > 1.5 && kind < 2.5) {
      // Lightning: jagged, a new shape 12 times a second but never dark in between.
      float k = floor(uTime * 12.) + a1.w * 7.;
      vec3 j = fract(sin(vec3(s * 91.7 + k, s * 47.3 + k * 1.7, s * 73.1 + k * 2.3)) * 4375.5) - .5;
      p += j * .55 * sin(s * 3.1416);
    }
  }
  vec3 side = normalize(cross(d, cameraPosition - p));
  float width = a0.w;
  if (kind > 3.5) width *= .12 + s * 1.3;
  else width *= kind < .5 ? sin(s * 3.1416) * .6 + .4 : 1.;
  p += side * position.x * width;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  vColor = a3;
  vFlow = vec4(s, position.x * 2., kind, a1.w);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec4 vColor;
varying vec4 vFlow;
${NOISE}
void main() {
  float s = vFlow.x, x = abs(vFlow.y), kind = vFlow.z, a, core;
  if (kind < .5) {
    // Pull: soft line with bright beads that run toward the end.
    float bead = fract(s * 2.2 - uTime * 1.9 + vFlow.w);
    bead = pow(bead, 3.) * smoothstep(1., .93, bead);
    a = (smoothstep(1., 0., x) * .3 + smoothstep(.75, .1, x) * bead * 1.2) * smoothstep(0., .18, s) * smoothstep(1., .9, s);
    core = bead * smoothstep(.5, 0., x);
  } else if (kind < 1.5) {
    float wave = noise(vec2(s * 9. - uTime * 16., vFlow.w * 9.));
    a = smoothstep(1., .1, x) * (.45 + .55 * wave);
    core = smoothstep(.4 + wave * .2, .05, x);
  } else if (kind < 2.5) {
    a = pow(1. - x, 2.) * .6 + smoothstep(.35, .15, x);
    core = smoothstep(.3, .1, x);
  } else if (kind < 3.5) {
    float head = smoothstep(0., .5, s) * smoothstep(1., .8, s);
    a = pow(1. - x, 1.3) * head;
    core = smoothstep(.4, 0., x) * head;
  } else {
    // Light sweep: strongest at the lamp, gone before it reaches the sky.
    a = (1. - x) * (1. - x) * (1. - s) * (1. - s) * smoothstep(0., .04, s);
    core = (1. - s) * .3 * (1. - x);
  }
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  finish(mix(vColor.rgb, vec3(peak * 1.1), clamp(core, 0., 1.) * .55 * HEAT), a * vColor.a, 1.);
}`;

export const STREAM = {
  pull: 0,
  beam: 1,
  lightning: 2,
  helix: 3,
  sweep: 4,
} as const;

/** Curved bands of energy that move every frame. Only the bands in use are uploaded. */
export class Streams {
  readonly mesh: T.Mesh;
  private readonly data = new Float32Array(CAPACITY * 16);
  private readonly buffer = new T.InstancedInterleavedBuffer(this.data, 16);
  private readonly geometry = new T.InstancedBufferGeometry();
  private count = 0;

  constructor(uniforms: VfxUniforms, order: number) {
    const shape = new T.PlaneGeometry(1, 1, 2, 22).translate(0, 0.5, 0);
    this.geometry.index = shape.index;
    this.geometry.setAttribute("position", shape.attributes.position);
    this.buffer.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < 4; i++)
      this.geometry.setAttribute(
        `a${i}`,
        new T.InterleavedBufferAttribute(this.buffer, 4, i * 4),
      );
    this.mesh = new T.Mesh(
      this.geometry,
      effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { ...uniforms },
        doubleSide: true,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.matrixAutoUpdate = false;
  }

  begin() {
    this.count = 0;
  }

  /** a, b, c are the three control points of the curve. For a helix see the shader. */
  add(
    kind: number,
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    width: number,
    color: T.Color,
    power: number,
    alpha: number,
    phase = 0,
  ) {
    if (this.count >= CAPACITY || alpha <= 0.003) return;
    const d = this.data;
    let o = this.count++ * 16;
    d[o++] = ax;
    d[o++] = ay;
    d[o++] = az;
    d[o++] = width;
    d[o++] = bx;
    d[o++] = by;
    d[o++] = bz;
    d[o++] = phase;
    d[o++] = cx;
    d[o++] = cy;
    d[o++] = cz;
    d[o++] = kind;
    d[o++] = color.r * power;
    d[o++] = color.g * power;
    d[o++] = color.b * power;
    d[o] = alpha;
  }

  flush() {
    this.mesh.visible = this.count > 0;
    this.geometry.instanceCount = this.count;
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * 16);
    this.buffer.needsUpdate = true;
  }

  warm() {
    this.mesh.visible = true;
    this.geometry.instanceCount = 1;
    this.data.fill(0);
    this.buffer.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    (this.mesh.material as T.Material).dispose();
  }
}
