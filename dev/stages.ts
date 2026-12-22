/** Test-page helpers for the new stages: places on the floor, a plain floor to test on, a free camera. */
import * as T from "three";
import {
  edgeAfter,
  floorState,
  getStage,
  heightAt,
  outlinesAfter,
  startsOf,
  type Stage,
} from "../src/game";
import type { Car, Game } from "../src/sim/types";

export type Spot = { x: number; z: number; a: number };

/** Metres to the outside of the nearest solid. Below 0 inside one. */
export function solidDistance(stage: Stage, x: number, z: number) {
  let best = 99;
  for (const s of stage.solids) {
    const dx = x - s.x,
      dz = z - s.z;
    if (s.shape === "round") {
      best = Math.min(best, Math.hypot(dx, dz) - s.hx);
      continue;
    }
    const c = Math.cos(s.a),
      n = Math.sin(s.a);
    const px = Math.abs(dx * c + dz * n) - s.hx,
      pz = Math.abs(dz * c - dx * n) - s.hz;
    best = Math.min(
      best,
      Math.hypot(Math.max(px, 0), Math.max(pz, 0)) +
        Math.min(Math.max(px, pz), 0),
    );
  }
  return best;
}

/** Places on one stage, as it is after the collapses so far. */
export function placer(game: Game) {
  const stage = getStage(game.config.arena);
  const fallen = () => floorState(game).fallen;
  const free = (x: number, z: number) =>
    Math.min(edgeAfter(stage, fallen(), x, z), solidDistance(stage, x, z));
  /** Moves a place towards `from` until a car has room there. */
  const settle = (x: number, z: number, from: { x: number; z: number }) => {
    for (let k = 0; k < 40 && free(x, z) < 2.2; k++) {
      x += (from.x - x) * 0.08;
      z += (from.z - z) * 0.08;
    }
    return { x, z };
  };
  /** A place `part` (0 to 1) of the way along route `n`, heading along it. */
  const onLane = (n: number, part: number): Spot => {
    const lane = stage.lanes[n % stage.lanes.length],
      i = Math.min(lane.length - 2, Math.floor((part % 1) * (lane.length - 1))),
      [x, z] = lane[i],
      b = lane[Math.min(lane.length - 1, i + 3)];
    return { x, z, a: Math.atan2(b[0] - x, z - b[1]) };
  };
  /** A place at the edge nearest to `at`. out > 0 is over the edge. Heading along it, or straight out. */
  const atEdge = (at: { x: number; z: number }, out: number, across = false) => {
    let best: Spot & { d: number } = { x: 0, z: 0, a: 0, d: 1e9 };
    for (const { points } of outlinesAfter(stage, fallen()))
      points.forEach(([x, z], i) => {
        const d = Math.hypot(x - at.x, z - at.z);
        if (d >= best.d) return;
        const q = points[(i + 2) % points.length],
          p = points[(i + points.length - 2) % points.length];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
          tx = (q[0] - p[0]) / l,
          tz = (q[1] - p[1]) / l;
        // Try both sides: the floor is where the edge distance grows.
        const side =
          edgeAfter(stage, fallen(), x + tz * 2, z - tx * 2) >
          edgeAfter(stage, fallen(), x - tz * 2, z + tx * 2)
            ? -1
            : 1;
        const nx = tz * side,
          nz = -tx * side;
        best = {
          x: x + nx * out,
          z: z + nz * out,
          a: across ? Math.atan2(nx, -nz) : Math.atan2(tx, -tz),
          d,
        };
      });
    return best;
  };
  return { stage, free, settle, onLane, atEdge, starts: startsOf(game.config.arena) };
}

/** Lets a hand-placed car follow the floor: it climbs, and it drops over ledges with gravity. */
export function createRide() {
  const speed = new Float32Array(8);
  return (stage: Stage, c: Car, dt: number) => {
    const floor = heightAt(stage, c.x, c.z);
    if (c.y > floor + 0.35) c.air = true;
    if (!c.air) {
      c.y = floor;
      speed[c.id] = 0;
      return;
    }
    speed[c.id] -= 22 * dt;
    c.y += speed[c.id] * dt;
    if (c.y > floor) return;
    c.y = floor;
    c.air = false;
    speed[c.id] = 0;
  };
}

