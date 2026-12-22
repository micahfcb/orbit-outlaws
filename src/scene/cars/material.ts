import * as T from "three";
import type { SharedUniforms } from "../contract";
import { ATLAS, VIEW } from "./atlas";
import { PAINT, PART_COUNT, SLOT, SLOT_PROPS, TEAM_CYAN } from "./slots";

/** three.js starts w at 1. Here it often means "how strong". */
const v4 = () => new T.Vector4(0, 0, 0, 0);
/** Everything one car shows, as uniforms. The body, glass, ghost and shadow programs all read it. */
export function createCarUniforms(atlas: T.Texture, shared: SharedUniforms) {
  return {
    uTime: shared.uTime,
    uSun: shared.uSun,
    uAtlas: { value: atlas },
    uSlotColor: { value: SLOT_PROPS.map(() => new T.Color()) },
    uSlotProp: { value: SLOT_PROPS.map((p) => new T.Vector4(...p)) },
    uPearl: { value: new T.Color() },
    /** Glowing seams, for the stealth car. */
    uSeamLight: { value: 0 },
    /** Strength of the car's own neon on its paint. */
    uNeon: { value: 0.55 },
    uTeam: { value: new T.Color(TEAM_CYAN) },
    uPivot: { value: Array.from({ length: PART_COUNT }, v4) },
    /** Livery tile column and row, sticker number, 1 for a rival. */
    uIdentity: { value: v4() },
    /** Body roll, pitch, bounce and squash around the axles. */
    uSway: { value: new T.Matrix4() },
    /** Distance rolled in metres, steering angle, spinner angle, cockpit view (hides the cabin). */
    uDrive: { value: v4() },
    /** Wear 0 to 1, wreck 0 to 1, impact flash, frost. */
    uHealth: { value: v4() },
    /** Engine heat, turbo, rear target, repair sweep height (off below -5). */
    uGlow: { value: new T.Vector4(1, 0, 0, -9) },
    /** xyz of a dent in car space, w = depth. */
    uDent: { value: [v4(), v4(), v4()] },
    /** Per loose piece: bend 0 to 1, or 2 and more once it has flown off (2 + seconds). */
    uLoose: { value: new Float32Array(6) },
    /** Places a flying piece where the car was when it broke. */
    uDebris: { value: new T.Matrix4() },
    /** Garage swap: height of the build line, edge glow, 1 while building from below, -1 while leaving. */
    uReveal: { value: new T.Vector3(9, 0, 1) },
    /** 1 shows the bullseye on the tail, 0 the calm team emblem. */
    uTargetFace: { value: 0 },
    /** Height and radius of the garage floor that reflects the car. */
    uMirror: { value: new T.Vector2(0, 3) },
    /** Heat and fade while the car falls. */
    uFall: { value: 0 },
    /** 0 = solid, 0.75 = three of four pixels are open, so the followed car behind it shows. */
    uVeil: { value: 0 },
    /** Soft white light from above that every car carries with it, so paint stays bright in dark arenas. */
    uFill: { value: 0.34 },
  };
}
export type CarUniforms = ReturnType<typeof createCarUniforms>;

