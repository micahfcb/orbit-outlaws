import * as T from "three";
import { effectMaterial } from "./pool";
import type { VfxUniforms } from "./pool";

const COUNT = 44;

const VERTEX = /* glsl */ `
attribute vec4 a0; // angle, phase, length, width
uniform vec4 uRush; // amount, aspect, travelled distance, 0
varying vec3 vLine;
void main() {
  float run = fract(a0.y + uRush.z * (.7 + a0.z));
  vec2 way = vec2(sin(a0.x), cos(a0.x));
  // Lines start on an ellipse outside the driving view and run off the screen.
  float r = mix(.78, 1.4, run) + (position.y) * a0.z * (.3 + run) * (.6 + uRush.x * .6);
  vec2 p = way * vec2(1.02, .98) * r;
  vec2 across = vec2(way.y, -way.x) * position.x * a0.w * (.4 + run) * position.y;
  p += across * vec2(1. / uRush.y, 1.);
  gl_Position = vec4(p, 0., 1.);
  vLine = vec3(position.x * 2., position.y, sin(run * 3.14) * uRush.x);
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vLine;
void main() {
  float a = smoothstep(1., .2, abs(vLine.x)) * vLine.y * vLine.z;
  finish(vec3(.62, .95, 1.15), a * .75, 1.);
}`;

/** Fine streaks at the frame's edge. They never enter the middle of the picture. */
export function createSpeedLines(uniforms: VfxUniforms, order: number) {
  const rush = new T.Vector4(0, 1, 0, 0);
  const shape = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = shape.index;
  geometry.setAttribute("position", shape.attributes.position);
  const data = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    // More lines at the sides than above and below.
    const a = ((i + Math.random() * 0.7) / COUNT) * Math.PI * 2;
    data[i * 4] = a - Math.sin(a * 2) * 0.28;
    data[i * 4 + 1] = Math.random();
    data[i * 4 + 2] = 0.14 + Math.random() * 0.34;
    data[i * 4 + 3] = 0.012 + Math.random() * 0.02;
  }
  geometry.setAttribute("a0", new T.InstancedBufferAttribute(data, 4));
  geometry.instanceCount = COUNT;
  const mesh = new T.Mesh(
    geometry,
    effectMaterial({
      vertex: VERTEX,
      fragment: FRAGMENT,
      uniforms: { ...uniforms, uRush: { value: rush } },
      doubleSide: true,
      depthTest: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  return {
    mesh,
    update(amount: number, aspect: number, dt: number) {
      rush.x += (amount - rush.x) * (1 - Math.exp(-dt * 6));
      rush.y = aspect;
      rush.z = (rush.z + dt * (0.5 + rush.x * 1.9)) % 1000;
      mesh.visible = rush.x > 0.03;
    },
    dispose() {
      geometry.dispose();
      (mesh.material as T.Material).dispose();
    },
  };
}
