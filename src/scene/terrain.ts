/**
 * The floor as the engine, the cars and the effects see it: how high, how steep, how far to the edge,
 * what stands in the way. The engine points it at the round once per frame, before anything else.
 *
 * Shaders read the same facts from one small picture: include TERRAIN and pass `terrain.uniforms`.
 * It never changes size, so a new stage or a collapse uploads numbers and builds nothing.
 */
import * as T from "three";
import {
  arenaInfo,
  edgeAfter,
  floorState,
  getStage,
  heightAt,
  type Solid,
  type Stage,
} from "../game";
import type { Config, Game } from "../sim/types";
import { USE_STAGES } from "./contract";

/** Size of the picture. One texel is one metre. Large enough for every stage. */
const WIDE = 192,
  DEEP = 176;
/** A bigger step than this between two nearby places is a ledge, not a slope. */
const STEP_UP = 0.7;

/** vec2 terrain(p): x = height of the floor, y = metres to its edge, below 0 where there is no floor. */
export const TERRAIN = /* glsl */ `
uniform sampler2D uTerrain;
uniform vec4 uTerrainBox;
vec2 terrain(vec2 p) { return texture2D(uTerrain, (p - uTerrainBox.xy) * uTerrainBox.zw).xy; }
`;

const clamp = T.MathUtils.clamp;
const half = T.DataUtils.toHalfFloat;

/** Where a flat ray enters and leaves the outline of a solid, grown by `grow`. Null = it misses. */
const hit = { near: 0, far: 0 };
function cross(
  s: Solid,
  grow: number,
  x: number,
  z: number,
  dx: number,
  dz: number,
) {
  const ox = x - s.x,
    oz = z - s.z;
  if (s.shape === "round") {
    const along = ox * dx + oz * dz,
      left = along * along - (ox * ox + oz * oz) + (s.hx + grow) ** 2;
    if (left <= 0) return null;
    const root = Math.sqrt(left);
    hit.near = -along - root;
    hit.far = -along + root;
  } else {
    const c = Math.cos(s.a),
      n = Math.sin(s.a);
    hit.near = -Infinity;
    hit.far = Infinity;
    for (let k = 0; k < 2; k++) {
      const p = k ? oz * c - ox * n : ox * c + oz * n,
        d = k ? dz * c - dx * n : dx * c + dz * n,
        size = (k ? s.hz : s.hx) + grow;
      if (Math.abs(d) < 1e-6) {
        if (Math.abs(p) > size) return null;
        continue;
      }
      const a = (-size - p) / d,
        b = (size - p) / d;
      hit.near = Math.max(hit.near, Math.min(a, b));
      hit.far = Math.min(hit.far, Math.max(a, b));
    }
    if (hit.near >= hit.far) return null;
  }
  // A car that touches the thing is not behind it when the view leads away from it.
  return hit.far > (hit.near < 0 ? 1.2 : 0) ? hit : null;
}

/** Holds the place until the first round. Building a real stage takes time, and it may be the wrong one. */
const NOWHERE: Stage = {
  arena: "lava",
  bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
  outlines: [],
  ledges: [],
  solids: [],
  pads: [],
  lanes: [],
  grid: {
    x0: -1,
    z0: -1,
    step: 2,
    nx: 2,
    nz: 2,
    edge: new Float32Array(4),
    height: new Float32Array(4),
    phase: new Uint8Array(4),
  },
};

