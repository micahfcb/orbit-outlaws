import * as T from "three";
import { effectMaterial, NOISE, Pool } from "./pool";
import type { VfxUniforms } from "./pool";

const VERTEX = /* glsl */ `
attribute vec4 a0, a1, a2, a3, a4;
varying vec4 vColor;
varying vec4 vTrack; // across, additive, spare, style
varying vec2 vGround;
void main() {
  float end = position.y;
  float t = (uTime - mix(a0.w, a1.w, end)) / a4.y;
  if (uTime - a1.w > a4.y || a0.w < 0.) { hide(); return; }
  t = clamp(t, 0., 1.);
  vec3 p = mix(a0.xyz, a1.xyz, end);
  vec2 d = mix(a2.xy, a2.zw, end);
  vec3 along = vec3(d.x, 0., d.y);
  bool mark = a4.w > .5;
  // A tyre mark writes its strength into the length of its direction, so both ends of a strip fade.
  float strength = 1.;
  if (mark) { strength = length(d); d /= max(strength, .001); }
  vec3 side = mark ? vec3(-d.y, 0., d.x) : normalize(cross(along, cameraPosition - p));
  // A trail in the air that runs into the lens would cover the view as one flat sheet.
  float clear = mark ? 1. : smoothstep(2.5, 7.5, distance(cameraPosition, p));
  float width = a4.x * (mark ? 1. : clear * (1. - t * .8) * (.55 + .45 * smoothstep(0., .06, t)));
  p += side * position.x * width;
  if (mark) p.y = terrain(p.xz).x + .03;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  float fade = mark ? 1. - smoothstep(.5, 1., t) : (1. - t) * (1. - t);
  vColor = vec4(a3.rgb, a4.z * fade * strength * clear);
  vTrack = vec4(position.x * 2., a3.w, 0., a4.w);
  vGround = p.xz;
}`;

const FRAGMENT = /* glsl */ `
varying vec4 vColor;
varying vec4 vTrack;
varying vec2 vGround;
${NOISE}
void main() {
  float x = abs(vTrack.x), a, core = 0.;
  if (vTrack.w > .5) {
    float grain = noise(vGround * 5.);
    a = vTrack.w > 1.5
      // Ice: two bright cuts with frost dust between them.
      ? smoothstep(.22, .04, abs(x - .7)) * smoothstep(.12, .4, grain) + smoothstep(1., .5, x) * .3 * noise(vGround * 13.)
      : smoothstep(1., .7, x) * (.55 + .6 * grain);
    a *= step(0., terrain(vGround).y);
  } else {
    a = pow(1. - x, 1.6);
    core = smoothstep(.45, .05, x);
  }
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  finish(mix(vColor.rgb, vec3(peak), core * .5 * HEAT), a * vColor.a, vTrack.y);
}`;

export type RibbonLook = {
  color: T.Color;
  power: number;
  width: number;
  life: number;
  alpha: number;
  additive: number;
  /** Lies on the floor: a rubber smear, or two cuts in ice. */
  mark?: "rubber" | "ice";
};

const SPACING = 0.55;
/** Tyre marks: metres until a strip has its full strength, and the sharpest turn it follows (35 degrees). */
const RUN_IN = 1.3;
const SHARPEST = Math.cos((35 * Math.PI) / 180);

/**
 * Trails made of short segments. A finished segment is written once. Only the open segment
 * at the source of each trail changes every frame.
 */
export class Ribbons {
  readonly pool: Pool;
  private clock = 0;
  private readonly open: Float32Array;
  /** Metres of the present strip of tyre marks, -1 = no strip, and the slot of its last finished piece. */
  private readonly run: Float32Array;
  private readonly last: Int32Array;

  constructor(
    uniforms: VfxUniforms,
    private readonly channels: number,
    order: number,
  ) {
    const shape = new T.PlaneGeometry(1, 1, 2, 1)
      .translate(0, 0.5, 0)
      .deleteAttribute("normal")
      .deleteAttribute("uv");
    this.pool = new Pool({
      shape,
      material: effectMaterial({
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { ...uniforms },
        doubleSide: true,
        onFloor: true,
      }),
      capacity: 480 + channels,
      vectors: 5,
      order,
      reserved: channels,
    });
    // x, y, z, time, dx, dz of the last joint of each channel. time < 0 = not drawing.
    this.open = new Float32Array(channels * 6).fill(-1);
    this.run = new Float32Array(channels).fill(-1);
    this.last = new Int32Array(channels).fill(-1);
  }

  begin(clock: number) {
    this.clock = clock;
  }