export function dressCar(u: CarUniforms, model: number, team: T.ColorRepresentation, rival: boolean, number: number) {
  const [paint, accent, pearl] = PAINT[model];
  const teamColor = u.uTeam.value.set(team);
  // Lit paint needs a deeper tone than a light of the same colour, or it washes out to white.
  const hsl = { h: 0, s: 0, l: 0 };
  teamColor.getHSL(hsl);
  // The film curve pulls bright cyan towards mint, so aim a little bluer.
  if (hsl.h > 0.47 && hsl.h < 0.53) hsl.h += 0.022;
  const body = new T.Color().setHSL(hsl.h, 1, Math.min(hsl.l, 0.47)).multiplyScalar(0.8);
  const light = new T.Color().setHSL(hsl.h, 1, Math.min(hsl.l, 0.52));
  teamColor.copy(light);
  const colors: Record<keyof typeof SLOT, T.ColorRepresentation> = {
    paint, accent, team: body, band: light, dark: 0x1a2438, rubber: 0x10131c, steel: 0x9fb0c2,
    chrome: 0xe8f0f8, gold: 0xe0a040, gloss: 0x0a1a30, head: rival ? 0xffe0c8 : 0xe2fbff,
    engine: light, target: 0xffda37, decal: 0xf6f8ff, suit: 0x2b3650, hot: 0xff7a2a,
  };
  for (const [name, i] of Object.entries(SLOT))
    u.uSlotColor.value[i].set(colors[name as keyof typeof SLOT]);
  u.uPearl.value.set(pearl);
  u.uSeamLight.value = model === 6 ? 1.7 : 0;
  u.uIdentity.value.set(model % 4, model >> 2, number, rival ? 1 : 0);
}

export const VERTEX_HEAD = /* glsl */ `
attribute vec4 aTag;
uniform vec4 uPivot[${PART_COUNT}];
uniform mat4 uSway, uDebris;
uniform vec4 uDrive, uHealth, uIdentity, uGlow;
uniform vec4 uDent[3];
uniform float uLoose[6];
uniform float uTime, uTargetFace;
mat2 turn(float a) { float s = sin(a), c = cos(a); return mat2(c, s, -s, c); }
/** Moves one vertex: wheels roll and steer, loose pieces bend and fly, panels dent, the body sways. */
void carWarp(inout vec3 p, inout vec3 n) {
  int part = int(aTag.y + 0.5);
  float flags = aTag.z;
  float cabin = mod(flags, 2.0), friendly = mod(floor(flags * 0.5), 2.0), hostile = floor(flags * 0.25);
  if (cabin * uDrive.w > 0.5 || friendly * uIdentity.w > 0.5 || hostile * (1.0 - uIdentity.w) > 0.5) { p = vec3(0.0, 0.3, 0.0); return; }
  if (part == 0) {
    // Panels cave in where the car was struck. A wreck is crumpled everywhere.
    if (uDent[0].w + uDent[1].w + uDent[2].w + uHealth.y > 0.0) for (int i = 0; i < 3; i++) {
      vec3 d = p - uDent[i].xyz;
      p -= normalize(uDent[i].xyz - vec3(0.0, 0.6, 0.0)) * uDent[i].w * exp(-dot(d, d) * 3.2);
    }
    float crush = uHealth.y;
    p += crush * 0.06 * sin(p.yzx * vec3(9.0, 7.0, 8.0) + p.zxy * 5.0) * step(0.55, p.y);
  } else if (part < 7) {
    vec4 pivot = uPivot[part];
    vec3 q = p - pivot.xyz;
    float a = uDrive.x / abs(pivot.w);
    mat2 spin = turn(-a);
    q.yz = spin * q.yz; n.yz = spin * n.yz;
    float steer = pivot.w < 0.0 ? uDrive.y : 0.0;
    mat2 yaw = turn(steer);
    q.xz = yaw * q.xz; n.xz = yaw * n.xz;
    float lean = uHealth.y * 0.3 * sign(pivot.x);
    mat2 camber = turn(lean);
    q.xy = camber * q.xy; n.xy = camber * n.xy;
    p = q + pivot.xyz;
    return;
  } else {
    vec3 pivot = uPivot[part].xyz;
    // Two fans share one part: each spins around the axle on its own side.
    if (part == 9 && abs(pivot.x) > 0.05) pivot.x = abs(pivot.x) * sign(p.x);
    vec3 q = p - pivot;
    if (part == 7) {
      mat2 look = turn(uDrive.y * 1.3);
      q.xz = look * q.xz; n.xz = look * n.xz;
      mat2 slump = turn(uHealth.y * 0.5);
      q.yz = slump * q.yz;
    } else if (part == 8) {
      mat2 r = turn(uDrive.z);
      q.xz = r * q.xz; n.xz = r * n.xz;
    } else if (part == 9) {
      mat2 r = turn(-uDrive.z * 3.0);
      q.xy = r * q.xy; n.xy = r * n.xy;
    } else {
      float loose = uLoose[part - 10], side = pivot.x < -0.05 ? -1.0 : 1.0;
      if (loose >= 2.0) {
        float t = loose - 2.0;
        mat2 tumble = turn(t * 9.0 * side), flip = turn(t * 7.0);
        q.xy = tumble * q.xy; n.xy = tumble * n.xy;
        q.yz = flip * q.yz; n.yz = flip * n.yz;
        q *= clamp((1.5 - t) * 3.0, 0.0, 1.0);
        vec3 path = pivot + vec3(side * 3.4 * t, 6.0 * t - 9.0 * t * t, 1.8 * t);
        path.y = max(path.y, 0.12 + 0.35 * abs(sin(t * 7.0)) * max(0.0, 1.4 - t));
        p = (uDebris * vec4(path + q, 1.0)).xyz;
        n = mat3(uDebris) * n;
        return;
      }
      mat2 sag = turn(-side * loose * (0.5 + 0.05 * sin(uTime * 19.0)));
      q.xy = sag * q.xy; n.xy = sag * n.xy;
      mat2 bent = turn(loose * 0.35);
      q.yz = bent * q.yz; n.yz = bent * n.yz;
    }
    p = pivot + q;
  }
  p = (uSway * vec4(p, 1.0)).xyz;
  n = mat3(uSway) * n;
}
`;

