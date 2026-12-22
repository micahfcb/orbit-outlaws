import * as T from "three";
import { THEMES } from "../../art/themes";
import type { Arena } from "../../sim/types";
import { SKIES } from "../skies";
import { ATLAS, VIEW } from "./atlas";
import { SIEVE, VERTEX_HEAD, type CarUniforms } from "./material";
import { SLOT } from "./slots";

/**
 * The car of the low tier. It has its own small program: light is worked out per vertex, and a pixel
 * costs one texture read, a painted studio reflection and the film curve. No PBR, no sky map.
 */

/**
 * Where each corner reads the livery. The livery is projected from above and from the side, and the
 * choice is made here per triangle, so the pixel shader needs one plain read. Corners shared by both
 * kinds of triangle are split. The richer programs ignore the extra attribute.
 */
export function createLiteGeometry(source: T.BufferGeometry) {
  if (source.getAttribute("aArt")) return source;
  const position = source.getAttribute("position"),
    normal = source.getAttribute("normal"),
    uv = source.getAttribute("uv"),
    tag = source.getAttribute("aTag"),
    index = source.getIndex()!;
  const topShare = VIEW.width / VIEW.length;
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const from: number[] = [],
    art: number[] = [],
    out = new Uint32Array(index.count),
    /** Per corner and kind of triangle: its new number plus one. */
    seen = new Uint32Array(position.count * 2);
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const slot = tag.getX(corners[0]);
    const lies = slot === SLOT.decal || slot === SLOT.target;
    let nx = 0, ny = 0, nz = 0;
    for (const v of corners) {
      nx += normal.getX(v);
      ny += normal.getY(v);
      nz += normal.getZ(v);
    }
    const flank = Math.abs(nx) > Math.max(Math.abs(ny), Math.abs(nz)) * 1.05;
    corners.forEach((v, k) => {
      const key = v * 2 + (flank ? 1 : 0);
      let at = seen[key] - 1;
      if (at < 0) {
        at = from.length;
        seen[key] = at + 1;
        from.push(v);
        const along = clamp(position.getZ(v) / VIEW.length + 0.5, 0.004, 0.996);
        if (lies) art.push(uv.getX(v), uv.getY(v));
        else if (flank)
          art.push(along, clamp(1 - (position.getY(v) / VIEW.height) * (1 - topShare), topShare + 0.004, 0.996));
        else art.push(along, clamp(position.getX(v) / VIEW.length + 0.5 * topShare, 0.004, topShare - 0.004));
      }
      out[t + k] = at;
    });
  }
  const g = new T.BufferGeometry();
  const count = from.length;
  const places = new Float32Array(count * 3),
    normals = new Int8Array(count * 4),
    tags = new Uint8Array(count * 4),
    arts = new Uint16Array(count * 2),
    uvs = new Uint16Array(count * 2);
  from.forEach((v, i) => {
    places.set([position.getX(v), position.getY(v), position.getZ(v)], i * 3);
    normals.set([normal.getX(v) * 127, normal.getY(v) * 127, normal.getZ(v) * 127], i * 4);
    tags.set([tag.getX(v), tag.getY(v), tag.getZ(v), tag.getW(v)], i * 4);
    arts.set([art[i * 2] * 65535, art[i * 2 + 1] * 65535], i * 2);
    uvs.set([uv.getX(v) * 65535, uv.getY(v) * 65535], i * 2);
  });
  g.setAttribute("position", new T.BufferAttribute(places, 3));
  g.setAttribute("normal", new T.BufferAttribute(normals, 4, true));
  g.setAttribute("aTag", new T.BufferAttribute(tags, 4));
  g.setAttribute("uv", new T.BufferAttribute(uvs, 2, true));
  g.setAttribute("aArt", new T.BufferAttribute(arts, 2, true));
  g.setIndex(new T.BufferAttribute(count > 65535 ? out : new Uint16Array(out), 1));
  g.boundingSphere = source.boundingSphere?.clone() ?? null;
  g.boundingBox = source.boundingBox?.clone() ?? null;
  source.dispose();
  return g;
}