/** A grey floor with a metre grid, ledges and solids, to test on before an arena has its own graphics. */
export function plainFloor(game: Game) {
  const stage = getStage(game.config.arena),
    { fallen } = floorState(game),
    { grid: g } = stage,
    b = stage.bounds;
  const root = new T.Group(),
    step = 0.5,
    nx = Math.ceil((b.maxX - b.minX) / step),
    nz = Math.ceil((b.maxZ - b.minZ) / step);
  const at: number[] = [],
    index: number[] = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = b.minX + i * step,
        z = b.minZ + j * step;
      at.push(x, heightAt(stage, x, z), z);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      if (
        edgeAfter(stage, fallen, b.minX + (i + 0.5) * step, b.minZ + (j + 0.5) * step) < 0
      )
        continue;
      const k = j * (nx + 1) + i;
      index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
  const floor = new T.BufferGeometry();
  floor.setAttribute("position", new T.Float32BufferAttribute(at, 3));
  floor.setIndex(index);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader:
      "varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec3 vP; void main() {
      vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.y < 0.) n = -n;
      vec2 g = abs(fract(vP.xz / 4. + .5) - .5) * 4., w = fwidth(vP.xz);
      float line = 1. - min(smoothstep(0., w.x + .04, g.x), smoothstep(0., w.y + .04, g.y));
      gl_FragColor = vec4(vec3(.05, .06, .09) * (.5 + 1.2 * max(0., dot(n, normalize(vec3(.6, .7, .3))))) + vec3(.03, .06, .09) * line + vec3(.03, .02, .0) * max(vP.y, 0.), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  root.add(new T.Mesh(floor, material));
  const paint = new T.MeshBasicMaterial({ color: 0x5a6078 }),
    lines = new T.MeshBasicMaterial({ color: 0xffa040 });
  for (const s of stage.solids) {
    const m = new T.Mesh(
      s.shape === "round"
        ? new T.CylinderGeometry(s.hx, s.hx, s.h, 20)
        : new T.BoxGeometry(s.hx * 2, s.h, s.hz * 2),
      paint,
    );
    m.position.set(s.x, heightAt(stage, s.x, s.z) + s.h / 2, s.z);
    m.rotation.y = -s.a;
    root.add(m);
  }
  for (const { points } of outlinesAfter(stage, fallen)) {
    const l = new T.CatmullRomCurve3(
      points.map(([x, z]) => new T.Vector3(x, heightAt(stage, x, z) + 0.05, z)),
      true,
    );
    root.add(new T.Mesh(new T.TubeGeometry(l, points.length, 0.12, 4, true), lines));
  }
  root.name = "plain";
  root.userData.step = g.step;
  return root;
}

export type FreeView = { from: T.Vector3; to: T.Vector3; fov: number };

/** Holds the camera of the engine at a fixed place, whatever the camera rig wants. */
export function holdCamera(camera: T.PerspectiveCamera, view: () => FreeView) {
  const write = T.PerspectiveCamera.prototype.updateMatrixWorld;
  let busy = false;
  camera.updateMatrixWorld = function (force) {
    if (!busy) {
      busy = true;
      const { from, to, fov } = view();
      if (this.view?.enabled) this.clearViewOffset();
      this.fov = fov;
      this.position.copy(from);
      this.up.set(0, 1, 0);
      this.lookAt(to);
      this.far = 900;
      this.updateProjectionMatrix();
      busy = false;
    }
    write.call(this, force);
  };
}

/** A high oblique view that just holds the whole stage. */
export function wholeView(
  stage: Stage,
  aspect: number,
  tilt: number,
  turn: number,
  zoom: number,
): FreeView {
  const b = stage.bounds,
    fov = 34,
    half = Math.tan((fov * Math.PI) / 360);
  const to = new T.Vector3((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
  const s = Math.sin(tilt),
    c = Math.cos(tilt);
  const out = new T.Vector3(Math.sin(turn) * c, s, Math.cos(turn) * c),
    right = new T.Vector3(Math.cos(turn), 0, -Math.sin(turn)),
    up = new T.Vector3().crossVectors(out, right);
  // The distance at which every corner of the bounds is inside the picture.
  let d = 0;
  const p = new T.Vector3();
  for (const x of [b.minX, b.maxX])
    for (const z of [b.minZ, b.maxZ]) {
      p.set(x, 0, z).sub(to);
      const near = p.dot(out);
      d = Math.max(
        d,
        near + Math.abs(p.dot(right)) / (half * aspect),
        near + Math.abs(p.dot(up)) / half,
      );
    }
  return { from: out.multiplyScalar((d * 0.94) / zoom).add(to), to, fov };
}