const VERTEX_VARY = /* glsl */ `
uniform vec4 uSlotProp[16];
uniform vec3 uSlotColor[16];
varying vec3 vObject;
varying vec3 vObjectNormal;
varying vec3 vSlotColor;
varying vec4 vSlotProp;
varying vec3 vMask; // paint, sticker, occlusion
varying vec2 vTile;
varying float vCarY;
#ifdef CAR_MIRROR
uniform vec2 uMirror;
varying vec3 vWorldAt;
#endif
`;

const VERTEX_SETUP = /* glsl */ `
vec3 carP = position, objectNormal = normal;
carWarp(carP, objectNormal);
objectNormal = normalize(objectNormal + vec3(0.0, 1e-4, 0.0));
#ifdef CAR_MIRROR
objectNormal = -objectNormal; // BackSide turns it around once more.
#endif
{
  int slot = int(aTag.x + 0.5);
  vObject = position;
  vObjectNormal = normal;
  vSlotColor = uSlotColor[slot];
  vSlotProp = uSlotProp[slot];
  float glow = slot == ${SLOT.engine} ? uGlow.x : slot == ${SLOT.hot} ? uGlow.x : slot == ${SLOT.target} ? 0.3 + 1.5 * uGlow.z : 1.0;
  vSlotProp.w *= glow;
  vMask = vec3(slot < 2 ? 1.0 : 0.0, slot == ${SLOT.decal} ? 1.0 : slot == ${SLOT.target} ? 2.0 : 0.0, aTag.w / 255.0);
  vTile = uv;
  // Sticker 0 is replaced by this car's number, the friend emblem by the rival one.
  if (slot == ${SLOT.decal}) {
    if (uv.x < 0.0625) vTile.x += uIdentity.z * 0.0625;
    else if (uv.x > 0.5625 && uv.x < 0.625) vTile.x += uIdentity.w * 0.0625;
  }
  if (slot == ${SLOT.target} && uTargetFace < 0.5) { vTile.x += 0.0625; vMask.y = 3.0; vSlotProp.w = 1.1 * (1.0 - 0.8 * uHealth.y); }
  vCarY = carP.y;
}
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uSlotColor[16];
uniform vec3 uPearl, uTeam, uSun, uReveal;
uniform vec4 uIdentity, uHealth, uGlow;
uniform float uTime, uFall, uFill, uSeamLight, uNeon;
#ifdef CAR_MIRROR
uniform vec2 uMirror;
varying vec3 vWorldAt;
#endif
varying vec3 vObject;
varying vec3 vObjectNormal;
varying vec3 vSlotColor;
varying vec4 vSlotProp;
varying vec3 vMask;
varying vec2 vTile;
varying float vCarY;
float carSeam, carRough, carMetal, carCoat, carAo, carLift;
vec3 carGlow;
float crisp(float v) { float w = max(fwidth(v), 0.04); return smoothstep(0.5 - w, 0.5 + w, v); }
/** The livery is projected from above and from the side. Explicit gradients hide the switch between them. */
vec4 readAtlas() {
  if (vMask.y > 0.5) return texture2D(uAtlas, vTile);
  const vec2 px = vec2(${(ATLAS.tile / ATLAS.width).toFixed(6)}, ${(ATLAS.tile / ATLAS.height).toFixed(6)});
  const float topShare = ${(VIEW.width / VIEW.length).toFixed(6)};
  vec3 q = vObject;
  float along = clamp(q.z / ${VIEW.length.toFixed(3)} + 0.5, 0.004, 0.996);
  vec2 above = vec2(along, clamp(q.x / ${VIEW.length.toFixed(3)} + 0.5 * topShare, 0.004, topShare - 0.004));
  vec2 beside = vec2(along, clamp(1.0 - q.y / ${VIEW.height.toFixed(3)} * (1.0 - topShare), topShare + 0.004, 0.996));
  vec3 a = abs(vObjectNormal);
  bool flank = a.x > max(a.y, a.z) * 1.05;
  vec2 uv = flank ? beside : above;
  vec2 dx = flank ? dFdx(beside) : dFdx(above), dy = flank ? dFdy(beside) : dFdy(above);
  return textureGrad(uAtlas, (uv + uIdentity.xy) * px, dx * px, dy * px);
}
`;

