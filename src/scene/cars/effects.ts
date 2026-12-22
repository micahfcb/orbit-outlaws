import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CAR_COUNT } from "../contract";
import type { SharedUniforms } from "../contract";
import { TERRAIN, terrain } from "../terrain";
import type { V3 } from "./kit";
import { MODELS } from "./models";
import type { CarMotion } from "./motion";

const OUT = "#include <tonemapping_fragment>\n#include <colorspace_fragment>";
/** rgb adds light, alpha covers. One blend mode serves glows and solids alike. */
const LIGHT: T.ShaderMaterialParameters = {
  transparent: true,
  depthWrite: false,
  blending: T.CustomBlending,
  blendEquation: T.AddEquation,
  blendSrc: T.OneFactor,
  blendDst: T.OneMinusSrcAlphaFactor,
  premultipliedAlpha: true,
};
const dynamic = (size: number, count: number) => {
  const a = new T.InstancedBufferAttribute(new Float32Array(size * count), size);
  a.setUsage(T.DynamicDrawUsage);
  return a;
};
function instanced(source: T.BufferGeometry, count: number) {
  const g = new T.InstancedBufferGeometry();
  g.index = source.index;
  for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, a);
  g.instanceCount = count;
  return g;
}
function mesh(g: T.BufferGeometry, m: T.Material, order: number) {
  const o = new T.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = order;
  return o;
}