/** Light of the place, shared by all cars. Set once per arena. */
export function createLiteLight() {
  return {
    uKey: { value: new T.Color() },
    uAbove: { value: new T.Color() },
    uUnder: { value: new T.Color() },
    uCounter: { value: new T.Color() },
    uCounterDir: { value: new T.Vector3(0, 0.4, 1) },
    uHorizon: { value: new T.Color() },
  };
}
export type LiteLight = ReturnType<typeof createLiteLight>;
export function lightLite(l: LiteLight, arena: Arena, sun: T.Vector3) {
  const look = SKIES[arena];
  const white = new T.Color(0.8, 0.9, 1);
  l.uKey.value.setHex(look.sun.color).lerp(white, 0.35).multiplyScalar(look.sun.intensity * 0.23);
  l.uAbove.value.setHex(look.second).lerp(new T.Color(look.cloud), 0.5).lerp(white, 0.6).multiplyScalar(0.62);
  l.uUnder.value.set(THEMES[arena].rim).lerp(new T.Color(look.cloud), 0.4).multiplyScalar(0.34);
  l.uCounter.value.setHex(look.rim.color).multiplyScalar(look.rim.intensity * 0.16);
  l.uCounterDir.value.set(-sun.x, 0.35, -sun.z).normalize();
  l.uHorizon.value.setHex(look.hot).lerp(new T.Color(look.second), 0.4);
}

/** The garage: studio light with a hint of the arena, from the engine's key light. */
export function lightGarage(l: LiteLight, arena: Arena, sun: T.Vector3) {
  const look = SKIES[arena];
  const white = new T.Color(0.86, 0.94, 1);
  l.uKey.value.setHex(look.sun.color).lerp(white, 0.6).multiplyScalar(0.72);
  l.uAbove.value.setHex(look.second).lerp(white, 0.75).multiplyScalar(0.34);
  l.uUnder.value.setHex(look.cloud).multiplyScalar(0.2);
  l.uCounter.value.setHex(look.rim.color).multiplyScalar(0.55);
  l.uCounterDir.value.set(-sun.x, 0.3, -sun.z).normalize();
  l.uHorizon.value.setHex(look.hot).lerp(new T.Color(look.second), 0.4);
}