/**
 * Opens a car like a fine sieve. No blending, no second draw, and the depth stays right. Only the small
 * program has it. On the high tier a car changes to that program while it is opened.
 */
export const SIEVE = "if (uVeil > 0.0 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) < uVeil) discard;";

const FRAGMENT_PAINT = /* glsl */ `
{
  vec4 art = readAtlas();
  float paint = vMask.x;
  carLift = vCarY;
  if (uReveal.x < 8.0) {
    float d = (carLift - uReveal.x) * uReveal.z + 0.04 * sin(vObject.x * 40.0) * sin(vObject.z * 40.0);
    if (d > 0.0) discard;
    carGlow = mix(uTeam, vec3(1.0), 0.5) * 6.0 * smoothstep(-0.22, 0.0, d);
  } else carGlow = vec3(0.0);
  vec3 color = vSlotColor;
  carRough = vSlotProp.x; carMetal = vSlotProp.y; carCoat = vSlotProp.z;
  float glow = vSlotProp.w;
  carAo = vMask.z;
  carSeam = paint * smoothstep(0.22, 0.62, art.g);
  if (paint > 0.5) {
    color = mix(color, uSlotColor[${SLOT.accent}], crisp(art.r));
    color = mix(color, vec3(0.93, 0.96, 1.0), crisp(art.b));
    color *= 1.0 - 0.8 * carSeam;
    carGlow += uPearl * carSeam * uSeamLight * (1.0 - uHealth.y);
  } else if (vMask.y > 2.5) {
    // Friends carry their emblem instead of a bullseye.
    float ink = crisp(art.b);
    color = mix(vec3(0.02, 0.03, 0.06), uSlotColor[${SLOT.band}], ink);
    glow *= ink;
  } else if (vMask.y > 1.5) {
    // Bullseye: bright rings over hot rings. It breathes when it calls for a hit.
    float ring = crisp(art.b), hot = crisp(art.r);
    if (ring + hot < 0.4) { color = vec3(0.02, 0.03, 0.06); glow = 0.0; carMetal = 0.4; }
    else {
      color = mix(vec3(0.9, 0.03, 0.08), vec3(1.0, 0.62, 0.04), ring);
      glow *= 0.75 + 0.25 * sin(uTime * 9.0) * uGlow.z;
      color *= 1.0 - 0.88 * uHealth.y;
    }
  } else if (vMask.y > 0.5) {
    float ink = crisp(art.b), plate = crisp(art.r);
    if (ink + plate < 0.5) discard;
    color = mix(vec3(0.02, 0.035, 0.09), color, ink);
    glow *= ink;
  }

  // Wear: scuffs first, then bare metal and soot. A wreck is charred but keeps its team parts.
  float worn = uHealth.x, wreck = uHealth.y;
  if (worn + wreck > 0.001) {
    float grain = art.a;
    if (vMask.y > 0.5) grain = 0.35;
    float scuff = smoothstep(0.72 - worn * 0.34, 0.8 - worn * 0.34, grain) * paint;
    float bare = smoothstep(0.80 - worn * 0.28, 0.85 - worn * 0.28, grain) * paint;
    color = mix(color, color * 0.45 + 0.06, scuff * 0.8);
    color = mix(color, vec3(0.42, 0.44, 0.48), bare);
    carMetal = mix(carMetal, 0.75, bare);
    carCoat *= 1.0 - 0.9 * scuff;
    float soot = smoothstep(0.25, 0.7, grain + worn * 0.3 - vObject.y * 0.1) * worn * 0.45;
    float char_ = clamp(soot + wreck * (0.72 + 0.25 * grain), 0.0, 0.95);
    float keep = max(max(1.0 - paint, 0.0) * 0.55, 0.0);
    color = mix(color, vec3(0.028, 0.026, 0.032), char_ * (1.0 - keep));
    carRough = mix(carRough, 0.85, char_);
    carCoat *= 1.0 - char_;
    glow *= 1.0 - 0.72 * wreck;
    // Embers crawl through the cracks of a wreck.
    float ember = smoothstep(0.024, 0.0, abs(grain - 0.5)) * paint * wreck;
    carGlow += vec3(1.0, 0.24, 0.04) * ember * (1.4 + sin(uTime * 3.0 + vObject.z * 4.0));
  }
  // Frost creeps over a frozen car.
  float frost = uHealth.w;
  if (frost > 0.001) {
    float ice = smoothstep(1.02 - frost, 1.12 - frost, art.a * 0.5 + 0.5 + 0.12 * vObjectNormal.y);
    color = mix(color, vec3(0.60, 0.84, 1.0), ice * 0.5);
    carRough = mix(carRough, 0.28, ice); carMetal *= 1.0 - ice;
    glow *= 1.0 - 0.6 * ice;
    carGlow += vec3(0.05, 0.16, 0.26) * ice;
  }
  #ifdef CAR_GLASS
    // Cracks spread through the glass, then whole panes are missing.
    float web = abs(fract(art.a * 7.0) - 0.5);
    float crack = smoothstep(0.09, 0.02, web) * smoothstep(0.35, 0.55, worn);
    if (wreck > 0.4 && art.a > 0.42) discard;
    color = mix(vec3(0.02, 0.07, 0.12), vec3(0.85, 0.95, 1.0), crack);
    glow = 0.0; carMetal = 0.0; carRough = 0.05; carCoat = 1.4; carAo = 1.0;
    diffuseColor.a = 0.24 + 0.6 * crack;
  #endif
  carGlow += color * glow;
  // A light source keeps its colour only if the lamps of the scene do not bleach it.
  diffuseColor.rgb = color * (1.0 - 0.9 * min(glow, 1.0));
}
`;

