import type * as T from "three";
import type { Arena } from "../../../sim/types";
import { random } from "../../paint";
import { at, FIX, Kit, TAU } from "../kit";
import type { Look } from "../looks";
import * as S from "../structures";
import type { Land } from "./land";

type Place = {
  draw: S.Sculpt;
  /** How many, metres outside the edge, height range. */
  count: number;
  from: number;
  to: number;
  low: number;
  high: number;
  island?: number;
  sink?: number;
};
const place = (
  draw: S.Sculpt,
  count: number,
  from: number,
  to: number,
  low: number,
  high: number,
  island = 0,
  sink = 2,
): Place => ({ draw, count, from, to, low, high, island, sink });

/**
 * What stands around each stage. The first entry is its landmark: three giants on the horizon,
 * so one is in view from most of the floor. The others give rhythm along the edge.
 */
const SETS: Record<Arena, Place[]> = {
  lava: [
    place(S.volcano, 4, 50, 84, 66, 84, 0, 46),
    place(S.mesa, 5, 36, 52, 14, 20, 0, 6),
    place(S.stoneArch, 5, 11, 15, 10, 13, 0, 2),
    place(S.spire, 10, 12, 30, 9, 18, 0, 4),
    place(S.columns, 9, 9, 16, 5, 9, 0.62, 1.5),
  ],
  ice: [
    place(S.cathedral, 3, 34, 48, 38, 50, 0.6, 5),
    place(S.crystals, 14, 10, 24, 8, 16, 0.4, 2),
    place(S.crystals, 6, 60, 90, 62, 84, 0, 46),
  ],
  crumble: [
    place(S.crane, 3, 24, 34, 38, 48, 0.3, 4),
    place(S.crane, 3, 34, 56, 20, 28, 0.3, 3),
    place(S.depot, 9, 10, 20, 6, 10, 0.72, 1.6),
  ],
  solar: [
    place(S.arches, 4, 30, 50, 32, 46, 0, 6),
    place(S.sunDial, 11, 10, 22, 9, 15, 0.36, 1.5),
  ],
  glacier: [
    place(S.serac, 4, 36, 56, 38, 54, 0.5, 5),
    place(S.serac, 7, 12, 26, 11, 20, 0.62, 2.5),
    place(S.iceBridge, 5, 13, 26, 12, 17, 0, 3),
  ],
  meteor: [
    place(S.mine, 3, 28, 40, 28, 36, 0, 0),
    place(S.boulder, 14, 10, 50, 6, 20, 0, -3),
  ],
  reactor: [
    place(S.coolingTower, 4, 28, 48, 34, 50, 0.4, 5),
    place(S.coil, 10, 10, 18, 9, 14, 0.42, 1.5),
  ],
  comet: [
    place(S.gate, 3, 24, 34, 32, 42, 0, 3),
    place(S.gate, 6, 12, 20, 13, 18, 0, 2),
    place(S.comet, 9, 16, 56, 14, 28, 0, 0),
  ],
  eclipse: [
    place(S.crescent, 4, 28, 48, 34, 50, 0.3, 4),
    place(S.obelisk, 12, 9, 18, 9, 15, 0.28, 1.5),
  ],
  core: [
    place(S.claws, 4, 26, 40, 26, 38, 0.42, 3),
    place(S.claws, 4, 13, 20, 12, 16, 0.42, 2),
    place(S.coil, 8, 10, 17, 8, 12, 0.42, 1.5),
  ],
  frost: [
    place(S.pine, 3, 24, 34, 32, 42, 0.44, 3),
    place(S.pine, 20, 9, 26, 8, 15, 0.44, 1.8),
    place(S.flower, 6, 11, 20, 7, 11, 0.5, 1.5),
    place(S.crystals, 5, 56, 84, 60, 78, 0, 46),
  ],
  void: [
    place(S.portal, 3, 24, 38, 34, 46, 0, 3),
    place(S.portal, 3, 20, 40, 16, 22, 0, 2),
    place(S.talon, 13, 9, 20, 9, 16, 0, 3),
  ],
};
export const SECTORS = 6;