const VERTEX = /* glsl */ `
${VERTEX_HEAD}
attribute vec2 aArt;
uniform vec4 uSlotProp[16];
uniform vec3 uSlotColor[16];
uniform vec3 uSun, uKey, uAbove, uUnder, uCounter, uCounterDir, uTeam;
uniform float uFill, uNeon;
varying vec2 vArt;
varying vec4 vPaint; // colour, then 1 for painted panels or minus the share of bare metal
varying vec4 vLight; // light, strength of the lacquer
varying vec4 vWhat;  // sticker kind, glow, height, occlusion
varying vec3 vN, vV;
void main() {
  vec3 p = position, n = normal;
  carWarp(p, n);
  int slot = int(aTag.x + 0.5);
  float ao = aTag.w / 255.0;
  vec4 prop = uSlotProp[slot];
  vec4 world = modelMatrix * vec4(p, 1.0);
  n = normalize(mat3(modelMatrix) * n + vec3(0.0, 1e-4, 0.0));
  vN = n; vV = cameraPosition - world.xyz;
  float glow = prop.w * (slot == ${SLOT.engine} || slot == ${SLOT.hot} ? uGlow.x : slot == ${SLOT.target} ? 0.3 + 1.5 * uGlow.z : 1.0);
  float kind = slot == ${SLOT.decal} ? 1.0 : slot == ${SLOT.target} ? 2.0 : 0.0;
  vArt = aArt;
  if (kind < 0.5) vArt = (vArt + uIdentity.xy) * vec2(${(ATLAS.tile / ATLAS.width).toFixed(6)}, ${(ATLAS.tile / ATLAS.height).toFixed(6)});
  else if (kind < 1.5) {
    // Sticker 0 is replaced by this car's number, the friend emblem by the rival one.
    if (aArt.x < 0.0625) vArt.x += uIdentity.z * 0.0625;
    else if (aArt.x > 0.5625 && aArt.x < 0.625) vArt.x += uIdentity.w * 0.0625;
  } else if (uTargetFace < 0.5) { vArt.x += 0.0625; kind = 3.0; glow = 1.1 * (1.0 - 0.8 * uHealth.y); }
  float up = 0.5 + 0.5 * n.y;
  vec3 light = mix(uUnder, uAbove, up) + vec3(0.86, 0.95, 1.08) * uFill * (0.35 + 0.65 * up);
  float key = max(dot(n, uSun), 0.0), back = max(dot(n, uCounterDir), 0.0);
  light = light * ao + (uKey * key + uCounter * back) * mix(0.45, 1.0, ao);
  // Underglow of the car's own neon.
  light += uTeam * smoothstep(0.75, 0.08, p.y) * clamp(0.55 - n.y, 0.0, 1.0) * 0.5 * uNeon * (1.0 - 0.75 * uHealth.y);
  vPaint = vec4(uSlotColor[slot], slot < 2 ? 1.0 : prop.y > 0.5 ? -prop.y : 0.0);
  vLight = vec4(light, prop.z * ao);
  vWhat = vec4(kind, glow, p.y, ao);
  gl_Position = projectionMatrix * viewMatrix * world;
  if (kind > 0.5 && kind < 1.5) gl_Position.z -= 0.00025 * gl_Position.w;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uSlotColor[16];
uniform vec3 uPearl, uTeam, uHorizon, uAbove;
uniform vec4 uHealth, uGlow;
uniform float uTime, uFall, uSeamLight, uNeon, uVeil;
uniform vec3 uReveal;
varying vec2 vArt;
varying vec4 vPaint;
varying vec4 vLight;
varying vec4 vWhat;
varying vec3 vN, vV;
void main() {
  vec3 n = normalize(vN), v = normalize(vV);
  float facing = clamp(dot(n, v), 0.0, 1.0), edge = 1.0 - facing;
  #ifdef CAR_GHOST
    float scan = smoothstep(0.75, 1.0, sin(vWhat.z * 34.0 - uTime * 5.0));
    vec3 c = mix(vec3(0.42, 0.30, 1.0), vec3(0.62, 0.92, 1.0), edge) * (0.22 + 1.9 * edge * edge + 0.35 * scan);
    gl_FragColor = vec4(c, 0.10 + 0.75 * edge * edge + 0.10 * scan);
  #else
    #ifdef CAR_CUT
      ${SIEVE}
    #endif
    vec4 art = texture2D(uAtlas, vArt);
    float worn = uHealth.x, wreck = uHealth.y, glow = vWhat.y, coat = vLight.a, paint = max(vPaint.a, 0.0), metal = max(-vPaint.a, 0.0);
    vec3 color = vPaint.rgb, extra = vec3(0.0);
    #ifdef CAR_REVEAL
      // Garage swap: the car is scanned in from the floor up.
      float d = (vWhat.z - uReveal.x) * uReveal.z;
      if (d > 0.0) discard;
      extra = mix(uTeam, vec3(1.0), 0.5) * 6.0 * smoothstep(-0.22, 0.0, d) * step(uReveal.x, 8.0);
    #endif
    #ifdef CAR_GLASS
      float web = abs(fract(art.a * 7.0) - 0.5);
      float crack = smoothstep(0.09, 0.02, web) * smoothstep(0.35, 0.55, worn);
      color = mix(vec3(0.02, 0.07, 0.12), vec3(0.85, 0.95, 1.0), crack);
      glow = 0.0; coat = 1.3;
    #else
      // Soft thresholds: the mask is a little blurred in a far tile.
      vec3 ink = smoothstep(vec3(0.36), vec3(0.64), art.rgb);
      if (vWhat.x < 0.5) {
        float seam = paint * smoothstep(0.22, 0.62, art.g);
        color = mix(color, uSlotColor[${SLOT.accent}], ink.r * paint);
        color = mix(color, vec3(0.93, 0.96, 1.0), ink.b * paint) * (1.0 - 0.8 * seam);
        extra += uPearl * seam * uSeamLight * (1.0 - wreck);
      } else if (vWhat.x < 1.5) {
        #ifdef CAR_CUT
          if (ink.b + ink.r < 0.5) discard;
        #endif
        color = mix(vec3(0.02, 0.035, 0.09), color, ink.b);
        glow *= ink.b;
      } else if (vWhat.x < 2.5) {
        // Bullseye: bright rings over hot rings. It breathes when it calls for a hit.
        float on = step(0.4, ink.b + ink.r);
        color = mix(vec3(0.02, 0.03, 0.06), mix(vec3(0.9, 0.03, 0.08), vec3(1.0, 0.62, 0.04), ink.b) * (1.0 - 0.88 * wreck), on);
        glow *= on * (0.75 + 0.25 * sin(uTime * 9.0) * uGlow.z);
      } else {
        color = mix(vec3(0.02, 0.03, 0.06), uSlotColor[${SLOT.band}], ink.b);
        glow *= ink.b;
      }
      if (worn + wreck > 0.001) {
        float grain = vWhat.x > 0.5 ? 0.35 : art.a;
        float bare = smoothstep(0.76 - worn * 0.31, 0.84 - worn * 0.31, grain) * paint;
        color = mix(color, vec3(0.30, 0.32, 0.36), bare * 0.8);
        float soot = clamp(smoothstep(0.25, 0.7, grain + worn * 0.2) * worn * 0.45 + wreck * (0.72 + 0.25 * grain), 0.0, 0.95);
        color = mix(color, vec3(0.028, 0.026, 0.032), soot * (0.45 + 0.55 * paint));
        coat *= 1.0 - max(soot, bare * 0.6);
        glow *= 1.0 - 0.72 * wreck;
        extra += vec3(1.0, 0.24, 0.04) * smoothstep(0.024, 0.0, abs(grain - 0.5)) * paint * wreck * (1.4 + sin(uTime * 3.0 + vWhat.z * 4.0));
      }
      if (uHealth.w > 0.001) {
        float ice = smoothstep(1.02 - uHealth.w, 1.12 - uHealth.w, art.a * 0.5 + 0.5 + 0.12 * n.y);
        color = mix(color, vec3(0.60, 0.84, 1.0), ice * 0.5);
        glow *= 1.0 - 0.6 * ice;
        extra += vec3(0.05, 0.16, 0.26) * ice;
      }
    #endif
    // Painted studio: a bright strip, a soft dome and a warm horizon roll over the curves.
    float ry = 2.0 * facing * n.y - v.y;
    float edge2 = edge * edge, fresnel = 0.13 + 0.95 * edge2 * edge2;
    float strip = smoothstep(0.42, 0.56, ry) * (1.0 - smoothstep(0.80, 0.92, ry));
    float line = max(0.0, 1.0 - abs(ry - 0.04) * 4.0);
    vec3 mirror = vec3(0.75, 0.88, 1.0) * (strip * 0.9 + 0.12) + uHorizon * line * line * 0.9;
    vec3 light = color * vLight.rgb * (1.0 - 0.9 * min(glow, 1.0)) + color * glow + extra;
    light += mirror * coat * fresnel;
    // Bare metal shows the studio instead of its own light: dark ground, bright sky, the strip.
    float sky = smoothstep(-0.25, 0.35, ry);
    light = mix(light, color * (vLight.rgb * 0.22 + mix(vec3(0.03, 0.04, 0.09), uAbove * (0.75 - 0.45 * ry), sky) + mirror * (0.9 + edge)), metal);
    // Pearl and the team-coloured rim.
    float rim = edge2 * edge * vWhat.w;
    light += (uPearl * 0.5 * paint + uTeam * 0.8 * uNeon * smoothstep(-0.6, 0.5, n.y)) * rim * (1.0 - 0.75 * wreck);
    // Impact flash, the green repair sweep, and the heat of a fall.
    light = mix(light, vec3(1.0, 0.80, 0.45) * (0.55 + 1.5 * edge), uHealth.z * (0.45 + 0.55 * edge));
    light += vec3(0.19, 1.6, 0.72) * max(0.0, 1.0 - abs(vWhat.z - uGlow.w) * 3.5);
    light = mix(light, vec3(2.4, 0.5, 0.06) * (0.3 + 1.2 * edge), uFall);
    #ifdef CAR_GLASS
      gl_FragColor = vec4(light, clamp(0.24 + 0.6 * crack + edge2 * 0.55 + dot(light, vec3(0.2)), 0.0, 0.95));
    #else
      gl_FragColor = vec4(light, 1.0);
    #endif
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createLiteMaterial(uniforms: CarUniforms, light: LiteLight, kind: "body" | "glass" | "ghost" | "hero") {
  return new T.ShaderMaterial({
    name: `car-low-${kind}`,
    defines: {
      ...(kind === "body" || kind === "hero" ? { CAR_CUT: "" } : { [`CAR_${kind.toUpperCase()}`]: "" }),
      ...(kind === "hero" ? { CAR_REVEAL: "" } : {}),
    },
    uniforms: { ...uniforms, ...light },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: kind === "glass" || kind === "ghost",
    depthWrite: kind !== "glass",
    side: kind === "glass" ? T.DoubleSide : T.FrontSide,
  });
}

/** Metres from the middle of a car to its nearest point, seen from any side. */
const REACH = 2.6;
/**
 * The followed car where something covers it: a flat shape in its team colour with a bright outline.
 * It is drawn after the stage and the cars, and only where something is nearer than the whole car, so
 * the car never covers itself.
 */
export function createSeenMaterial(uniforms: CarUniforms) {
  return new T.ShaderMaterial({
    name: "car-seen",
    uniforms,
    vertexShader: /* glsl */ `
      ${VERTEX_HEAD}
      varying vec3 vN, vV;
      void main() {
        vec3 p = position, n = normal;
        carWarp(p, n);
        vec4 world = modelMatrix * vec4(p, 1.0), v = viewMatrix * world;
        vN = mat3(modelMatrix) * n; vV = cameraPosition - world.xyz;
        gl_Position = projectionMatrix * v;
        float near = (viewMatrix * modelMatrix * vec4(0.0, 0.6, 0.0, 1.0)).z + ${REACH};
        vec4 front = projectionMatrix * vec4(0.0, 0.0, min(near, -0.6), 1.0);
        gl_Position.z = front.z / front.w * gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTeam;
      varying vec3 vN, vV;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(uTeam * 0.5 + (uTeam * 0.9 + 0.35) * smoothstep(0.45, 0.8, edge), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthFunc: T.GreaterDepth,
    depthWrite: false,
  });
}
