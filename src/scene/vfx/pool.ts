import * as T from "three";
import { CAR_COUNT } from "../contract";
import type { SharedUniforms } from "../contract";
import { TERRAIN, terrain } from "../terrain";

const NEVER = -1e4;

/**
 * Height that all effects of one story count from. Each story sets it first: the car, the contact
 * or the floor at its place. Things that travel with a car (an anchor) count from that car instead.
 */
export const base = {
  y: 0,
  /** Head start in seconds. A ram may stand still in its first picture, so that shows a grown burst. */
  lead: 0,
};

/** Uniforms every effect shader can read. */
export type VfxUniforms = {
  uTime: { value: number };
  /** x, z, heading and height of each car this frame. Effects with an anchor travel with that car. */
  uAnchor: { value: T.Vector4[] };
  /** Height and edge of the floor: things lie on it, bounce on it and end where it ends. */
  uTerrain: { value: T.Texture };
  uTerrainBox: { value: T.Vector4 };
  /** Brightness of light effects. Lower where no HDR buffer can hold them. */
  uGain: { value: number };
  /** 1 = light adds up as in the HDR buffer. Less = it covers, which keeps hues on the direct path. */
  uAdd: { value: number };
  uSun: { value: T.Vector3 };
  uSunColor: { value: T.Color };
};

export function createVfxUniforms(shared: SharedUniforms): VfxUniforms {
  return {
    uTime: { value: 0 },
    uAnchor: {
      value: Array.from({ length: CAR_COUNT }, () => new T.Vector4()),
    },
    ...terrain.uniforms,
    uGain: { value: 1 },
    uAdd: { value: 1 },
    uSun: shared.uSun,
    uSunColor: shared.uSunColor,
  };
}

/** Vertex helpers shared by all effect shaders. */
export const VERTEX_HEAD = /* glsl */ `
${TERRAIN}
uniform float uTime;
uniform float uAdd;
/** How far hot cores turn white. Without HDR a white core eats the hue. */
#define HEAT (uAdd > .9 ? 1. : .35)
uniform vec4 uAnchor[${CAR_COUNT}];
vec3 anchored(float id) {
  if (id < 0.) return vec3(0.);
  vec4 a = uAnchor[int(id + .5)];
  return vec3(a.x, a.w, a.y);
}
void hide() { gl_Position = vec4(0., 0., -2., 1.); }
float outQuad(float t) { return 1. - (1. - t) * (1. - t); }
float outCubic(float t) { t = 1. - t; return 1. - t * t * t; }
/** Rises past 1 and settles, for things that pop. */
float outBack(float t) { t -= 1.; return 1. + 2.7 * t * t * t + 1.7 * t * t; }
`;

export const NOISE = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
    mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
