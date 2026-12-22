import * as T from "three";
import { CAR_COUNT } from "../contract";
import type { PartFrame, SharedUniforms } from "../contract";
import { createAtlas } from "./atlas";
import { Echoes } from "./echoes";
import { Fireballs } from "./fireballs";
import { Hexes } from "./hexes";
import { createLights } from "./lights";
import { base, createVfxUniforms } from "./pool";
import { terrain } from "../terrain";
import { Ribbons } from "./ribbons";
import { Rings } from "./rings";
import { Solids } from "./solids";
import { createSpeedLines } from "./speedLines";
import { Sprites } from "./sprites";
import { Streams } from "./streams";

/** Trail channels per car: two turbo lights, two tyre marks. */
export const CHANNELS = 4;

export const PALETTE = {
  white: new T.Color(0xf6f8ff),
  cyan: new T.Color(0x46faff),
  coral: new T.Color(0xff466e),
  gold: new T.Color(0xffb010),
  orange: new T.Color(0xff6a10),
  ice: new T.Color(0x9bdfff),
  /** Solid ice. Brighter than white paint, so it catches a little glow. */
  frost: new T.Color(0x9bdfff).multiplyScalar(1.9),
  steel: new T.Color(0x8fb4ff),
  magenta: new T.Color(0xf178ee),
  green: new T.Color(0x3dff93),
  violet: new T.Color(0x9a7dff),
  dark: new T.Color(0x23283c),
  pearl: new T.Color(0xe8ecf8),
};

export type Kit = ReturnType<typeof createKit>;

/** Every drawing tool the effects share, plus the facts of the present frame. */
export function createKit(shared: SharedUniforms) {
  const uniforms = createVfxUniforms(shared);
  const atlas = createAtlas();

  // One draw call each. The order puts light on top of smoke, and marks below everything.
  const decals = new Sprites(uniforms, atlas, {
    capacity: 40,
    order: 10,
    fade: [0.02, 0.6],
    flat: true,
  });
  const ribbons = new Ribbons(uniforms, CAR_COUNT * CHANNELS, 11);
  const rings = new Rings(uniforms, 12);
  const smoke = new Sprites(uniforms, atlas, {
    capacity: 150,
    order: 13,
    fade: [0.12, 0.3],
    lit: true,
  });
  const echoes = new Echoes(uniforms, 14);
  const hexes = new Hexes(uniforms, 15);
  const streams = new Streams(uniforms, 16);
  const sparks = new Sprites(uniforms, atlas, {
    capacity: 560,
    order: 17,
    fade: [0.03, 0.62],
  });
  const speedLines = createSpeedLines(uniforms, 30);
  // After the shape of the hidden car (order 3), so that never shows through a blast.
  const solids = new Solids(uniforms, 4);
  const fireballs = new Fireballs(uniforms, 5);
  const lights = createLights(shared);

  const timed = [decals, ribbons, rings, smoke, echoes, hexes, sparks, solids, fireballs];
  const root = new T.Group();
  for (const s of timed) root.add(s.pool.mesh);
  root.add(streams.mesh, speedLines.mesh);

  /** Last known light colour of each car. A hidden or fallen car has none, but its effects still do. */
  const colors = Array.from({ length: CAR_COUNT }, () => new T.Color(PALETTE.cyan));
  function readColor(id: number) {
    const g = shared.uCarGlow.value[id],
      peak = Math.max(g.x, g.y, g.z);
    if (peak < 0.01) return;
    // Same hue at full brightness and a little deeper, so light effects keep their colour.
    const pale = Math.min(g.x, g.y, g.z) * 0.6;
    colors[id].setRGB(g.x - pale, g.y - pale, g.z - pale).multiplyScalar(1 / (peak - pale));
  }

  const kit = {
    root,
    atlas,
    decals,
    ribbons,
    rings,
    smoke,
    echoes,
    hexes,
    streams,
    sparks,
    speedLines,
    solids,
    fireballs,
    lights,
    anchors: uniforms.uAnchor.value,
    overFloor: terrain.onFloor,
    /** This frame's facts. */
    clock: 0,
    dt: 0,
    reduced: false,
    density: 1,
    frame: null as unknown as PartFrame,

    /** Heights in the next effects count from the wheels of this car. */
    fromCar(id: number) {
      base.y = kit.frame.heights[id] ?? 0;
    },
    /** Heights in the next effects count from the floor at this place. */
    fromFloor(x: number, z: number) {
      base.y = terrain.height(x, z);
    },
    /** Heights in the next effects are world heights. */
    fromZero() {
      base.y = 0;
    },
    /** Particle count for the present quality tier. */
    some(n: number) {
      return Math.max(1, Math.round(n * kit.density));
    },
    /** How often something at `rate` per second happens in this frame. */
    often(rate: number) {
      const n = rate * kit.density * kit.dt;
      return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    },
    /** A point `depth` metres in front of the camera. x and y run from -1 to 1 across the picture. */
    onScreen(x: number, y: number, depth: number, target: T.Vector3) {
      return target
        .set(x, y, 0.5)
        .unproject(kit.frame.camera)
        .sub(kit.frame.camera.position)
        .normalize()
        .multiplyScalar(depth)
        .add(kit.frame.camera.position);
    },
    /** 1 for the child's own business, less for a scuffle far away. */
    weight(id: number, other: number | undefined, x: number, z: number) {
      const { focus, camera } = kit.frame;
      if (id === focus || other === focus) return 1;
      const d = Math.hypot(x - camera.position.x, z - camera.position.z);
      return d > 45 ? 0.45 : 0.68;
    },
    /** The colour that this car's ring wears: cyan for friends, coral for rivals, its own in free-for-all. */
    team(id: number, target: T.Color) {
      return target.copy(colors[id] ?? PALETTE.cyan);
    },
    /** Rivals wear thorns, friends wear smooth shapes. */
    rival(id: number) {
      const { cars } = kit.frame.game;
      return !!cars[id] && cars[id].team !== cars[0].team;
    },

    begin(frame: PartFrame) {
      kit.frame = frame;
      kit.clock = uniforms.uTime.value = frame.clock;
      kit.dt = frame.dt;
      kit.reduced = frame.reduced;
      const tier = frame.quality.tier;
      kit.density =
        (tier === "high" ? 1 : tier === "mid" ? 0.75 : 0.5) *
        (frame.reduced ? 0.7 : 1);
      uniforms.uGain.value = frame.quality.post ? 1 : 0.7;
      uniforms.uAdd.value = frame.quality.post ? 1 : 0.45;
      for (let i = 0; i < CAR_COUNT; i++) {
        readColor(i);
        uniforms.uAnchor.value[i].set(
          frame.poses[i * 3],
          frame.poses[i * 3 + 1],
          frame.poses[i * 3 + 2],
          frame.heights[i],
        );
      }
      base.y = base.lead = 0;
      for (const s of timed) s.begin(frame.clock);
      streams.begin();
      lights.begin(frame.clock);
    },
    end() {
      for (const s of timed) s.pool.flush(kit.clock);
      streams.flush();
      lights.update(uniforms.uAnchor.value);
    },
    clear() {
      for (const s of timed) if (s !== ribbons) s.pool.clear();
      ribbons.clear();
      lights.clear();
    },
    /** Makes every mesh draw once with nothing to see, so its buffers exist before the round. */
    warm() {
      for (const s of timed) s.pool.warm();
      streams.warm();
      speedLines.mesh.visible = true;
    },
    dispose() {
      for (const s of timed) s.pool.dispose();
      streams.dispose();
      speedLines.dispose();
      atlas.dispose();
    },
  };
  return kit;
}
