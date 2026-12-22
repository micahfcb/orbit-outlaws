import * as T from "three";
import { Kit } from "./kit";
import { createLiteGeometry, createLiteMaterial } from "./lite";
import type { LiteLight } from "./lite";
import { createCarMaterial } from "./material";
import type { CarUniforms } from "./material";

/** The driver's seat: a low curved dashboard, live gauges and the bonnet ahead. */
export function createCockpit(uniforms: CarUniforms, speed: { value: number }, light: LiteLight) {
  const k = new Kit(2);
  // Padded hood of the dashboard, in camera space. The road starts above y = -0.42.
  const arc = (r: number, y: number, z: number) =>
    Array.from({ length: 25 }, (_, i): [number, number, number] => {
      const a = (i / 24 - 0.5) * 1.9;
      return [Math.sin(a) * r, y - Math.abs(a) ** 3 * 0.05, z - Math.cos(a) * r * 0.55];
    });
  k.patch("rubber", [arc(1.1, -0.66, -0.12), arc(1.12, -0.52, -0.16), arc(1.14, -0.475, -0.24), arc(1.2, -0.46, -0.34), arc(1.3, -0.52, -0.44)]);
  k.patch("band", [arc(1.115, -0.535, -0.15), arc(1.108, -0.548, -0.14), arc(1.108, -0.56, -0.138), arc(1.115, -0.572, -0.148)]);
  k.patch("dark", [arc(1.1, -0.66, -0.13), arc(0.9, -0.95, 0.1)]);
  // The bonnet ahead, in the car's own paint. It tells the child where the nose is.
  k.loft("paint", [
    { z: -2.1, w: 0.3, bottom: -0.86, top: -0.72, up: 2.6 },
    { z: -1.95, w: 0.4, bottom: -0.9, top: -0.63, up: 2.8 },
    { z: -1.5, w: 0.5, bottom: -0.9, top: -0.575, up: 3 },
    { z: -0.9, w: 0.58, bottom: -0.9, top: -0.56, up: 3 },
  ], { rows: 8, around: 26, cap: 0.05 });
  k.block("accent", [0, -0.578, -1.42], [0.15, 0.03, 0.9], 0.012, [0.02, 0, 0]);
  k.block("chrome", [0, -0.62, -2.0], [0.07, 0.05, 0.12], 0.015);
  k.both(() => {
    k.block("dark", [0.27, -0.572, -1.3], [0.16, 0.035, 0.34], 0.014);
    for (let i = 0; i < 4; i++) k.block("band", [0.27, -0.55, -1.19 - i * 0.075], [0.12, 0.012, 0.022], 0.004);
  });
  // Instrument pod: the light bar in the middle and a round gauge on each side.
  k.at(0, -0.43, -0.75, () => {
    k.loft("dark", [
      { z: -0.1, w: 0.27, bottom: -0.12, top: 0.05, up: 3 },
      { z: 0.05, w: 0.29, bottom: -0.12, top: 0.07, up: 3 },
    ], { rows: 2, around: 22, cap: 0.02 });
    k.tube("steel", Array.from({ length: 17 }, (_, i): [number, number, number] => {
      const x = (i / 16 - 0.5) * 0.54;
      return [x, 0.066 - Math.abs(x / 0.29) ** 5 * 0.07, 0.062];
    }), 0.007, 6);
  });
  k.both(() => {
    k.at(0.37, -0.435, -0.7, () => {
      const r = 0.062;
      k.lathe("chrome", "z", [[r * 1.2, -0.05], [r * 1.2, 0.0], [r * 1.12, 0.014], [r, 0.008]], 28);
      k.lathe("gloss", "z", [[r * 1.05, 0], [0, 0.001]], 24);
      const turn = (a: number, q: number): [number, number, number] => [Math.cos(a) * q, Math.sin(a) * q, 0.01];
      k.tube("band", Array.from({ length: 13 }, (_, i) => turn(-0.5 + (i / 12) * 2.6, r * 0.78)), 0.004, 5);
      k.tube("engine", Array.from({ length: 6 }, (_, i) => turn(2.25 + (i / 5) * 1.3, r * 0.78)), 0.004, 5);
      k.tube("head", [turn(0, 0), turn(1.0, r * 0.6)], 0.0035, 5);
    }, -0.35);
  });
  // Screen pillars at the edge of view.
  k.both(() => {
    k.tube("dark", [[1.02, -0.6, -0.5], [1.12, -0.1, -0.52], [1.02, 0.5, -0.42], [0.6, 0.86, -0.3]], 0.035, 8);
    k.tube("team", [[0.985, -0.58, -0.47], [1.085, -0.1, -0.49], [0.985, 0.5, -0.39]], 0.012, 6);
    k.block("head", [0.6, -0.5, -0.66], [0.05, 0.018, 0.02], 0.006);
    k.block("engine", [0.67, -0.505, -0.63], [0.05, 0.018, 0.02], 0.006);
    k.block("gold", [0.74, -0.51, -0.6], [0.05, 0.018, 0.02], 0.006);
  });
  const material = createCarMaterial(uniforms, "full"),
    simple = createLiteMaterial(uniforms, light, "body");
  const root = new T.Group();
  const dash = new T.Mesh<T.BufferGeometry, T.Material>(createLiteGeometry(k.finish(false)), material);

  // Speed and turbo as a curved light bar. No numbers: a child reads the fill.
  const bar = new T.Mesh(
    new T.PlaneGeometry(0.46, 0.1),
    new T.ShaderMaterial({
      uniforms: { uSpeed: speed, uTeam: uniforms.uTeam, uGlow: uniforms.uGlow, uTime: uniforms.uTime },
      vertexShader: "varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform float uSpeed, uTime; uniform vec3 uTeam; uniform vec4 uGlow; varying vec2 vQ;
        void main() {
          vec2 q = vQ; float x = q.x * 16.0, cell = floor(x), f = fract(x);
          float height = 0.25 + 0.65 * (cell + 1.0) / 16.0;
          float block = step(0.14, f) * step(f, 0.86) * step(q.y, height) * step(0.08, q.y);
          float on = step((cell + 0.5) / 16.0, uSpeed);
          vec3 color = mix(uTeam, vec3(1.0, 0.75, 0.1), smoothstep(0.55, 0.95, cell / 16.0));
          color = mix(color, vec3(0.75, 0.92, 1.0), uGlow.y * 0.7);
          gl_FragColor = vec4(vec3(0.008, 0.014, 0.03) + color * block * mix(0.07, 1.5, on), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  bar.position.set(0, -0.425, -0.672);
  bar.rotation.x = -0.2;

  // No wheel here: the one of the touch controls lies right in front of this dashboard.
  root.add(dash, bar);
  for (const o of [dash, bar]) o.frustumCulled = false;
  return {
    root,
    /** Full paint for the high tier only. */
    dress(rich: boolean) {
      dash.material = rich ? material : simple;
    },
    dispose() {
      material.dispose();
      simple.dispose();
    },
  };
}
