import * as T from "three";
import type { PartContext, PartFrame, Tier } from "../contract";
import { MODEL_COUNT, TEAM_CYAN } from "./slots";
import { Kit } from "./kit";
import { createLiteGeometry, createLiteLight, createLiteMaterial, lightGarage } from "./lite";
import { createCarMaterial, createCarUniforms, dressCar } from "./material";
import { buildModel } from "./models";
import type { createFlames } from "./effects";
import { smooth } from "./motion";

type Hero = ReturnType<typeof buildModel>;
const LEAVE = 0.24,
  ARRIVE = 0.62;
const OUT = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>";

/** The launch platform: machined rings, service arms and running lights. */
function platform(k: Kit) {
  k.lathe("dark", "y", [
    [3.2, -0.02], [3.26, 0.05], [3.36, 0.06], [3.4, 0.02], [3.4, -0.06, "steel"], [3.52, -0.08], [3.6, -0.13], [3.6, -0.2, "dark"],
    [3.78, -0.24], [3.86, -0.32], [3.84, -0.46], [3.6, -0.56], [3.1, -0.62], [2.4, -0.95], [1.6, -1.35], [0.9, -1.5], [0, -1.52],
  ], 72);
  k.lathe("band", "y", [[3.6, -0.135], [3.635, -0.15], [3.635, -0.19], [3.6, -0.2]], 72);
  k.lathe("engine", "y", [[2.42, -0.94], [2.45, -0.99], [2.3, -1.04]], 60);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    k.at(Math.sin(a) * 3.73, -0.215, Math.cos(a) * 3.73, () => {
      k.block(i % 6 === 0 ? "gold" : "steel", [0, 0, 0], [i % 6 === 0 ? 0.62 : 0.4, 0.08, 0.2], 0.03, [0.35, 0, 0]);
      if (i % 2) k.block("head", [0, 0.05, 0.05], [0.12, 0.03, 0.05], 0.01, [0.35, 0, 0]);
    }, 0, a);
    k.at(Math.sin(a) * 3.02, -0.72, Math.cos(a) * 3.02, () => k.block("dark", [0, 0, 0], [0.16, 0.2, 0.5], 0.04, [-0.55, 0, 0]), 0, a);
  }
}
/** A robot arm drawn along +Y, in two pieces that hinge at the origin. */
function armBase(k: Kit) {
  k.lathe("dark", "y", [[0.34, -0.3], [0.34, -0.02], [0.28, 0.06], [0.2, 0.1]], 22);
  k.lathe("band", "y", [[0.345, -0.1], [0.37, -0.08], [0.37, -0.04], [0.345, -0.02]], 22);
  k.at(0, 0.2, 0, () => k.lathe("steel", "x", [[0, -0.2], [0.17, -0.19], [0.19, -0.13], [0.19, 0.13], [0.17, 0.19], [0, 0.2]], 20));
  k.loft("paint", [
    { z: -0.12, w: 0.09, bottom: 0.2, top: 1.5, up: 5, down: 5, tuck: 0.8 },
    { z: 0.1, w: 0.1, bottom: 0.2, top: 1.5, up: 5, down: 5, tuck: 0.8 },
  ], { rows: 2, around: 20, cap: 0.04 });
  k.block("team", [0, 0.9, 0], [0.24, 0.5, 0.1], 0.03);
  k.tube("rubber", [[0.12, 0.3, 0.12], [0.2, 0.8, 0.22], [0.12, 1.42, 0.12]], 0.035, 7);
  k.at(0, 1.52, 0, () => k.lathe("steel", "x", [[0, -0.17], [0.14, -0.16], [0.16, -0.1], [0.16, 0.1], [0.14, 0.16], [0, 0.17]], 18));
}
function armTip(k: Kit) {
  k.loft("paint", [
    { z: -0.09, w: 0.07, bottom: 0, top: 1.0, up: 5, down: 5, tuck: 0.6 },
    { z: 0.08, w: 0.08, bottom: 0, top: 1.0, up: 5, down: 5, tuck: 0.6 },
  ], { rows: 2, around: 18, cap: 0.03 });
  k.tube("chrome", [[0, 0.3, 0.13], [0, 0.98, 0.1]], 0.03, 7);
  k.at(0, 1.06, 0, () => {
    k.lathe("dark", "y", [[0.09, -0.08], [0.13, -0.02], [0.13, 0.1], [0.09, 0.16]], 18);
    k.lathe("engine", "y", [[0.09, 0.15], [0.06, 0.2], [0, 0.21]], 14);
  });
  for (const s of [-1, 1]) k.block("steel", [s * 0.13, 1.2, 0], [0.04, 0.22, 0.07], 0.015, [0, 0, s * -0.25]);
}