function createTerrain() {
  const data = new Uint16Array(WIDE * DEEP * 4);
  const picture = new T.DataTexture(
    data,
    WIDE,
    DEEP,
    T.RGBAFormat,
    T.HalfFloatType,
  );
  picture.minFilter = picture.magFilter = T.LinearFilter;
  const box = new T.Vector4();
  let stage = NOWHERE,
    config: Config | null = null,
    outer = 0,
    inner = 0;

  const self = {
    uniforms: { uTerrain: { value: picture }, uTerrainBox: { value: box } },
    /** True on the old circle, which goes away with USE_STAGES. */
    round: !USE_STAGES,
    get stage() {
      return stage;
    },
    fallen: 0,
    /** The phase that shakes now, 0 = none. */
    warning: 0,
    get solids(): Solid[] {
      return self.round ? [] : stage.solids;
    },

    height: (x: number, z: number) =>
      self.round ? 0 : heightAt(stage, x, z),
    /** Metres to the edge of the floor as it is now. Below 0 where there is none. */
    edge(x: number, z: number) {
      if (!self.round) return edgeAfter(stage, self.fallen, x, z);
      const r = Math.hypot(x, z);
      return Math.min(outer - r, inner ? r - inner : 99);
    },
    /** Middle and half length of the whole floor. */
    span() {
      if (self.round) return { x: 0, z: 0, radius: outer };
      const b = stage.bounds;
      return {
        x: (b.minX + b.maxX) / 2,
        z: (b.minZ + b.maxZ) / 2,
        radius: Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2,
      };
    },
    onFloor: (x: number, z: number) => self.edge(x, z) > 0,
    /** Shared result: read it before the next call. Unit vector from a place to the nearest edge. */
    toEdge(x: number, z: number) {
      const s = 0.8;
      let dx = self.edge(x - s, z) - self.edge(x + s, z),
        dz = self.edge(x, z - s) - self.edge(x, z + s);
      const l = Math.hypot(dx, dz);
      if (l < 0.05) [dx, dz] = [1, 0];
      else {
        dx /= l;
        dz /= l;
      }
      way.x = dx;
      way.z = dz;
      return way;
    },
    /**
     * How the floor rises under a car, in metres per metre: `along` its nose, `across` to its right.
     * Measured between the axles and wheels, so the metre grid of the floor does not show. A ledge
     * beside or ahead does not count.
     */
    incline(x: number, z: number, heading: number) {
      tilt.along = tilt.across = 0;
      if (self.round) return tilt;
      const here = heightAt(stage, x, z),
        fx = Math.sin(heading),
        fz = -Math.cos(heading);
      const rise = (dx: number, dz: number, reach: number) => {
        const on = heightAt(stage, x + dx * reach, z + dz * reach) - here,
          back = here - heightAt(stage, x - dx * reach, z - dz * reach),
          a = Math.abs(on) < STEP_UP,
          b = Math.abs(back) < STEP_UP;
        return a && b
          ? (on + back) / (2 * reach)
          : a
            ? on / reach
            : b
              ? back / reach
              : 0;
      };
      tilt.along = clamp(rise(fx, fz, 1.4), -0.5, 0.5);
      tilt.across = clamp(rise(-fz, fx, 1.2), -0.5, 0.5);
      return tilt;
    },
    /**
     * What stands between a point at height `eye` and a camera in the flat direction (dx, dz).
     * `slope` = how steeply the view must rise to clear it, `free` = metres to the first thing that
     * is too tall for the slope `most`. Shared result.
     */
    view(
      x: number,
      eye: number,
      z: number,
      dx: number,
      dz: number,
      reach: number,
      most: number,
      wall: number,
    ) {
      sight.slope = -Infinity;
      sight.free = Infinity;
      const block = (d: number, top: number) => {
        const slope = (top - eye) / Math.max(d, 0.1);
        if (slope <= most) sight.slope = Math.max(sight.slope, slope);
        else if (d < sight.free) sight.free = d;
      };
      if (!self.round) {
        // Hills and upper decks. Their tops need a little air, or the picture skims the floor.
        for (let d = 1.5; d < reach + 1; d += 0.75) {
          const px = x + dx * d,
            pz = z + dz * d;
          if (self.edge(px, pz) > -0.5)
            // Only a solid may pull the camera in. Over a ledge it can always climb.
            sight.slope = Math.max(
              sight.slope,
              Math.min(
                most,
                (heightAt(stage, px, pz) + 0.35 + Math.min(1, d * 0.12) - eye) / d,
              ),
            );
        }
        for (const s of stage.solids) {
          const h = cross(s, 0.8, x, z, dx, dz);
          if (h && h.near < reach)
            block(
              Math.max(h.near, 0.1),
              heightAt(stage, s.x, s.z) + s.h + 0.5,
            );
        }
      }
      if (wall) {
        // Walls stand on the edge. Find it in steps, then exactly.
        let from = 0;
        for (let d = 0.8; d < reach + 0.8; d += 0.8) {
          if (self.edge(x + dx * d, z + dz * d) > 0) {
            from = d;
            continue;
          }
          let to = d;
          for (let k = 0; k < 7; k++) {
            const m = (from + to) / 2;
            if (self.edge(x + dx * m, z + dz * m) > 0) from = m;
            else to = m;
          }
          if (from < reach)
            // A wall right behind the car would call for a view from straight above.
            sight.slope = Math.max(
              sight.slope,
              Math.min(
                most,
                (self.height(x + dx * from, z + dz * from) + wall - eye) /
                  Math.max(from, 0.1),
              ),
            );
          break;
        }
      }
      return sight;
    },
    /** Metres to the first solid that is too tall for the slope `most`. The cheap part of `view`. */
    free(x: number, eye: number, z: number, dx: number, dz: number, reach: number, most: number) {
      let free = Infinity;
      if (self.round) return free;
      for (const s of stage.solids) {
        const h = cross(s, 0.8, x, z, dx, dz);
        if (!h || h.near >= Math.min(reach, free)) continue;
        const d = Math.max(h.near, 0.1);
        if (heightAt(stage, s.x, s.z) + s.h + 0.5 - eye > most * d) free = d;
      }
      return free;
    },
    /** Moves a point out of any solid it is in or nearly in. */
    pushOut(p: T.Vector3, room: number) {
      if (self.round) return;
      for (const s of stage.solids) {
        if (p.y > heightAt(stage, s.x, s.z) + s.h + room) continue;
        const ox = p.x - s.x,
          oz = p.z - s.z;
        if (s.shape === "round") {
          const d = Math.hypot(ox, oz) || 1,
            want = s.hx + room;
          if (d < want) {
            p.x = s.x + (ox / d) * want;
            p.z = s.z + (oz / d) * want;
          }
          continue;
        }
        const c = Math.cos(s.a),
          n = Math.sin(s.a),
          px = ox * c + oz * n,
          pz = oz * c - ox * n;
        const ex = s.hx + room - Math.abs(px),
          ez = s.hz + room - Math.abs(pz);
        if (ex <= 0 || ez <= 0) continue;
        const mx = ex < ez ? Math.sign(px || 1) * ex : 0,
          mz = ex < ez ? 0 : Math.sign(pz || 1) * ez;
        p.x += mx * c - mz * n;
        p.z += mx * n + mz * c;
      }
    },

    /** Points everything at the floor of this round as it is now. Cheap when nothing changed. */
    use(game: Game) {
      if (self.round) {
        const info = arenaInfo(game);
        // On the circle, the "phase" is the radius that will be left.
        self.warning = info.warning;
        if (info.outer === outer && info.inner === inner && config) return;
        self.fallen = game.config.arena === config?.arena && info.outer < outer ? self.fallen + 1 : 0;
        outer = info.outer;
        inner = info.inner;
        config = game.config;
        paint(-WIDE / 2, -DEEP / 2);
        return;
      }
      const { fallen, warning } = floorState(game);
      self.warning = warning;
      const next = getStage(game.config.arena);
      if (next === stage && fallen === self.fallen && config) return;
      const moved = next !== stage || !config;
      stage = next;
      self.fallen = fallen;
      config = game.config;
      if (moved) {
        const b = stage.bounds;
        paint(
          Math.round((b.minX + b.maxX - WIDE) / 2),
          Math.round((b.minZ + b.maxZ - DEEP) / 2),
        );
      } else paintEdge();
    },
    /** Works out the floor after each collapse ahead of time, one per step. */
    *prepare(game: Game) {
      if (self.round || game.config.walls) return;
      const s = getStage(game.config.arena);
      for (let n = 1; n <= (s.collapse?.count ?? 0); n++) {
        edgeAfter(s, n, 0, 0);
        yield;
      }
    },
  };

  function paint(x0: number, z0: number) {
    // Texel centres lie on whole metres, like the samples of the stage.
    box.set(x0 - 0.5, z0 - 0.5, 1 / WIDE, 1 / DEEP);
    for (let j = 0, i = 0; j < DEEP; j++)
      for (let k = 0; k < WIDE; k++, i += 4) {
        const x = x0 + k,
          z = z0 + j;
        data[i] = half(self.round ? 0 : heightAt(stage, x, z));
        data[i + 1] = half(self.edge(x, z));
      }
    picture.needsUpdate = true;
  }
  function paintEdge() {
    const x0 = box.x + 0.5,
      z0 = box.y + 0.5;
    for (let j = 0, i = 1; j < DEEP; j++)
      for (let k = 0; k < WIDE; k++, i += 4)
        data[i] = half(self.edge(x0 + k, z0 + j));
    picture.needsUpdate = true;
  }
  return self;
}
const way = { x: 0, z: 0 },
  tilt = { along: 0, across: 0 },
  sight = { slope: 0, free: 0 };

/** One floor is in play at a time, so there is one of these. */
export const terrain = createTerrain();
export type Terrain = typeof terrain;