/**
 * All scenery of a stage, placed by its distance to the real edge and cut into sectors, so the
 * camera only draws what it can see. It stops after each piece, to spread the work over frames.
 */
export function* buildScenery(
  arena: Arena,
  look: Look,
  land: Land,
): Generator<void, T.BufferGeometry[]> {
  const rand = random(977 + arena.length * 31 + arena.charCodeAt(0) * 7);
  const { bounds, grid } = land.stage;
  const cx = (bounds.minX + bounds.maxX) / 2,
    cz = (bounds.minZ + bounds.maxZ) / 2;
  const kits = Array.from({ length: SECTORS }, () => new Kit());
  const kitAt = (a: number) =>
    kits[Math.floor((((a % TAU) + TAU) % TAU) / (TAU / SECTORS)) % SECTORS];
  const edge: [number, number, number][] = [];
  for (const line of land.edges)
    if (!line.born && !line.pit)
      line.x.forEach((x, i) => edge.push([x, line.z[i], line.y[i]]));
  const near = (x: number, z: number) => {
    let best = 1e9,
      y = 0;
    for (const p of edge) {
      const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d < best) {
        best = d;
        y = p[2];
      }
    }
    return { d: Math.sqrt(best), y };
  };
  /** Comes in from far away along an angle until the edge is `want` metres off. */
  const outside = (a: number, want: number) => {
    let r = 260,
      y = 0;
    for (let i = 0; i < 12; i++) {
      const n = near(cx + Math.sin(a) * r, cz + Math.cos(a) * r);
      y = n.y;
      r -= (n.d - want) * 0.95;
      if (Math.abs(n.d - want) < 0.5) break;
    }
    return { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, y };
  };
  for (const [k, set] of SETS[arena].entries())
    for (let i = 0; i < set.count; i++) {
      // The landmarks stand at fixed places, so every round opens on one.
      const jitter = k ? (rand() - 0.5) * 0.5 : 0;
      const a = ((i + 0.5 * (k % 2) + jitter) / set.count) * TAU + 1.32;
      const o = outside(a, S.between(rand, set.from, set.to)),
        h = S.between(rand, set.low, set.high),
        kit = kitAt(a);
      // Structures face the stage: their +z looks at the middle.
      kit.place(
        at(o.x, o.y * 0.8 - (set.sink ?? 0) - rand() * 1.5, o.z, a + Math.PI + (rand() - 0.5) * 0.5),
      );
      kit.detail(k && i % 3 === 2 ? "fine" : "all");
      if (set.island) S.island(kit, look, rand, h * set.island);
      set.draw(kit, look, rand, h);
      yield;
    }
  // Something rises in the big bays of the outline too. It stays lower than the view over the floor.
  const bays: { x: number; z: number; d: number }[] = [];
  for (let iz = 2; iz < grid.nz - 2; iz += 3)
    for (let ix = 2; ix < grid.nx - 2; ix += 3) {
      const x = grid.x0 + ix,
        z = grid.z0 + iz,
        d = -grid.edge[iz * grid.nx + ix];
      if (d < 9) continue;
      const pit = land.edges.some((l) => l.pit && !l.born && l.x.some((v, i) => Math.hypot(v - x, l.z[i] - z) < d + 1));
      if (!pit) bays.push({ x, z, d });
    }
  bays.sort((a, b) => b.d - a.d);
  const chosen: typeof bays = [];
  for (const b of bays)
    if (chosen.length < 5 && chosen.every((c) => Math.hypot(c.x - b.x, c.z - b.z) > 24)) chosen.push(b);
  const small = SETS[arena][SETS[arena].length > 2 && arena !== "ice" && arena !== "frost" ? 2 : 1];
  for (const b of chosen) {
    const a = Math.atan2(b.x - cx, b.z - cz),
      h = Math.min(b.d * 0.8, 9);
    const kit = kitAt(a);
    kit.detail("all").place(at(b.x, near(b.x, b.z).y * 0.8 - 3.5 - rand() * 2, b.z, rand() * TAU));
    S.island(kit, look, rand, h * 0.62);
    small.draw(kit, look, rand, h);
    yield;
  }
  if (arena === "comet") yield* ribbon();
  /** A ribbon of light that swings around the whole speedway. */
  function* ribbon(): Generator<void> {
    const steps = 132;
    const path = Array.from({ length: steps }, (_, i) => {
      const a = (i / steps) * TAU,
        o = outside(a, 12 + 3 * Math.sin(a * 2));
      return [o.x, 5.5 + 4 * Math.sin(a * 3 + 1), o.z] as const;
    });
    yield;
    const point = (i: number, o: number, up = 0): [number, number, number] => {
      const f = Math.floor(i),
        p = path[f % steps],
        q = path[(f + 1) % steps],
        t = i - f;
      const x = p[0] + (q[0] - p[0]) * t,
        z = p[2] + (q[2] - p[2]) * t,
        l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
      return [x + ((q[2] - p[2]) / l) * o, p[1] + (q[1] - p[1]) * t + up, z - ((q[0] - p[0]) / l) * o];
    };
    for (let i = 0; i < steps; i += 4) {
      const kit = kitAt(((i + 2) / steps) * TAU);
      kit.detail("all").place(at(0, 0, 0));
      const run = (o: number, up: number) => Array.from({ length: 5 }, (_, k) => point(i + k, o, up));
      kit.paint({ color: look.rock, color2: look.rock2, y0: 0, y1: 10, gloss: 1 });
      kit.tube(run(-1.1, 0), 0.2, 4).tube(run(1.1, 0.35), 0.2, 4);
      for (let k = 0; k < 4; k++) {
        kit.paint({ color: (i + k) % 3 ? look.rim : 0xb48cff, glow: 1, pulse: 0.02 + (((i + k) * 3) % 40) / 41 });
        const q = [point(i + k, -0.8), point(i + k + 0.62, -0.8), point(i + k + 0.62, 0.8, 0.26), point(i + k, 0.8, 0.26)];
        kit.quad(q[0], q[1], q[2], q[3]).quad(q[3], q[2], q[1], q[0]);
      }
      if (i % 16 === 0) yield;
    }
  }
  // Floating pieces turn slowly around the platform, below and beside it.
  const icy = ["ice", "frost", "floes"].includes(look.surface);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU + rand() * 0.1,
      o = outside(a, S.between(rand, 6, 40)),
      kit = kitAt(a);
    const y = i % 4 === 0 ? S.between(rand, 2, 11) : S.between(rand, -13, -2.5);
    const s = i % 4 === 0 ? S.between(rand, 0.4, 1.1) : S.between(rand, 0.8, 2.8);
    kit.detail(i % 4 === 0 ? "all" : "fine").place(at(o.x, y, o.z, rand() * 6)).move(o.x, y, FIX.float, o.z);
    kit.paint({ color: look.rock, color2: look.rock2, y0: -1, y1: 1, crack: 0.8, clear: icy ? 0.6 : 0, gloss: icy ? 0.8 : 0.2 });
    if (arena === "crumble" || arena === "reactor" || arena === "core") kit.box(s * 1.7, s * 0.5, s * 1.4, s * 0.12);
    else kit.rock([s, s * 0.75, s * 0.85], 1, rand, 0.25);
    kit.move(0, 0, FIX.none, 0);
    if (i % 8 === 7) yield;
  }
  const sectors: T.BufferGeometry[] = [];
  for (const kit of kits) {
    sectors.push(kit.geometry());
    yield;
  }
  return sectors;
}
