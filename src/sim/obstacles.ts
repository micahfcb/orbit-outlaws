/** What a car does at things that stand still: solids, ledges, barriers, pads, open edges. */
import { fromSolid, groundOf, off, towardRoom } from "./ground.ts";
import { clamp, facing } from "./maths.ts";
import { BUMPER_SPEED, CLIMB, DT, OVERHANG, PAD, RADIUS } from "./rules.ts";
import type { Grid, Pad, Solid, Stage } from "./stage.ts";
import { blend } from "./stages/build.ts";
import { heightAt } from "./stages/lookup.ts";
import { emit, shover, stateOf, type Hidden } from "./state.ts";
import type { Car, Game } from "./types.ts";

/** A softer touch makes no event. */
const KNOCK = 4;
/** Turn along a wall, in radians per second. */
const SWING = 2.6;

/**
 * Stops a car at something that stands still. (nx, nz) points away from it. The speed
 * towards it becomes a bounce, and the nose swings along it, so nobody gets stuck.
 */
function stop(
  game: Game,
  c: Car,
  h: Hidden,
  nx: number,
  nz: number,
  bounce: number,
  /** Least speed at which it throws the car back. */
  spring = 0,
) {
  const into = -(c.vx * nx + c.vz * nz);
  if (into > 0) {
    c.vx += nx * into * (1 + bounce);
    c.vz += nz * into * (1 + bounce);
    const kick = -(h.kickX * nx + h.kickZ * nz);
    if (kick > 0) {
      h.kickX += nx * kick * (1 + bounce);
      h.kickZ += nz * kick * (1 + bounce);
    }
  }
  if (spring) {
    const more = Math.max(0, spring - (c.vx * nx + c.vz * nz));
    c.vx += nx * more;
    c.vz += nz * more;
    h.kickX += nx * more;
    h.kickZ += nz * more;
    h.carriedAt = game.time;
  }
  const fresh = game.time - h.leanedAt > 0.4;
  h.leanedAt = game.time;
  if (fresh) {
    h.pinnedAt = game.time;
    h.knock = 0;
  }
  // A car that rubs along a wall is quiet, until something throws it against it.
  const loud = into > h.knock + KNOCK;
  if (loud) h.knock = into;
  if (game.winner === null && (spring ? fresh : loud))
    emit(game, c, spring ? "bounce" : "thud", { speed: Math.max(0, into) });
  if (c.hp > 0 && c.freeze <= 0 && facing(c.a, nx, nz) < -0.2) {
    // The side is chosen once, or a corner would turn it to and fro.
    if (!h.lean || (fresh && game.time - h.leanSince > 1.5)) {
      // The curb knows on which side the floor ends.
      h.lean =
        Math.sign(h.guide) || (facing(c.a + Math.PI / 2, nx, nz) >= 0 ? 1 : -1);
      h.leanSince = game.time;
    }
    const push = 1 + clamp(game.time - h.leanSince - 0.3, 0, 1);
    c.a += h.lean * SWING * push * DT;
  }
}

function meetSolids(game: Game, c: Car, h: Hidden, solids: readonly Solid[]) {
  for (const s of solids) {
    const far = s.hx + s.hz + RADIUS;
    if (Math.abs(c.x - s.x) > far || Math.abs(c.z - s.z) > far) continue;
    const d = fromSolid(s, c.x, c.z);
    if (d >= RADIUS) continue;
    const { x: nx, z: nz } = off;
    c.x += nx * (RADIUS - d);
    c.z += nz * (RADIUS - d);
    stop(game, c, h, nx, nz, 0.45, s.bouncy ? BUMPER_SPEED : 0);
  }
}