/** Engine flames of all cars in one draw. Quiet cones while cruising, long blue-white spears on turbo. */
export function createFlames(shared: SharedUniforms) {
  const layer = (index: number, around: number, along: number) => {
    const g = new T.CylinderGeometry(1, 1, 1, around, along, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    const n = g.attributes.position.count;
    g.setAttribute("aLayer", new T.BufferAttribute(new Float32Array(n).fill(index), 1));
    g.deleteAttribute("uv");
    return g;
  };
  const source = mergeGeometries([layer(0, 8, 7), layer(1, 7, 4)])!;
  const list = MODELS.flatMap((m, model) => m.jets.map((j) => ({ ...j, model })));
  const g = instanced(source, list.length);
  g.setAttribute("iJet", new T.InstancedBufferAttribute(new Float32Array(list.flatMap((j) => [j.x, j.y, j.z, j.r])), 4));
  const model = new T.InstancedBufferAttribute(new Float32Array(list.map((j) => j.model)), 1);
  g.setAttribute("iModel", model);
  // Indexed by model, because the jets belong to the model.
  const uniforms = {
    uTime: shared.uTime,
    uBody: { value: Array.from({ length: CAR_COUNT }, () => new T.Matrix4()) },
    uPower: { value: Array.from({ length: CAR_COUNT }, () => new T.Vector4()) },
    uTint: { value: Array.from({ length: CAR_COUNT }, () => new T.Color()) },
  };
  const material = new T.ShaderMaterial({
    ...LIGHT,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aLayer, iModel;
      attribute vec4 iJet;
      uniform mat4 uBody[${CAR_COUNT}];
      uniform vec4 uPower[${CAR_COUNT}];
      uniform vec3 uTint[${CAR_COUNT}];
      uniform float uTime;
      varying vec3 vN, vV;
      varying vec3 vTint;
      varying vec4 vF; // along, layer, boost, strength
      void main() {
        int m = int(iModel + 0.5);
        vec4 power = uPower[m];
        float t = position.z, boost = power.x;
        float flicker = 1.0 + power.w * (0.07 * sin(uTime * 41.0 + iJet.x * 9.0 + iModel) + 0.05 * sin(uTime * 67.0 + iModel * 3.0));
        float len = mix(1.35, 3.7, boost) * flicker * (aLayer > 0.5 ? 0.62 : 1.0) * (0.55 + iJet.w * 1.5) * power.y;
        // A bell that opens a little, then closes to a point. Turbo adds pressure rings.
        float swell = mix(0.82, 1.18, smoothstep(0.0, 0.25, t)) * pow(max(0.0, 1.0 - t), mix(0.62, 0.5, boost));
        swell *= 1.0 + boost * 0.10 * sin(t * 26.0 - uTime * 30.0 * power.w) * (1.0 - t);
        float r = iJet.w * (aLayer > 0.5 ? 0.5 : 0.98) * swell * mix(1.0, 1.35, boost) * step(0.001, power.y);
        vec3 p = vec3(iJet.x + position.x * r, iJet.y + position.y * r, iJet.z - 0.06 + t * len);
        mat4 body = uBody[m];
        vec4 world = body * vec4(p, 1.0);
        vN = normalize(mat3(body) * vec3(position.xy, 0.12));
        vV = normalize(cameraPosition - world.xyz);
        vTint = uTint[m];
        vF = vec4(t, aLayer, boost, power.z);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vV, vTint;
      varying vec4 vF;
      void main() {
        float face = abs(dot(normalize(vN), normalize(vV)));
        // Edge smoothing can push a varying just past its range, and pow() of a negative is undefined.
        float t = clamp(vF.x, 0.0, 1.0);
        vec3 hot = mix(vec3(1.0, 0.95, 0.85), vec3(0.78, 0.92, 1.0), vF.z);
        vec3 tint = mix(vTint, mix(vTint, vec3(0.16, 0.42, 1.0), 0.72), vF.z);
        vec3 color; float a;
        if (vF.y > 0.5) {
          a = smoothstep(0.1, 0.8, face) * (1.0 - t) ;
          color = mix(hot, tint, 0.25 + t * 0.75) * mix(3.4, 4.6, vF.z);
          a *= 1.0 + vF.z * 0.35 * sin(t * 30.0);
        } else {
          a = smoothstep(0.05, 0.95, face) * pow(1.0 - t, 1.4) * 0.75;
          color = tint * mix(2.6, 3.0, vF.z);
        }
        a *= smoothstep(0.0, 0.05, t + 0.02) * vF.w;
        gl_FragColor = vec4(color * a, a * 0.12);
        ${OUT}
      }`,
    side: T.DoubleSide,
  });
  const object = mesh(g, material, 12);
  return { object, uniforms };
}

/** Light rings on the floor. The shape tells the side: circles for friends, spikes for rivals. */
export function createRings(shared: SharedUniforms) {
  // Fine enough to follow a hill.
  const g = instanced(new T.PlaneGeometry(2, 2, 6, 6).rotateX(-Math.PI / 2), CAR_COUNT);
  const place = dynamic(4, CAR_COUNT),
    look = dynamic(4, CAR_COUNT),
    tint = dynamic(3, CAR_COUNT);
  g.setAttribute("iPlace", place);
  g.setAttribute("iLook", look);
  g.setAttribute("iTint", tint);
  const material = new T.ShaderMaterial({
    ...LIGHT,
    uniforms: { uTime: shared.uTime, ...terrain.uniforms },
    vertexShader: /* glsl */ `
      ${TERRAIN}
      attribute vec4 iPlace, iLook;
      attribute vec3 iTint;
      varying vec2 vQ;
      varying vec4 vLook;
      varying vec3 vTint;
      void main() {
        float s = sin(iPlace.z), c = cos(iPlace.z);
        vQ = position.xz * 2.75;
        vec2 q = vQ * iPlace.w;
        vLook = iLook; vTint = iTint;
        vec2 at = iPlace.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c);
        // It lies on the floor, and past a ledge it stays level instead of hanging down.
        float home = terrain(iPlace.xy).x, h = clamp(terrain(at).x, home - 0.95, home + 0.95);
        gl_Position = projectionMatrix * viewMatrix * vec4(at.x, h + 0.045, at.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vQ;
      varying vec4 vLook; // rival, own, strength, wreck
      varying vec3 vTint;
      float line(float d, float w) { float f = fwidth(d) + 0.012; return 1.0 - smoothstep(w, w + f, abs(d)); }
      void main() {
        float r = length(vQ), a = atan(vQ.x, -vQ.y);
        float turn = a + uTime * 0.5 * (1.0 - vLook.w);
        float glow = 0.0, core = 0.0;
        if (vLook.x > 0.5) {
          // Rival: a ring of thorns.
          float teeth = abs(fract(turn * 1.2732395) - 0.5) * 2.0;
          float edge = 1.86 + 0.42 * max(0.0, teeth * 1.9 - 0.9);
          core = line(r - edge, 0.016) * 0.8 + step(1.86, r) * step(r, edge) * 0.3;
          glow = exp(-abs(r - 1.92) * 8.0) * 0.1;
        } else {
          core = line(r - 1.98, 0.016) * mix(0.62, 0.95, vLook.y);
          glow = exp(-abs(r - 1.98) * 8.0) * 0.1;
          if (vLook.y > 0.5) {
            // The child's own car: a second broken ring and an arrow in front.
            core += line(r - 2.14, 0.012) * step(0.45, fract(turn * 0.95493)) * 0.7;
            vec2 p = vec2(abs(vQ.x), -vQ.y - 2.32);
            core += line(p.y + p.x * 0.62 - 0.12, 0.045) * step(p.x, 0.36);
          }
        }
        core *= mix(1.0, step(0.45, fract(a * 2.2282)) * 0.6, vLook.w);
        float k = (core + glow) * vLook.z;
        if (k < 0.004) discard;
        vec3 color = mix(vTint, vec3(1.0), core * 0.16 * vLook.y);
        gl_FragColor = vec4(color * k * 0.95, min(1.0, core * vLook.z) * 0.5);
        ${OUT}
      }`,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  return { object: mesh(g, material, 3), place, look, tint };
}

/** Flat signs that face the camera: the marker above the followed car and the lock-on over a rival's rear. */
export function createSigns(shared: SharedUniforms) {
  const g = instanced(new T.PlaneGeometry(2, 2), 2);
  const place = dynamic(4, 2),
    look = dynamic(4, 2);
  g.setAttribute("iPlace", place);
  g.setAttribute("iLook", look);
  const material = new T.ShaderMaterial({
    ...LIGHT,
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */ `
      attribute vec4 iPlace, iLook;
      varying vec2 vQ;
      varying vec4 vLook;
      void main() {
        vQ = position.xy; vLook = iLook;
        vec4 v = viewMatrix * vec4(iPlace.xyz, 1.0);
        // Never larger than a fifth of the view, so it cannot blind the driver's seat.
        float size = min(iPlace.w, -v.z * 0.2);
        // Pull the sign a little towards the camera, so the car behind it cannot cut it.
        v.xyz *= 1.0 - 0.9 / length(v.xyz);
        v.xy += position.xy * size;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vQ;
      varying vec4 vLook; // kind, strength, spare, spare
      void main() {
        float s = vLook.y, k = 0.0; vec3 color; float cover = 0.0;
        if (vLook.x < 0.5) {
          // A soft arrowhead.
          vec2 p = vec2(abs(vQ.x), vQ.y);
          float d = max(p.x * 0.80 - p.y * 0.60 - 0.36, p.y - 0.62 + p.x * -0.32);
          float f = fwidth(d);
          float body = 1.0 - smoothstep(-f, f, d), edge = 1.0 - smoothstep(-f, f, abs(d + 0.07) - 0.07);
          color = mix(vec3(0.95, 0.99, 1.0), vec3(0.10, 0.78, 1.0), edge);
          k = body * s; cover = body * s;
          color *= 1.15;
        } else {
          // Four brackets close in and turn from amber to white-hot.
          float a = (1.0 - s) * 1.4 + 0.7853982;
          vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * vQ;
          float r = length(q), ring = mix(0.86, 0.60, s);
          float f = fwidth(r) + 0.004;
          float gate = smoothstep(0.62, 0.68, abs(cos(atan(q.y, q.x) * 2.0)));
          k = (1.0 - smoothstep(0.036, 0.036 + f, abs(r - ring))) * gate;
          vec2 t = abs(q); float arrow = max(max(t.x, t.y) - ring - 0.02, 0.0);
          float tip = min(t.x, t.y) * 1.3 + max(t.x, t.y) - ring + 0.05;
          k += (1.0 - smoothstep(-f, f, abs(tip + 0.06) - 0.05)) * step(max(t.x, t.y), ring - 0.08) * step(ring - 0.34, max(t.x, t.y)) * step(min(t.x, t.y), 0.14);
          float halo = exp(-abs(r - ring) * 9.0) * 0.4;
          color = mix(vec3(1.0, 0.55, 0.04), vec3(1.0, 0.86, 0.35), s * s) * (1.0 + 0.5 * s);
          k = (min(k, 1.0) + halo * 0.4) * smoothstep(0.05, 0.45, s);
          cover = 0.25 * min(k, 1.0);
        }
        if (k < 0.004) discard;
        gl_FragColor = vec4(color * k, cover);
        ${OUT}
      }`,
  });
  return { object: mesh(g, material, 14), place, look };
}

/** Barycentric corners, so a shader can draw the edges and cells of a mesh. */
function corners(g: T.BufferGeometry) {
  const flat = g.index ? g.toNonIndexed() : g;
  const n = flat.attributes.position.count,
    bary = new Float32Array(n * 3),
    cell = new Float32Array(n * 3),
    p = flat.attributes.position;
  const hash = (i: number) => {
    const v = Math.sin(Math.round(p.getX(i) * 50) * 12.9 + Math.round(p.getY(i) * 50) * 78.2 + Math.round(p.getZ(i) * 50) * 37.7 + 1) * 43758.5;
    return v - Math.floor(v);
  };
  for (let i = 0; i < n; i++) {
    bary[i * 3 + (i % 3)] = 1;
    const t = i - (i % 3);
    for (let k = 0; k < 3; k++) cell[i * 3 + k] = hash(t + k);
  }
  flat.setAttribute("aBary", new T.BufferAttribute(bary, 3));
  flat.setAttribute("aCell", new T.BufferAttribute(cell, 3));
  flat.deleteAttribute("uv");
  return flat;
}
type Wrapped = { object: T.Mesh; geometry: T.InstancedBufferGeometry; place: T.InstancedBufferAttribute; look: T.InstancedBufferAttribute; tint: T.InstancedBufferAttribute };
function wrapped(source: T.BufferGeometry, material: T.Material, order: number): Wrapped {
  const g = instanced(source, 1);
  const place = dynamic(4, CAR_COUNT),
    look = dynamic(4, CAR_COUNT),
    tint = dynamic(4, CAR_COUNT);
  g.setAttribute("iPlace", place);
  g.setAttribute("iLook", look);
  g.setAttribute("iTint", tint);
  return { object: mesh(g, material, order), geometry: g, place, look, tint };
}
const WRAP_VERTEX = /* glsl */ `
  attribute vec4 iPlace, iLook, iTint; // iLook.w = what is left of it, iTint.w = 1 for a rival
  vec3 settle(vec3 p) { float s = sin(iPlace.w), c = cos(iPlace.w); return vec3(iPlace.x + p.x * c - p.z * s, iPlace.y + p.y, iPlace.z + p.x * s + p.z * c); }
  vec3 heading(vec3 n) { float s = sin(iPlace.w), c = cos(iPlace.w); return vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c); }
`;

/** Marks corners of a ball that stand well apart. A rival's shield grows a thorn from each. */
function thorns(g: T.BufferGeometry, apart: number) {
  const p = g.attributes.position,
    at = new T.Vector3(),
    chosen: T.Vector3[] = [],
    marks = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i);
    let near = 9;
    for (const c of chosen) near = Math.min(near, c.distanceTo(at));
    if (near > apart) chosen.push(at.clone());
    if (near < 0.001 || near > apart) marks[i] = 1;
  }
  g.setAttribute("aThorn", new T.BufferAttribute(marks, 1));
  return g;
}

/**
 * Shield: a living bubble of hexagons in the colour of its team. It ripples where a rival bounces off.
 * A friend has a smooth one, a rival one with thorns, so the shape says it too.
 */
export function createShields(shared: SharedUniforms) {
  const source = thorns(corners(new T.IcosahedronGeometry(1, 5)), 0.42);
  const material = new T.ShaderMaterial({
    ...LIGHT,
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */ `
      ${WRAP_VERTEX}
      attribute vec3 aBary, aCell;
      attribute float aThorn;
      varying vec3 vBary, vCell, vN, vV, vP, vTint;
      varying vec4 vLook;
      varying float vThorn, vFoe;
      void main() {
        vThorn = aThorn * iTint.w; vFoe = iTint.w; vTint = iTint.rgb;
        vBary = aBary; vCell = aCell; vP = position; vLook = iLook;
        float pop = iLook.x * (1.0 + 0.16 * sin(min(iLook.x, 1.0) * 3.14159));
        float wave = 0.05 * sin(vP.y * 9.0 - iLook.y * 26.0) * exp(-iLook.y * 5.0);
        vec3 q = settle(position * vec3(2.02, 1.5, 2.3) * (pop + wave + 0.24 * vThorn * iLook.x) + vec3(0.0, 0.62, 0.0));
        vN = normalize(heading(position / vec3(2.02, 1.5, 2.3)));
        vV = normalize(cameraPosition - q);
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vBary, vCell, vN, vV, vP, vTint;
      varying vec4 vLook; // size, seconds since a block, calm, what is left
      varying float vThorn, vFoe;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float hi = max(vBary.x, max(vBary.y, vBary.z)), lo = min(vBary.x, min(vBary.y, vBary.z)), mid = 1.0 - hi - lo;
        float border = hi - mid, f = fwidth(border);
        float line = 1.0 - smoothstep(0.03, 0.06 + f, border);
        float id = vBary.x == hi ? vCell.x : vBary.y == hi ? vCell.y : vCell.z;
        float twinkle = smoothstep(0.86, 1.0, sin(uTime * 1.3 + id * 40.0));
        float sweep = exp(-abs(vP.y - (fract(uTime * 0.42) * 2.6 - 1.3)) * 7.0);
        float struck = exp(-vLook.y * 5.0);
        float rim = pow(max(edge, 0.0), 2.6);
        float k = rim * 0.95 + line * (0.10 + 0.5 * sweep + 0.35 * rim + struck) + twinkle * 0.16 + 0.025 + struck * 0.35 + vThorn * (0.35 + 0.5 * rim);
        // Gloss from above makes it read as a solid bubble.
        float gloss = smoothstep(0.965, 0.985, dot(reflect(-normalize(vV), normalize(vN)), normalize(vec3(-0.35, 0.9, 0.25))));
        vec3 color = mix(vTint, vec3(1.0), 0.35 * line * sweep + struck * 0.22) * k + vec3(gloss * 0.5);
        // A rival's bubble covers more of what is behind it, so blue ice cannot turn its colour.
        float show = min(1.0, vLook.x) * vLook.w;
        gl_FragColor = vec4(color * show * 1.15, mix(rim * 0.22, min(0.75, 0.16 + k * 0.7), vFoe) * show);
        ${OUT}
      }`,
  });
  return wrapped(source, material, 10);
}

/** Freeze: a jagged block of ice that grew out of the floor. White edges, no movement at all. */
export function createIce(shared: SharedUniforms) {
  // One block of clear ice with cut corners. A shield is a round bubble, so the two never look alike.
  const at: number[] = [],
    bary: number[] = [],
    cell: number[] = [];
  let face = 0;
  /** A flat polygon as a fan. Only its outline carries edge lines. */
  const polygon = (...q: V3[]) => {
    face++;
    for (let i = 1; i < q.length - 1; i++) {
      at.push(...q[0], ...q[i], ...q[i + 1]);
      const last = i === q.length - 2 ? 0 : 1,
        first = i === 1 ? 0 : 1;
      bary.push(1, last, first, 0, 1, first, 0, last, 1);
      for (let k = 0; k < 3; k++) cell.push((face * 0.618) % 1, 0, 0);
    }
  };
  const block = (x: number, z: number, w: number, l: number, h: number, cut: number, turn: number, slant: number) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    const ring = (k: number, y: number, tilt: number) =>
      ([[-w + cut, -l], [w - cut, -l], [w, -l + cut], [w, l - cut], [w - cut, l], [-w + cut, l], [-w, l - cut], [-w, -l + cut]] as const).map(
        ([px, pz]): V3 => [x + (px * c - pz * s) * k, y + tilt * (px * 0.5 + pz) * 0.12, z + (px * s + pz * c) * k]);
    const rows = [ring(1.04, -0.05, 0), ring(1, h * 0.86, slant), ring(0.86, h, slant)];
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < 8; i++) polygon(rows[r][i], rows[r + 1][i], rows[r + 1][(i + 1) % 8], rows[r][(i + 1) % 8]);
    polygon(...rows[2].slice().reverse());
  };
  block(0, 0, 1.62, 2.06, 2.0, 0.42, 0, 0.5);
  block(1.62, 1.75, 0.42, 0.42, 0.82, 0.12, 0.5, -1.2);
  block(-1.72, 1.3, 0.3, 0.34, 0.5, 0.09, 0.9, 1);
  block(-1.6, -1.8, 0.36, 0.38, 0.66, 0.11, 0.3, -1);
  const source = new T.BufferGeometry();
  source.setAttribute("position", new T.Float32BufferAttribute(at, 3));
  source.setAttribute("aBary", new T.Float32BufferAttribute(bary, 3));
  source.setAttribute("aCell", new T.Float32BufferAttribute(cell, 3));
  source.computeVertexNormals();
  const material = new T.ShaderMaterial({
    ...LIGHT,
    uniforms: { uTime: shared.uTime, uSun: shared.uSun, ...terrain.uniforms },
    vertexShader: /* glsl */ `
      ${WRAP_VERTEX}
      ${TERRAIN}
      attribute vec3 aBary, aCell;
      varying vec3 vBary, vN, vV, vP; varying float vCell, vShow;
      void main() {
        vBary = aBary; vCell = aCell.x; vP = position; vShow = min(1.0, iLook.x * 1.4) * iLook.w;
        float grow = iLook.x;
        vec3 q = settle(position * vec3(0.8 + 0.2 * grow, grow, 0.8 + 0.2 * grow));
        // The block grows out of the slope under it.
        q.y += clamp(terrain(q.xz).x - terrain(iPlace.xz).x, -0.7, 0.7);
        vN = heading(normal); vV = normalize(cameraPosition - q);
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSun;
      varying vec3 vBary, vN, vV, vP; varying float vCell, vShow;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        float facing = abs(dot(n, v)), light = max(0.0, dot(n, uSun)) ;
        vec3 w = fwidth(vBary), b = smoothstep(vec3(0.0), w * 1.4 + 0.015, vBary);
        float line = 1.0 - min(b.x, min(b.y, b.z));
        vec3 bounce = reflect(-v, n);
        float glint = pow(max(0.0, dot(bounce, uSun)), 24.0);
        float frost = smoothstep(0.55, -0.05, vP.y) * 0.5;
        float sparkle = step(0.985, fract(sin(dot(floor(vP * 13.0), vec3(12.9, 78.2, 37.7))) * 43758.5 + 0.0)) * (0.5 + 0.5 * sin(uTime * 2.0 + vP.x * 40.0));
        // Trapped cracks and a cold white bloom at the foot and the top edge.
        float vein = smoothstep(0.045, 0.0, abs(sin(vP.x * 2.1 + vP.z * 1.3 + sin(vP.y * 3.0) * 0.7) * 0.5 + 0.18 * sin(vP.z * 5.0))) * 0.3;
        float rime = smoothstep(1.55, 2.0, vP.y) * 0.4;
        vec3 color = mix(vec3(0.03, 0.24, 0.66), vec3(0.30, 0.68, 1.0), light * 0.4 + (1.0 - facing) * 0.5 + vCell * 0.25);
        float a = 0.2 + 0.3 * (1.0 - facing) + frost * 0.7 + line * 0.5 + vein * 0.5 + rime * 0.5;
        a = min(a, 0.92) * vShow;
        color += vec3(0.7, 0.9, 1.0) * (line * 0.55 + glint * 0.9 + sparkle * 0.35 + vein * 0.6 + rime * 0.5);
        gl_FragColor = vec4(color * a, a);
        ${OUT}
      }`,
  });
  return wrapped(source, material, 9);
}

/** Magnet: a big toy horseshoe over the car, with field lines that stream into it. */
export function createMagnets(shared: SharedUniforms) {
  const kind = (g: T.BufferGeometry, fill: (i: number, p: T.BufferAttribute | T.InterleavedBufferAttribute) => [number, number]) => {
    const n = g.attributes.position.count,
      a = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) a.set(fill(i, g.attributes.position), i * 2);
    g.setAttribute("aKind", new T.BufferAttribute(a, 2));
    g.deleteAttribute("uv");
    return g;
  };
  const bend = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8 - 0.5) * Math.PI;
    return new T.Vector3(Math.sin(a) * 0.42, 0.4 + Math.cos(a) * 0.42, 0);
  });
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(-0.42, -0.2, 0), new T.Vector3(-0.42, 0.1, 0), ...bend, new T.Vector3(0.42, 0.1, 0), new T.Vector3(0.42, -0.2, 0),
  ]);
  const shoe = kind(new T.TubeGeometry(curve, 26, 0.165, 9), (i, p) => [0, p.getY(i) < 0.02 ? 1 : 0]);
  const caps = [-1, 1].map((s) => kind(new T.CircleGeometry(0.165, 10).rotateX(Math.PI / 2).translate(s * 0.42, -0.2, 0), () => [0, 1]));
  // Six field ribbons, from the floor around the car up into the poles.
  const ribbons = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + 0.3,
      s = Math.sin(a),
      c = Math.cos(a);
    const path = new T.CatmullRomCurve3([
      new T.Vector3(s * 3.3, -2.5, c * 3.3), new T.Vector3(s * 2.7, -1.2, c * 2.7), new T.Vector3(s * 1.7, -0.45, c * 1.7), new T.Vector3(Math.sign(s) * 0.42, -0.25, 0),
    ]);
    const steps = 14;
    const g = new T.TubeGeometry(path, steps, 0.055, 4);
    return kind(g, (k) => [1, Math.floor(k / 5) / steps]);
  });
  const source = mergeGeometries([shoe, ...caps, ...ribbons])!;
  const material = new T.ShaderMaterial({
    ...LIGHT,
    depthWrite: true,
    uniforms: { uTime: shared.uTime, uColor: { value: new T.Color(0xff2fb4) } },
    vertexShader: /* glsl */ `
      ${WRAP_VERTEX}
      uniform float uTime;
      attribute vec2 aKind;
      varying vec2 vKind; varying vec3 vN, vV; varying float vShow;
      void main() {
        vKind = aKind; vShow = iLook.x;
        vec3 p = position, n = normal;
        if (aKind.x < 0.5) {
          // Face the camera, so the horseshoe always reads as a horseshoe.
          vec2 c = normalize(cameraPosition.xz - iPlace.xz);
          float a = sin(uTime * 2.6) * 0.5 * iLook.z - iPlace.w - atan(c.x, c.y); mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
          p.xz = r * p.xz; n.xz = r * n.xz; p *= 1.2 * iLook.x;
        } else p = mix(vec3(0.0, -0.2, 0.0), p, iLook.x);
        vec3 q = settle(p + vec3(0.0, 2.62 + 0.06 * sin(uTime * 4.0) * iLook.z, 0.0));
        vN = heading(n); vV = normalize(cameraPosition - q);
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor;
      varying vec2 vKind; varying vec3 vN, vV; varying float vShow;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        if (vKind.x < 0.5) {
          vec3 base = mix(uColor * 0.8, vec3(0.93, 0.96, 1.0), step(0.5, vKind.y));
          float light = 0.42 + 0.58 * max(0.0, dot(n, normalize(vec3(-0.4, 0.8, 0.4))));
          float gloss = pow(max(0.0, dot(reflect(-v, n), normalize(vec3(-0.3, 0.9, 0.3)))), 30.0);
          float edge = pow(1.0 - max(0.0, dot(n, v)), 3.0);
          gl_FragColor = vec4(base * light + gloss * 0.9 + uColor * edge * 0.7, 1.0);
        } else {
          float run = fract(vKind.y * 2.2 - uTime * 1.5);
          float dash = smoothstep(0.0, 0.55, run) * smoothstep(1.0, 0.86, run);
          float a = dash * smoothstep(0.0, 0.18, vKind.y) * abs(dot(n, v)) * vShow;
          if (a < 0.02) discard;
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.8, 1.0), dash * 0.45) * a * 1.7, a * 0.3);
        }
        ${OUT}
      }`,
  });
  return wrapped(source, material, 11);
}

/** Writes the cars that show an effect into the first instances and hides the mesh when there are none. */
export function fillWrapped(w: Wrapped, cars: readonly CarMotion[], show: (c: CarMotion) => number, second: (c: CarMotion) => number, calm: number, left: (c: CarMotion) => number = (c) => 1 - c.veil) {
  let n = 0;
  for (const c of cars) {
    const k = show(c);
    if (k < 0.02 || !c.visible) continue;
    w.place.setXYZW(n, c.x, c.y, c.z, c.heading + c.turn);
    const { uTeam, uIdentity } = c.uniforms;
    w.look.setXYZW(n, k, second(c), calm, left(c));
    w.tint.setXYZW(n, uTeam.value.r, uTeam.value.g, uTeam.value.b, uIdentity.value.w);
    n++;
  }
  w.object.visible = n > 0;
  w.geometry.instanceCount = n;
  if (n) w.place.needsUpdate = w.look.needsUpdate = w.tint.needsUpdate = true;
}