/** The glossy deck: plates, light sweeps, the car's soft shadow and its glow. */
const DECK = /* glsl */ `
  uniform float uTime, uPulse, uYaw, uSolid; uniform vec3 uTeam;
  varying vec3 vP;
  float line(float d, float w) { float f = fwidth(d); return 1.0 - smoothstep(w, w + f, abs(d)); }
  void main() {
    float r = length(vP.xz), a = atan(vP.z, vP.x);
    vec3 v = normalize(cameraPosition - vP);
    // Machined plates with a brushed sheen that turns with the view.
    float sector = a * 12.0 / 6.2831853, ring = r / 0.8;
    float seams = max(line(fract(sector) - 0.5, 0.012 / max(r, 0.4)) * step(1.6, r), max(line(r - 1.6, 0.012), max(line(r - 2.45, 0.012), line(r - 0.8, 0.012))));
    float id = fract(sin(floor(sector + 0.5) * 12.9 + floor(ring) * 78.2) * 43758.5);
    vec2 brushed = vec2(cos(a), sin(a));
    float sheen = pow(abs(dot(normalize(v.xz), brushed)), 6.0);
    vec3 color = mix(vec3(0.007, 0.012, 0.030), vec3(0.014, 0.024, 0.055), id);
    color += vec3(0.035, 0.075, 0.15) * sheen * (0.4 + 0.6 * id);
    color += vec3(0.05, 0.03, 0.12) * smoothstep(1.5, 3.2, r);
    color *= 1.0 - 0.75 * seams;
    // Inlaid light: tick marks, a slow radar sweep, and rings that run outwards on a swap.
    float ticks = step(0.72, fract(a * 72.0 / 6.2831853)) * smoothstep(0.02, 0.0, abs(r - 2.88) - 0.075);
    float major = step(0.86, fract(a * 12.0 / 6.2831853)) * smoothstep(0.02, 0.0, abs(r - 2.72) - 0.05);
    float sweep = pow(fract((a - uTime * 0.55) / 6.2831853), 7.0);
    vec3 light = uTeam * (ticks * (0.22 + 1.3 * sweep) + major * 0.6 + line(r - 3.04, 0.016) * 0.8 + line(r - 2.45, 0.008) * 0.35);
    light += uTeam * sweep * smoothstep(1.4, 3.0, r) * 0.09;
    float wave = uPulse * 4.2;
    light += mix(uTeam, vec3(1.0), 0.4) * exp(-abs(r - wave) * 7.0) * (1.0 - uPulse) * 1.6 * step(0.001, uPulse);
    // Chevrons lead out of the platform, in the direction of launch.
    float s = sin(uYaw), c = cos(uYaw);
    vec2 q = vec2(vP.x * c - vP.z * s, vP.x * s + vP.z * c);
    float arrow = fract((q.y + abs(q.x) * 0.7) * 1.7 + uTime * 0.7);
    light += vec3(1.0, 0.72, 0.12) * step(abs(q.x), 0.34) * step(0.62, arrow) * smoothstep(-1.9, -2.1, q.y) * smoothstep(-2.75, -2.55, q.y) * 0.55;
    // Shadow and underglow of the car.
    vec2 b = abs(q) - vec2(0.55, 1.05);
    float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.4;
    color *= mix(1.0, mix(0.12, 1.0, smoothstep(-0.35, 0.75, d)), uSolid);
    light += uSolid * uTeam * exp(-max(d, 0.0) * 2.6) * smoothstep(-0.5, 0.35, d) * 0.3;
    gl_FragColor = vec4(color + light, 1.0);
    ${OUT}
  }`;