`;

/**
 * Colour is converted for the screen before it is multiplied by alpha, so soft edges look the same
 * with and without the HDR buffer. additive 1 adds light, 0 covers what is behind.
 */
export const FRAGMENT_END = /* glsl */ `
${TERRAIN}
uniform float uGain;
uniform float uAdd;
#define HEAT (uAdd > .9 ? 1. : .35)
void finish(vec3 color, float alpha, float additive);
`;
const FINISH = /* glsl */ `
void finish(vec3 color, float alpha, float additive) {
  gl_FragColor = vec4(color * uGain, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  alpha = clamp(alpha, 0., 1.);
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * (1. - additive * uAdd));
}
`;

export function effectMaterial(options: {
  vertex: string;
  fragment: string;
  uniforms: VfxUniforms & Record<string, T.IUniform>;
  solid?: boolean;
  doubleSide?: boolean;
  depthTest?: boolean;
  /** Lies on the floor: wins over it in the depth test. */
  onFloor?: boolean;
}) {
  return new T.ShaderMaterial({
    uniforms: options.uniforms,
    vertexShader: VERTEX_HEAD + options.vertex,
    fragmentShader: FRAGMENT_END + options.fragment + FINISH,
    transparent: !options.solid,
    depthWrite: !!options.solid,
    depthTest: options.depthTest ?? true,
    polygonOffset: !!options.onFloor,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: options.doubleSide ? T.DoubleSide : T.FrontSide,
    blending: options.solid ? T.NoBlending : T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
  });
}

/**
 * A ring of instances animated entirely by the graphics chip. An effect is written once when it is
 * born and never touched again, so a quiet frame uploads nothing. The oldest instance is replaced
 * when the ring is full. Attributes are vec4 a0, a1, ... and a0.w is always the birth time.
 */
export class Pool {
  readonly mesh: T.Mesh;
  readonly data: Float32Array;
  private readonly buffer: T.InstancedInterleavedBuffer;
  private readonly geometry: T.InstancedBufferGeometry;
  private readonly stride: number;
  private readonly capacity: number;
  private readonly reserved: number;
  private head: number;
  private used: number;
  private lastDeath = NEVER;
  // Changed slots since the last upload. Reserved slots change every frame, so they have their
  // own range and do not drag all slots between them and the head along.
  private from = Infinity;
  private to = -1;
  private openFrom = Infinity;
  private openTo = -1;

  constructor(options: {
    shape: T.BufferGeometry;
    material: T.Material;
    capacity: number;
    vectors: number;
    order: number;
    /** Leading slots that next() never hands out. */
    reserved?: number;
  }) {
    const { shape, capacity, vectors } = options;
    this.capacity = capacity;
    this.reserved = this.head = this.used = options.reserved ?? 0;
    this.stride = vectors * 4;
    this.data = new Float32Array(capacity * this.stride);
    this.buffer = new T.InstancedInterleavedBuffer(this.data, this.stride);
    this.buffer.setUsage(T.DynamicDrawUsage);
    this.geometry = new T.InstancedBufferGeometry();
    this.geometry.index = shape.index;
    for (const [name, attribute] of Object.entries(shape.attributes))
      this.geometry.setAttribute(name, attribute);
    for (let i = 0; i < vectors; i++)
      this.geometry.setAttribute(
        `a${i}`,
        new T.InterleavedBufferAttribute(this.buffer, 4, i * 4),
      );
    this.mesh = new T.Mesh(this.geometry, options.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = options.order;
    this.mesh.matrixAutoUpdate = false;
    this.clear();
  }

  /** Claims a slot that dies at `death` and returns its offset in `data`. */
  next(death: number) {
    const slot = this.head;
    this.head = slot + 1 < this.capacity ? slot + 1 : this.reserved;
    return this.write(slot, death);
  }

  /** Marks one slot as changed and returns its offset in `data`. */
  write(slot: number, death: number) {
    this.used = Math.max(this.used, slot + 1);
    this.lastDeath = Math.max(this.lastDeath, death);
    if (slot < this.reserved) {
      this.openFrom = Math.min(this.openFrom, slot);
      this.openTo = Math.max(this.openTo, slot);
    } else {
      this.from = Math.min(this.from, slot);
      this.to = Math.max(this.to, slot);
    }
    return slot * this.stride;
  }

  /** Numbers per slot. */
  get size() {
    return this.stride;
  }
  /** Marks the slot at an offset in `data` as changed. */
  touch(offset: number) {
    const slot = offset / this.stride;
    this.from = Math.min(this.from, slot);
    this.to = Math.max(this.to, slot);
  }

  /** Sends new instances to the graphics chip and skips the draw when all are dead. */
  flush(clock: number) {
    this.mesh.visible = clock < this.lastDeath;
    if (!this.mesh.visible) this.head = this.used = this.reserved;
    else {
      this.geometry.instanceCount = this.used;
      this.upload(this.openFrom, this.openTo);
      this.upload(this.from, this.to);
    }
    this.from = this.openFrom = Infinity;
    this.to = this.openTo = -1;
  }

  private upload(from: number, to: number) {
    if (to < from) return;
    this.buffer.addUpdateRange(from * this.stride, (to - from + 1) * this.stride);
    this.buffer.needsUpdate = true;
  }

  clear() {
    for (let i = 3; i < this.data.length; i += this.stride)
      this.data[i] = NEVER;
    this.lastDeath = NEVER;
    this.head = this.used = this.reserved;
    this.from = 0;
    this.to = this.capacity - 1;
  }

  /** Draws one frame of invisible instances, so buffers exist before the round starts. */
  warm() {
    this.mesh.visible = true;
    this.geometry.instanceCount = 1;
  }

  dispose() {
    this.geometry.dispose();
    (this.mesh.material as T.Material).dispose();
  }
}
