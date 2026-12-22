import * as T from "three";
import { CELL } from "./atlas";
import { base, effectMaterial, Pool } from "./pool";
import type { VfxUniforms } from "./pool";

const MODES = {
  /** Faces the camera. */
  facing: 0,
  /** Stretches along its own path. */
  streak: 1,
  /** Lies on the floor, follows its slopes and ends at its edge. Only for the finely cut decals. */
  flat: 2,
  /** Faces the camera, stands in front of the cars and pops. */
  pop: 3,
  /** x, y, z are radius, height, angle around the anchor. Velocity likewise. */
  orbit: 4,
  orbitStreak: 5,
  /** Like pop, but behind the cars: they stand out against it. */
  back: 6,
} as const;

type Range = number | [number, number];
export type SpriteLook = {
  cell: number | [number, number];
  mode?: keyof typeof MODES;
  /** Metres at birth and at death. */
  size: [number, number];
  /** Random size factor, 0.3 means 0.7 to 1.3. */
  vary?: number;
  life: Range;
  color?: number;
  /** Colour at death. Default: same as at birth. For `pop` looks: the colour of the hot centre. */
  fade?: number;
  /** Brightness factor. Above 1 it glows. */
  power?: number;
  /** 1 adds light, 0 covers. */
  additive?: number;
  alpha?: number;
  drag?: number;
  gravity?: number;
  /** Turns per life, random sign. */
  spin?: number;
  rot?: number;
  /** Fades out where it would cut into the floor, and streaks bounce there. */
  floor?: boolean;
};

const between = (r: Range) =>
  typeof r === "number" ? r : r[0] + Math.random() * (r[1] - r[0]);

/** A look with its colours resolved once, so spawning allocates nothing. */
class Look {
  readonly start: T.Color;
  readonly end: T.Color;
  readonly code: number;
  constructor(readonly spec: SpriteLook) {
    const power = spec.power ?? 1;
    this.start = new T.Color(spec.color ?? 0xffffff).multiplyScalar(power);
    this.end = new T.Color(
      spec.fade ?? spec.color ?? 0xffffff,
    ).multiplyScalar(power);
    this.code = MODES[spec.mode ?? "facing"] * 16 +
      (spec.floor ? 128 : 0) +
      ((spec.mode === "pop" || spec.mode === "back") && spec.fade !== undefined ? 256 : 0);
  }
}
export const look = (spec: SpriteLook) => new Look(spec);

export type SpriteOptions = {
  /** Replaces the look's colours. */
  tint?: T.Color;
  scale?: number;
  /** Car to travel with. Position is then relative to it. */
  anchor?: number;
  delay?: number;
  rot?: number;
  alpha?: number;
  life?: number;
};
const NONE: SpriteOptions = {};

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2, a3, a4, a5;
uniform vec2 uFade;
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vMore; // additive, height above floor or 9, 1 = lies on the floor
varying vec3 vSpot;
varying vec3 vHot;