const AROUND = Array.from({ length: 8 }, (_, k) => {
  const t = (k * Math.PI) / 4;
  return [Math.cos(t), Math.sin(t)] as const;
});
/** From below, a ledge is a wall. */
function meetLedges(game: Game, c: Car, h: Hidden, stage: Stage) {
  const g = stage.grid;
  // Only where the floor around the car is much higher than its wheels.
  const i =
    Math.round((c.z - g.z0) / g.step) * g.nx +
    Math.round((c.x - g.x0) / g.step);
  const top = c.y + CLIMB + RADIUS * 0.3,
    y = g.height;
  const w = g.nx * 2;
  if (
    !(
      y[i - 2] > top ||
      y[i + 2] > top ||
      y[i - w] > top ||
      y[i + w] > top ||
      y[i - w - 2] > top ||
      y[i - w + 2] > top ||
      y[i + w - 2] > top ||
      y[i + w + 2] > top
    )
  )
    return;
  let nx = 0,
    nz = 0;
  for (const [dx, dz] of AROUND)
    if (heightAt(stage, c.x + dx * RADIUS, c.z + dz * RADIUS) > top) {
      nx -= dx;
      nz -= dz;
    }
  const l = Math.sqrt(nx * nx + nz * nz);
  if (l < 0.01) return;
  nx /= l;
  nz /= l;
  // Out of the wall, a little per tick.
  c.x += nx * 0.1;
  c.z += nz * 0.1;
  stop(game, c, h, nx, nz, 0.35);
}

/** A painted strip that drives every car along. The speed gained fades like a shove. */
function ridePads(game: Game, c: Car, h: Hidden, pads: readonly Pad[]) {
  // After the result the pads are off, so that everybody comes to rest.
  if (c.air || game.winner !== null) return;
  for (const p of pads) {
    const dx = c.x - p.x,
      dz = c.z - p.z;
    if (Math.abs(dx) + Math.abs(dz) > p.hx + p.hz + 2) continue;
    const sin = Math.sin(p.a),
      cos = Math.cos(p.a);
    if (
      Math.abs(dx * cos + dz * sin) > p.hx ||
      Math.abs(dz * cos - dx * sin) > p.hz
    )
      continue;
    // Whoever comes from the wrong side just drives over it.
    if (Math.cos(c.a - p.a) < -0.2) continue;
    const along = c.vx * sin - c.vz * cos;
    if (game.time - h.paddedAt > 0.5) emit(game, c, "pad", { speed: along });
    h.paddedAt = h.carriedAt = game.time;
    const more = clamp(PAD.speed - along, 0, PAD.push * DT);
    c.vx += sin * more;
    c.vz -= cos * more;
    h.kickX += sin * more;
    h.kickZ -= cos * more;
  }
}

/** Keeps a car on the floor. It moves at most `most` metres. */
export function holdInside(
  game: Game,
  c: Car,
  h: Hidden,
  grid: Grid,
  edge: Float32Array,
  bounce: number,
  most = Infinity,
) {
  // Twice, for corners.
  for (let k = 0; k < 2; k++) {
    const d = blend(grid, edge, c.x, c.z);
    if (d >= RADIUS) return;
    const { x: nx, z: nz } = towardRoom(grid, edge, c.x, c.z);
    const back = Math.min(most, RADIUS - d);
    c.x += nx * back;
    c.z += nz * back;
    stop(game, c, h, nx, nz, bounce);
  }
}

export function meetGround(game: Game) {
  const { cars } = stateOf(game),
    { stage, grid, now } = groundOf(game),
    { walls } = game.config;
  for (const c of game.cars) {
    if (c.fallen) continue;
    const h = cars[c.id];
    if (stage.pads.length) ridePads(game, c, h, stage.pads);
    meetSolids(game, c, h, stage.solids);
    if (stage.ledges.length) meetLedges(game, c, h, stage);
    if (walls) holdInside(game, c, h, grid, now.edge, 0.65);
    else if (
      game.winner === null &&
      blend(grid, now.edge, c.x, c.z) < -OVERHANG
    ) {
      c.fallen = true;
      c.boosting = false;
      c.fuel = 0;
      const sourceId = shover(game, c);
      emit(game, c, "fall", sourceId === undefined ? undefined : { sourceId });
    }
  }
}