const FRAGMENT_FINISH = /* glsl */ `
{
  vec3 view = normalize(vViewPosition), n = normalize(vNormal);
  float facing = saturate(dot(n, view)), edge = 1.0 - facing;
  vec3 worldN = inverseTransformDirection(n, viewMatrix), worldV = inverseTransformDirection(view, viewMatrix);
  vec3 bounce = reflect(-worldV, worldN);
  float edge4 = edge * edge * edge * edge;
  // Clear lacquer: a sharp second reflection over the paint, with a studio strip that rolls over the curves.
  float coat = carCoat * (0.05 + 0.75 * edge4) * mix(0.35, 1.0, carAo);
  #ifdef USE_ENVMAP
    outgoingLight += getIBLRadiance(view, n, 0.07) * coat * 1.5;
  #endif
  float strip = smoothstep(0.50, 0.62, bounce.y) * (1.0 - smoothstep(0.80, 0.9, bounce.y));
  float dome = smoothstep(-0.05, 0.9, bounce.y);
  outgoingLight += (vec3(0.75, 0.88, 1.0) * (strip * 0.55 + dome * 0.12)) * carCoat * (0.16 + 0.9 * edge4) * carAo;
  outgoingLight += diffuseColor.rgb * vec3(0.86, 0.95, 1.08) * uFill * (0.35 + 0.65 * smoothstep(-0.5, 1.0, worldN.y)) * carAo * (1.0 - 0.8 * carMetal);
  // Pearl: a second colour that only shows where the surface turns away.
  outgoingLight += uPearl * edge * edge * edge * 0.5 * vMask.x * carCoat * carAo;
  float spark = pow(saturate(dot(bounce, uSun)), 340.0);
  outgoingLight += vec3(1.0, 0.95, 0.86) * spark * 2.6 * carCoat * carAo;
  // Neon from the car's own underglow, and a team-coloured rim from every angle.
  float low = smoothstep(0.75, 0.08, vCarY) * saturate(0.55 - worldN.y);
  float alive = uNeon * (1.0 - 0.75 * uHealth.y);
  #ifdef CAR_MIRROR
    alive = 0.12; // The floor already shows the underglow.
    outgoingLight *= 0.2 + 0.8 * smoothstep(-0.95, 0.0, worldN.y);
  #endif
  outgoingLight += uTeam * low * 0.5 * alive * (0.4 + diffuseColor.rgb);
  outgoingLight += uTeam * edge * edge * edge * 0.62 * alive * mix(0.4, 1.0, carAo) * smoothstep(-0.6, 0.5, worldN.y);
  // Impact flash, then the green repair sweep.
  outgoingLight = mix(outgoingLight, vec3(1.0, 0.80, 0.45) * (0.55 + 1.5 * edge), uHealth.z * (0.45 + 0.55 * edge));
  float sweep = 1.0 - abs(vCarY - uGlow.w) * 3.5;
  outgoingLight += vec3(0.12, 1.0, 0.45) * max(0.0, sweep) * 1.6;
  outgoingLight = mix(outgoingLight, vec3(2.4, 0.5, 0.06) * (0.3 + 1.2 * edge), uFall);
  // One undefined pixel would spread through the glow passes.
  outgoingLight = any(isnan(outgoingLight)) ? vec3(0.0) : clamp(outgoingLight, 0.0, 12.0);
  #ifdef CAR_GLASS
    diffuseColor.a = clamp(diffuseColor.a + edge * edge * 0.55 + dot(outgoingLight, vec3(0.2)), 0.0, 0.95);
  #endif
  #ifdef CAR_GHOST
    // Only an outline and slow scan lines are left of a ghost.
    float scan = smoothstep(0.75, 1.0, sin(vCarY * 34.0 - uTime * 5.0));
    outgoingLight = mix(vec3(0.42, 0.30, 1.0), vec3(0.62, 0.92, 1.0), edge) * (0.22 + 1.9 * edge * edge + 0.35 * scan);
    diffuseColor.a = 0.10 + 0.75 * edge * edge + 0.10 * scan;
  #endif
  #ifdef CAR_MIRROR
    vec3 real = vWorldAt;
    vec3 image = vec3(real.x, 2.0 * uMirror.x - real.y, real.z);
    vec3 spot = mix(cameraPosition, image, (uMirror.x - cameraPosition.y) / (image.y - cameraPosition.y));
    if (length(spot.xz) > uMirror.y) discard;
    diffuseColor.a = 0.62 * (1.0 - smoothstep(0.1, 2.3, real.y - uMirror.x)) * (0.45 + 0.55 * pow(1.0 - abs(normalize(cameraPosition - spot).y), 2.0));
  #endif
}
`;