  clear() {
    this.open.fill(-1);
    this.run.fill(-1);
    this.last.fill(-1);
    this.pool.clear();
  }

  /** Extends a trail to its source's present position, in world height. (dx, dz) is the unit direction of travel. */
  extend(
    channel: number,
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    look: RibbonLook,
  ) {
    const s = this.open,
      i = channel * 6;
    const distance = Math.hypot(x - s[i], z - s[i + 2]);
    if (s[i + 3] < 0 || distance > 4) {
      this.joint(i, x, y, z, dx, dz);
      return;
    }
    if (distance > SPACING) {
      this.segment(this.pool.next(this.clock + look.life), i, x, y, z, dx, dz, look);
      this.joint(i, x, y, z, dx, dz);
    }
    this.segment(
      this.pool.write(channel, this.clock + look.life),
      i, x, y, z, dx, dz, look,
    );
  }

  /** Ends a trail. What is already drawn fades out by itself. */
  stop(channel: number) {
    const i = channel * 6 + 3;
    if (this.open[i] >= 0 && this.run[channel] >= 0) this.finish(channel);
    this.open[i] = -1;
    this.run[channel] = -1;
    this.last[channel] = -1;
  }

  /** The strip of a tyre: it follows the way the tyre really moves, and breaks where that turns sharply. */
  mark(channel: number, x: number, y: number, z: number, look: RibbonLook) {
    const s = this.open,
      i = channel * 6;
    let dx = x - s[i], dz = z - s[i + 2];
    const distance = Math.hypot(dx, dz);
    if (s[i + 3] < 0 || distance > 4) {
      this.stop(channel);
      this.joint(i, x, y, z, 0, 0);
      this.run[channel] = 0;
      return;
    }
    if (distance < 0.12) return;
    dx /= distance;
    dz /= distance;
    const run = this.run[channel],
      before = Math.hypot(s[i + 4], s[i + 5]);
    if (run > 0 && before > 0.001 && (dx * s[i + 4] + dz * s[i + 5]) / before < SHARPEST) {
      // Too sharp for one strip: this one ends at its last joint and a new one starts there.
      const jx = s[i], jy = s[i + 1], jz = s[i + 2];
      this.stop(channel);
      this.joint(i, jx, jy, jz, 0, 0);
      this.run[channel] = 0;
      return;
    }
    if (run === 0) {
      s[i + 4] = dx * 0.001;
      s[i + 5] = dz * 0.001;
    }
    if (distance > SPACING) {
      const k = Math.min(1, (run + distance) / RUN_IN);
      const o = this.pool.next(this.clock + look.life);
      this.segment(o, i, x, y, z, dx * k, dz * k, look);
      this.last[channel] = o;
      this.joint(i, x, y, z, dx * k, dz * k);
      this.run[channel] = run + distance;
    }
    // The open end is always thin.
    this.segment(this.pool.write(channel, this.clock + look.life), i, x, y, z, dx * 0.001, dz * 0.001, look);
  }
  /** The last finished piece of a strip runs out to nothing, and its open piece goes. */
  private finish(channel: number) {
    const o = this.last[channel],
      d = this.pool.data;
    if (o >= 0 && d[o + 7] >= 0) {
      this.pool.touch(o);
      d[o + 10] *= 0.001;
      d[o + 11] *= 0.001;
    }
    const open = channel * this.pool.size;
    this.pool.write(channel, 0);
    d[open + 3] = -1;
  }

  private joint(i: number, x: number, y: number, z: number, dx: number, dz: number) {
    const s = this.open;
    s[i] = x;
    s[i + 1] = y;
    s[i + 2] = z;
    s[i + 3] = this.clock;
    s[i + 4] = dx;
    s[i + 5] = dz;
  }

  private segment(
    o: number,
    i: number,
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    look: RibbonLook,
  ) {
    const d = this.pool.data,
      s = this.open;
    d[o++] = s[i];
    d[o++] = s[i + 1];
    d[o++] = s[i + 2];
    d[o++] = s[i + 3];
    d[o++] = x;
    d[o++] = y;
    d[o++] = z;
    d[o++] = this.clock;
    d[o++] = s[i + 4];
    d[o++] = s[i + 5];
    d[o++] = dx;
    d[o++] = dz;
    d[o++] = look.color.r * look.power;
    d[o++] = look.color.g * look.power;
    d[o++] = look.color.b * look.power;
    d[o++] = look.additive;
    d[o++] = look.width;
    d[o++] = look.life;
    d[o++] = look.alpha;
    d[o] = look.mark ? (look.mark === "ice" ? 2 : 1) : 0;
  }
}