/** Light that hangs in the air: the rim curtain, two lamp cones and tilted hologram rings. One draw. */
function haze(uniforms: Record<string, T.IUniform>) {
  const parts: number[] = [],
    kinds: number[] = [];
  const normals: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], kind: number, u: [number, number], turn = [0, 0]) => {
    const v = [[a, u[0], 0], [b, u[1], 0], [c, u[1], 1], [a, u[0], 0], [c, u[1], 1], [d, u[0], 1]] as const;
    for (const [p, x, y] of v) {
      parts.push(...p);
      kinds.push(kind, x, y);
      const t = x === u[0] ? turn[0] : turn[1];
      normals.push(Math.cos(t), 0.25, Math.sin(t));
    }
  };
  const N = 48;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2,
      b = ((i + 1) / N) * Math.PI * 2;
    const at = (t: number, r: number, y: number) => [Math.cos(t) * r, y, Math.sin(t) * r];
    quad(at(a, 3.34, 0.05), at(b, 3.34, 0.05), at(b, 3.5, 1.15), at(a, 3.5, 1.15), 0, [i / N, (i + 1) / N]);
    // Hologram rings, tilted like orbits.
    const tilt = ([x, y, z]: number[], q: number, h: number) => [x, y * Math.cos(q) - z * Math.sin(q) + h, y * Math.sin(q) + z * Math.cos(q)];
    quad(tilt(at(a, 2.75, 0), 0.34, 1.25), tilt(at(b, 2.75, 0), 0.34, 1.25), tilt(at(b, 2.93, 0), 0.34, 1.25), tilt(at(a, 2.93, 0), 0.34, 1.25), 1, [i / N, (i + 1) / N]);
  }
  for (const [x, z] of [[-3.4, -3.2], [3.6, -2.6]]) {
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        b = ((i + 1) / n) * Math.PI * 2;
      const top = (t: number) => [x + Math.cos(t) * 0.12, 5.6, z + Math.sin(t) * 0.12],
        low = (t: number) => [x * 0.12 + Math.cos(t) * 1.7, 0.05, z * 0.12 + Math.sin(t) * 1.7];
      quad(top(a), top(b), low(b), low(a), 2, [i / n, (i + 1) / n], [a, b]);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(parts, 3));
  g.setAttribute("aKind", new T.Float32BufferAttribute(kinds, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: "attribute vec3 aKind; varying vec3 vK, vP, vN; void main() { vK = aKind; vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform float uTime, uPulse; uniform vec3 uTeam; varying vec3 vK, vP, vN;
      void main() {
        vec3 color; float k, up = clamp(vK.z, 0.0, 1.0);
        if (vK.x < 0.5) {
          float bars = 0.55 + 0.45 * sin(vK.y * 6.2831853 * 36.0 + sin(uTime + vK.y * 25.0) * 2.0);
          k = pow(1.0 - up, 2.6) * (0.14 + 0.14 * bars) + (1.0 - up) * uPulse * (1.0 - uPulse) * 1.6;
          color = uTeam;
        } else if (vK.x < 1.5) {
          float a = vK.y + uTime * 0.018;
          float tick = step(0.55, fract(a * 96.0)) * step(vK.z, mix(0.4, 0.95, step(0.8, fract(a * 12.0))));
          float arc = step(0.18, fract(a * 3.0));
          float seen = smoothstep(0.02, 0.3, fract(a * 3.0)) ;
          k = (tick * 0.5 + smoothstep(0.1, 0.0, vK.z) * 0.9) * arc * seen * 0.5 * smoothstep(0.9, -0.9, vP.z - vP.x * 0.5);
          color = mix(uTeam, vec3(0.7, 0.75, 1.0), 0.3);
        } else {
          k = pow(1.0 - up, 0.8) * 0.11 * pow(abs(dot(normalize(vN), normalize(cameraPosition - vP))), 2.5) * (0.85 + 0.15 * sin(uTime * 0.7 + vP.x));
          k *= smoothstep(0.0, 0.1, vK.z);
          color = vec3(0.62, 0.72, 1.0);
        }
        gl_FragColor = vec4(color * k, 1.0);
        ${OUT}
      }`,
  });
  const o = new T.Mesh(g, material);
  o.renderOrder = 8;
  return o;
}

function dust(uniforms: Record<string, T.IUniform>) {
  const n = 70,
    p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, r = 0.8 + ((i * 7.13) % 3.2);
    p.set([Math.cos(a) * r, (i * 0.377) % 3, Math.sin(a) * r], i * 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(p, 3));
  const o = new T.Points(g, new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `uniform float uTime; varying float vA;
      void main() {
        vec3 p = position; p.y = mod(p.y + uTime * 0.09 + sin(p.x * 9.0) * 0.4, 3.0);
        p.x += sin(uTime * 0.3 + position.z * 4.0) * 0.15;
        vA = sin(p.y / 3.0 * 3.14159) * (0.5 + 0.5 * sin(uTime * 1.7 + position.x * 30.0));
        vec4 v = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * v; gl_PointSize = 46.0 / -v.z;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uTeam; varying float vA;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(uTeam, vec3(1.0), 0.5) * vA * pow(max(0.0, 1.0 - d), 2.0) * 0.7, 1.0); ${OUT} }`,
  }));
  o.renderOrder = 9;
  return o;
}

/** The hero shot: one vehicle on the launch platform, with a beam-in swap between vehicles. */
export function createGarage(
  context: PartContext,
  atlas: T.Texture,
  flames: ReturnType<typeof createFlames>,
  /** The battle version of a model. It is enough for the reflection. */
  plain: (model: number) => T.BufferGeometry,
) {
  const root = new T.Group();
  const heroes: (Hero | null)[] = Array(MODEL_COUNT).fill(null);
  const u = createCarUniforms(atlas, context.shared);
  u.uGlow.value.z = 0;
  u.uFill.value = 0.62;
  u.uNeon.value = 0.8;
  const blank = new T.BufferGeometry();
  const light = createLiteLight();
  const paint = createCarMaterial(u, "full"),
    paintLow = createLiteMaterial(u, light, "hero"),
    pane = createCarMaterial(u, "glass"),
    paneLow = createLiteMaterial(u, light, "glass");
  const body = new T.Mesh<T.BufferGeometry, T.Material>(blank, paint);
  const image = new T.Mesh(blank, createCarMaterial(u, "mirror"));
  const glass = new T.Mesh<T.BufferGeometry, T.Material>(blank, pane);
  body.castShadow = body.receiveShadow = true;
  image.renderOrder = 2;
  glass.renderOrder = 6;
  const turntable = new T.Group();
  turntable.add(body, image, glass);

  const pad = createCarUniforms(atlas, context.shared);
  dressCar(pad, 0, TEAM_CYAN, false, 0);
  const padMaterial = createCarMaterial(pad, "full"),
    padLow = createLiteMaterial(pad, light, "body");
  const stand: T.Mesh<T.BufferGeometry, T.Material>[] = [];
  const draw = (fn: (k: Kit) => void) => {
    const k = new Kit(1);
    fn(k);
    const o = new T.Mesh<T.BufferGeometry, T.Material>(createLiteGeometry(k.finish(false)), padMaterial);
    stand.push(o);
    o.castShadow = o.receiveShadow = true;
    return o;
  };
  const deckUniforms = { uTime: context.shared.uTime, uTeam: u.uTeam, uPulse: { value: 0 }, uYaw: { value: 0 }, uSolid: { value: 1 } };
  const deck = new T.Mesh(
    new T.CircleGeometry(3.22, 72).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: deckUniforms,
      vertexShader: "varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: DECK,
    }),
  );
  const base = draw(platform);
  root.add(base, deck, turntable, haze(deckUniforms), dust(deckUniforms));
  const arms = ([[-2.75, -2.5, 0.85], [2.95, -2.35, -0.75]] as const).map(([x, z, yaw], i) => {
    const lower = draw(armBase),
      upper = draw(armTip);
    lower.position.set(x, -0.1, z);
    lower.rotation.y = yaw;
    const elbow = new T.Group();
    elbow.position.y = 1.52;
    elbow.add(upper);
    const hinge = new T.Group();
    hinge.add(lower);
    lower.add(elbow);
    root.add(hinge);
    return { lower, elbow, phase: i * 2.1, yaw };
  });
  for (const o of [body, image, glass]) o.frustumCulled = false;

  let shown = -1,
    wanted = -1,
    clock = 0,
    swap = -1,
    pulse = 1,
    tier: Tier | "" = "",
    litFor = "";

  const isLow = () => context.quality().tier === "low";
  function hero(model: number) {
    const h = (heroes[model] ??= buildModel(model, 2));
    if (isLow()) {
      // The small program reads the livery through an extra attribute.
      h.body = createLiteGeometry(h.body);
      if (h.glass) h.glass = createLiteGeometry(h.glass);
    }
    return h;
  }
  /** The low tier has no mirror image and small programs. The stand is simple on mid too. */
  function dress(next: Tier) {
    tier = next;
    const low = tier === "low";
    body.material = low ? paintLow : paint;
    glass.material = low ? paneLow : pane;
    image.visible = !low;
    for (const o of stand) o.material = tier === "high" ? padMaterial : padLow;
    if (shown >= 0) show(shown);
  }
  function show(model: number) {
    const h = hero(model);
    shown = model;
    body.geometry = h.body;
    image.geometry = plain(model);
    glass.visible = !!h.glass;
    if (h.glass) glass.geometry = h.glass;
    h.pivots.forEach((p, i) => u.uPivot.value[i].copy(p));
    dressCar(u, model, TEAM_CYAN, false, 0);
  }

  return {
    root,
    /** Builds one waiting hero. Returns false when all are ready. */
    warm() {
      const next = heroes.findIndex((h) => !h);
      if (next < 0) return false;
      hero(next);
      return true;
    },
    select(model: number) {
      if (model === wanted) return;
      wanted = model;
      if (shown < 0) {
        show(model);
        swap = LEAVE;
        pulse = 0;
      } else if (swap < 0 || swap >= LEAVE) swap = 0;
    },
    update({ dt, reduced, clock: time, quality, game }: PartFrame) {
      if (quality.tier !== tier) dress(quality.tier);
      if (litFor !== game.config.arena) {
        litFor = game.config.arena;
        lightGarage(light, game.config.arena, context.shared.uSun.value);
      }
      clock += reduced ? 0 : dt;
      let drop = 0,
        solid = 1,
        spin = 0;
      if (swap >= 0) {
        swap += dt;
        if (swap < LEAVE) {
          const t = swap / LEAVE;
          // The old car is scanned away from the floor up.
          u.uReveal.value.set(-0.2 + t * 2.9, 0, -1);
          spin = reduced ? 0 : t * t * 0.7;
          solid = 1 - t;
        } else {
          if (shown !== wanted) {
            show(wanted);
            pulse = 0;
          }
          const t = Math.min(1, (swap - LEAVE) / ARRIVE);
          u.uReveal.value.set(t >= 1 ? 9 : -0.2 + smooth(0, 0.85, t) * 2.9, 0, 1);
          spin = reduced ? 0 : -0.9 * (1 - t) ** 3;
          solid = smooth(0, 0.5, t);
          drop = reduced ? 0 : 0.22 * (1 - smooth(0, 0.7, t)) - 0.07 * Math.sin(smooth(0.7, 1, t) * Math.PI);
          if (t >= 1) swap = -1;
        }
      }
      deckUniforms.uSolid.value = solid;
      pulse = Math.min(1, pulse + dt / 0.9);
      deckUniforms.uPulse.value = pulse >= 1 ? 0 : pulse;

      const hover = shown === 3 ? 0.14 + Math.sin(clock * 1.7) * 0.05 : 0;
      turntable.rotation.y = 2.72 + Math.sin(clock * 0.28) * 0.34 + spin;
      deckUniforms.uYaw.value = turntable.rotation.y;
      turntable.position.y = 0;
      const hum = reduced ? 0 : Math.sin(time * 34) * 0.0016;
      u.uSway.value.makeRotationFromEuler(tilt.set(Math.sin(clock * 0.9) * 0.006, 0, Math.sin(clock * 0.7) * 0.008));
      u.uSway.value.setPosition(0, Math.max(0, drop) + hover + hum, 0);
      const look = Math.sin(clock * 0.43);
      u.uDrive.value.set(0, look * Math.abs(look) * 0.42, clock * 1.3, 0);
      const settled = swap < 0 ? 1 : 0;
      u.uGlow.value.set(1.15 + 0.1 * Math.sin(clock * 5), 0, 0, -9);

      for (const [i, arm] of arms.entries()) {
        const t = clock * 0.5 + arm.phase,
          busy = 1 - settled;
        arm.lower.rotation.set(0.2 + Math.sin(t) * 0.1 - busy * 0.18, arm.yaw + Math.sin(t * 0.63) * 0.22, 0);
        arm.elbow.rotation.set(1.15 + Math.sin(t * 1.31 + i) * 0.24 - busy * 0.5, 0, 0);
      }
      // The flames program reads body matrices by model index.
      turntable.updateMatrixWorld(true);
      for (let m = 0; m < MODEL_COUNT; m++) {
        const on = m === shown && swap < 0;
        flames.uniforms.uPower.value[m].set(0, on ? 0.75 : 0, 1, reduced ? 0 : 1);
        if (on) {
          flames.uniforms.uBody.value[m].multiplyMatrices(turntable.matrixWorld, u.uSway.value);
          flames.uniforms.uTint.value[m].copy(u.uTeam.value);
        }
      }
    },
    dispose() {
      for (const h of heroes) {
        h?.body.dispose();
        h?.glass?.dispose();
      }
      blank.dispose();
      for (const m of [paint, paintLow, pane, paneLow, padMaterial, padLow]) m.dispose();
    },
  };
}
const tilt = new T.Euler();