/** Turns a standard material into the car material. All eight cars share one program. */
function weave(material: T.MeshStandardMaterial, uniforms: CarUniforms, key: string) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}\n${VERTEX_VARY}`)
      .replace("#include <beginnormal_vertex>", VERTEX_SETUP)
      .replace("#include <begin_vertex>", "vec3 transformed = carP;")
      .replace(
        "#include <project_vertex>",
        /* glsl */ `#include <project_vertex>
        #ifdef CAR_MIRROR
        {
          // Draw the image below the floor, but at the depth of the floor, so the floor needs no hole.
          vWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vec3 image = vec3(vWorldAt.x, 2.0 * uMirror.x - vWorldAt.y, vWorldAt.z);
          vec3 spot = mix(cameraPosition, image, (uMirror.x - cameraPosition.y) / min(-0.01, image.y - cameraPosition.y));
          gl_Position = projectionMatrix * viewMatrix * vec4(image, 1.0);
          vec4 floorAt = projectionMatrix * viewMatrix * vec4(spot, 1.0);
          float z = floorAt.z / floorAt.w;
          gl_Position.z = (z - 0.00026 + (gl_Position.z / gl_Position.w - z) * 0.012) * gl_Position.w;
        }
        #endif
        // Stickers win over the panel they lie on, also where a far body has fewer facets.
        if (vMask.y > 0.5 && vMask.y < 1.5) gl_Position.z -= 0.00025 * gl_Position.w;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", FRAGMENT_PAINT)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = carRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = carMetal;")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        // Seams catch light on their edges.
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float area = dot(sx, r1);
        vec3 bend = sign(area) * (-dFdx(carSeam) * r1 - dFdy(carSeam) * r2) * 0.012;
        normal = normalize(abs(area) * normal - bend + 1e-9 * normal);`,
      )
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += carGlow;")
      .replace(
        "#include <aomap_fragment>",
        "reflectedLight.indirectDiffuse *= carAo; reflectedLight.indirectSpecular *= carAo * carAo; reflectedLight.directDiffuse *= mix(0.45, 1.0, carAo); reflectedLight.directSpecular *= mix(0.2, 1.0, carAo);",
      )
      .replace("#include <opaque_fragment>", `${FRAGMENT_FINISH}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => key;
}

type Kind = "full" | "glass" | "ghost" | "mirror";
/** For the garage and the rich tiers. The low tier has its own program, see lite.ts. */
export function createCarMaterial(uniforms: CarUniforms, kind: Kind) {
  const material = new T.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 });
  const defines = (material as unknown as { defines: Record<string, string> }).defines;
  if (kind === "glass" || kind === "ghost" || kind === "mirror") {
    defines[`CAR_${kind.toUpperCase()}`] = "";
    material.transparent = true;
    material.depthWrite = kind !== "glass";
    if (kind === "glass") material.side = T.DoubleSide;
    if (kind === "mirror") material.side = T.BackSide;
  }
  weave(material, uniforms, `car-${kind}`);
  return material;
}