vec3 path(float age, float mode) {
  float k = a5.z, move = abs(k) < .01 ? age : (1. - exp(-k * age)) / k;
  vec3 p = a0.xyz + a1.xyz * move;
  if (mode == 4. || mode == 5.) p = vec3(sin(p.z) * p.x, p.y, cos(p.z) * p.x);
  else p.y -= k > .01 ? a5.w * (age - move) / k : .5 * a5.w * age * age;
  return p + anchored(a5.y);
}
void main() {
  float age = uTime - a0.w, t = age / a1.w;
  if (t < 0. || t >= 1.) { hide(); return; }
  float cell = mod(a5.x, 16.), mode = mod(floor(a5.x / 16.), 8.);
  bool onFloor = mod(a5.x, 256.) >= 128., ownHeat = a5.x >= 256.;
  bool streak = mode == 1. || mode == 5.;
  float size = mix(a2.x, a2.y, outQuad(t));
  float fade = smoothstep(0., uFade.x, t) * (1. - smoothstep(uFade.y, 1., t));
  vec3 p = path(age, mode);
  // Sparks bounce where there is floor and fall on where there is none.
  vec2 ground = onFloor ? terrain(p.xz) : vec2(0., 1.);
  // Dust hugs the ground on its way.
  if (onFloor && mode == 0. && a5.y < 0. && ground.y > 0.) p.y += clamp(ground.x - terrain(a0.xz).x, -4., 4.);
  float low = ground.x + .06;
  bool solid = onFloor && ground.y > 0.;
  if (solid && streak && p.y < low) p.y = low + (low - p.y) * .4;
  vMore = vec3(a3.w, 9., 0.);
  vSpot = vec3(0.);
  vec2 corner = position.xy;

  if (streak) {
    vec3 q = path(max(0., age - .075), mode);
    if (solid && q.y < low) q.y = low + (low - q.y) * .4;
    vec4 head = viewMatrix * vec4(p, 1.), tail = viewMatrix * vec4(q, 1.);
    vec2 along = head.xy - tail.xy;
    float l = length(along);
    along = l > .0001 ? along / l : vec2(0., 1.);
    // Thin sparks keep at least about a pixel of width in the distance.
    float width = clamp(size * (1. - t * .6), -head.z * .0022, max(.01, -head.z * .06));
    vec4 v = mix(tail, head, corner.y + .5);
    // A little toward the camera, so sparks leave a contact in front of the bodywork.
    v.xyz *= 1. - 1.3 / max(4., -v.z);
    v.xy += vec2(along.y, -along.x) * corner.x * width + along * corner.y * width;
    gl_Position = projectionMatrix * v;
  } else {
    if (mode == 3. || mode == 6.) {
      fade = 1. - smoothstep(.72, 1., t);
      size = mix(a2.x, a2.y, outBack(min(1., t * 3.6))) * (1. + t * .12);
    }
    float r = a2.z + a2.w * t, s = sin(r), c = cos(r);
    corner = mat2(c, s, -s, c) * corner * size;
    if (mode == 2.) {
      float home = terrain(p.xz).x;
      p.xz += corner;
      p.y = clamp(terrain(p.xz).x, home - 1.6, home + 1.6) + .05;
      vMore.z = 1.;
      vSpot = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
    } else {
      vec4 v = viewMatrix * vec4(p, 1.);
      if (mode == 3.) v.xyz *= 1. - 2.6 / max(4., -v.z);
      // Away from the lens at the same size on the screen.
      if (mode == 6.) { float far = 1. + 4.8 / max(4., -v.z); v.xyz *= far; corner *= far; }
      // Never more than half the picture's height, so a hit cannot blind the cockpit view.
      corner *= min(1., -v.z * .5 / max(size, .01));
      // Smoke clears well before the lens, light only right at it.
      fade *= a3.w < .5 && mode == 0. ? smoothstep(2., 6., -v.z) : smoothstep(.3, 1.2, -v.z);
      v.xy += corner;
      gl_Position = projectionMatrix * v;
      if (onFloor) {
        // World height of this corner: camera right and up are rows of the view matrix.
        vMore.y = ground.y < 0. ? 9. : p.y - ground.x + viewMatrix[1][0] * corner.x + viewMatrix[1][1] * corner.y;
      }
      // Soft sprites never fill the lens.
      if (mode == 0.) fade *= smoothstep(1.5, 5., -v.z);
    }
  }
  vUv = (vec2(mod(cell, 4.), 3. - floor(cell / 4.)) + position.xy + .5) / 4.;
  vColor = vec4(ownHeat ? a3.rgb : mix(a3.rgb, a4.rgb, t), a4.w * fade);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  vHot = ownHeat ? a4.rgb : mix(vColor.rgb, vec3(peak), .5 * HEAT);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uLit;
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vMore;
varying vec3 vSpot;
varying vec3 vHot;
void main() {
  vec4 m = texture2D(uAtlas, vUv);
  float alpha = m.a * vColor.a;
  if (vMore.z > .5) {
    // Ends at the edge, and at a ledge, where the floor is somewhere else than this picture.
    vec2 ground = terrain(vSpot.xz);
    alpha *= smoothstep(0., .08, ground.y) * smoothstep(.75, .45, abs(ground.x - vSpot.y));
  }
  else alpha *= smoothstep(-.05, .7, vMore.y);
  if (alpha < .004) discard;
  vec3 ink = vec3(.012, .014, .05);
  vec3 color = mix(ink, vColor.rgb, m.g);
  // Light: the core turns hot. Smoke: the lit side turns brighter.
  color = mix(color, uLit > .5 ? vColor.rgb * 2.1 + .02 : vHot, m.r);
  finish(color, alpha, vMore.x);
}`;

/** Camera-facing pictures: sparks, stars, puffs, marks on the floor. */
export class Sprites {
  readonly pool: Pool;
  private clock = 0;

  constructor(
    uniforms: VfxUniforms,
    atlas: T.Texture,
    options: {
      capacity: number;
      order: number;
      /** Part of life spent fading in, and where fading out starts. */
      fade: [number, number];
      lit?: boolean;
      /** Lies on the floor, cut finely enough to follow a hill. */
      flat?: boolean;
    },
  ) {
    this.pool = new Pool({
      shape: (options.flat
        ? new T.PlaneGeometry(1, 1, 9, 9)
        : new T.PlaneGeometry(1, 1)
      ).deleteAttribute("normal"),
      material: effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: {
          ...uniforms,
          uAtlas: { value: atlas },
          uFade: { value: new T.Vector2(...options.fade) },
          uLit: { value: options.lit ? 1 : 0 },
        },
        doubleSide: true,
        onFloor: options.flat,
      }),
      capacity: options.capacity,
      vectors: 6,
      order: options.order,
    });
  }

  begin(clock: number) {
    this.clock = clock;
  }

  emit(
    { spec, start, end, code }: Look,
    x: number,
    y: number,
    z: number,
    vx = 0,
    vy = 0,
    vz = 0,
    options = NONE,
  ) {
    const born = this.clock + (options.delay ?? 0) - base.lead,
      life = options.life ?? between(spec.life),
      vary = spec.vary ?? 0,
      scale = (options.scale ?? 1) * (1 + (Math.random() * 2 - 1) * vary),
      a = options.tint ?? start,
      b = options.tint ?? end,
      // A tint keeps the look's brightness, so one look serves every team.
      power = options.tint ? (spec.power ?? 1) : 1,
      cell =
        typeof spec.cell === "number"
          ? spec.cell
          : spec.cell[Math.random() < 0.5 ? 0 : 1];
    const d = this.pool.data;
    let o = this.pool.next(born + life);
    d[o++] = x;
    d[o++] = options.anchor === undefined || options.anchor < 0 ? y + base.y : y;
    d[o++] = z;
    d[o++] = born;
    d[o++] = vx;
    d[o++] = vy;
    d[o++] = vz;
    d[o++] = life;
    d[o++] = spec.size[0] * scale;
    d[o++] = spec.size[1] * scale;
    d[o++] =
      options.rot ?? spec.rot ?? (spec.spin === undefined ? 0 : Math.random() * 6.28);
    d[o++] = (spec.spin ?? 0) * 6.28 * (Math.random() < 0.5 ? -1 : 1);
    d[o++] = a.r * power;
    d[o++] = a.g * power;
    d[o++] = a.b * power;
    d[o++] = spec.additive ?? 1;
    d[o++] = b.r * power;
    d[o++] = b.g * power;
    d[o++] = b.b * power;
    d[o++] = options.alpha ?? spec.alpha ?? 1;
    d[o++] = code + cell;
    d[o++] = options.anchor ?? -1;
    d[o++] = spec.drag ?? 0;
    d[o] = spec.gravity ?? 0;
  }
}
export { CELL };
