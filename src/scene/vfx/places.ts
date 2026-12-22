import * as T from "three";
import type { GameEvent } from "../../sim/types";
import { terrain } from "../terrain";
import { PALETTE } from "./kit";
import type { Kit } from "./kit";
import { CELL, look } from "./sprites";

const PUFF = look({ cell: [CELL.puffA, CELL.puffB], size: [0.6, 2], vary: 0.35, life: [0.4, 0.75], power: 0.62, additive: 0, alpha: 0.46, drag: 3.4, gravity: -0.4, spin: 0.12, floor: true });
const GRIT = look({ cell: CELL.streak, mode: "streak", size: [0.26, 0.14], vary: 0.4, life: [0.25, 0.55], power: 2.4, color: 0xffd9a0, fade: 0xff7a1c, drag: 2, gravity: 15, floor: true });
const SCRAPE = look({ cell: CELL.streak, mode: "streak", size: [0.26, 0.14], vary: 0.4, life: [0.2, 0.45], power: 2.4, color: 0xcfe0ff, fade: 0x5f95ff, drag: 2.2, gravity: 13, floor: true });
const POP = look({ cell: CELL.star, mode: "pop", size: [0.35, 1], life: 0.34, power: 1.5, color: 0xff3fb8, fade: 0xffe0f6, additive: 0 });
const RAYS = look({ cell: CELL.rays, mode: "pop", size: [0.8, 1.6], life: 0.28, power: 1.6, color: 0xff7fd6 });
const STARS = look({ cell: CELL.flare, size: [0.95, 0.25], vary: 0.4, life: [0.45, 0.8], power: 2.2, color: 0xffd0f2, fade: 0xff4fc0, drag: 1.4, gravity: 10, spin: 0.6, floor: true });
const RUSH = look({ cell: CELL.streak, mode: "streak", size: [0.22, 0.12], vary: 0.5, life: [0.22, 0.4], power: 2.5, drag: 0.6 });
const FLARE = look({ cell: CELL.flare, mode: "pop", size: [0.4, 1], life: 0.26, power: 1.8 });

const PINK = new T.Color(0xff5cc8);

/** What the stage does to a car: a landing, a knock against a wall, a springy bumper, a speed pad. */
export function createPlaces(kit: Kit) {
  const dust = new T.Color(),
    side = new T.Color();

  /** Touching down throws a ring of dust, wider after a longer drop. */
  function land(e: GameEvent) {
    const s = T.MathUtils.clamp((e.speed ?? 6) / 11, 0.25, 1.25),
      w = kit.weight(e.id, undefined, e.x, e.z);
    if (!kit.overFloor(e.x, e.z)) return;
    dust.setHex(kit.frame.theme.rock).lerp(PALETTE.steel, 0.45);
    kit.rings.emit(e.x, 0.07, e.z, {
      from: 1.5, to: 2.8 + 3.6 * s, band: 1.6, life: 0.42 + 0.14 * s, color: dust, power: 1.5, alpha: 0.75, additive: 0.35, rough: true,
    });
    for (let i = kit.some((7 + 11 * s) * w), n = i; i > 0; i--) {
      const a = (i / n) * 6.28 + Math.random() * 0.4,
        v = (5 + Math.random() * 4) * (0.6 + s * 0.6);
      kit.smoke.emit(PUFF, e.x + Math.sin(a) * 1.5, 0.35, e.z + Math.cos(a) * 1.5, Math.sin(a) * v, 0.5, Math.cos(a) * v, { tint: dust, scale: 0.7 + s * 0.45 });
    }
    if (s < 0.55) return;
    for (let i = kit.some(16 * s * w); i > 0; i--) {
      const a = Math.random() * 6.28, v = 4 + Math.random() * 7;
      kit.sparks.emit(GRIT, e.x + Math.sin(a) * 1.3, 0.15, e.z + Math.cos(a) * 1.3, Math.sin(a) * v, 1.5 + Math.random() * 4, Math.cos(a) * v);
    }
    for (let i = kit.some(5 * w); i > 0; i--) {
      const a = Math.random() * 6.28, v = 3 + Math.random() * 4, size = 0.14 + Math.random() * 0.14;
      kit.solids.toss(e.x + Math.sin(a) * 1.4, 0.2, e.z + Math.cos(a) * 1.4, Math.sin(a) * v, 3 + Math.random() * 3, Math.cos(a) * v, {
        life: 0.8, size: [size, size * 1.4, size], taper: 0.4, color: PALETTE.dark,
      });
    }
  }

  /** A knock against something that stands still. Short and harmless. */
  function thud(e: GameEvent) {
    const s = T.MathUtils.clamp((e.speed ?? 8) / 14, 0.3, 1.2),
      w = kit.weight(e.id, undefined, e.x, e.z),
      a = kit.anchors[e.id].z,
      fx = Math.sin(a), fz = -Math.cos(a),
      x = e.x + fx * 1.7, z = e.z + fz * 1.7;
    for (let i = kit.some(14 * s * w); i > 0; i--) {
      const side = (Math.random() - 0.5) * 11, back = 1 + Math.random() * 5;
      kit.sparks.emit(SCRAPE, x, 0.8, z, -fz * side - fx * back, 1.5 + Math.random() * 4, fx * side - fz * back);
    }
    kit.sparks.emit(FLARE, x, 0.9, z, 0, 0, 0, { scale: (2 + s * 1.6) * w, tint: PALETTE.steel, rot: 0.5 });
    dust.setHex(kit.frame.theme.rock).lerp(PALETTE.steel, 0.45);
    for (let i = kit.some(4 * w); i > 0; i--)
      kit.smoke.emit(PUFF, x, 0.5, z, (Math.random() - 0.5) * 4 - fx * 2, 1, (Math.random() - 0.5) * 4 - fz * 2, { tint: dust, scale: 0.7 });
  }

  /** The springy bumper pops like in a pinball machine: a pink star, stars and a wave. */
  function bounce(e: GameEvent) {
    const w = kit.weight(e.id, undefined, e.x, e.z);
    let near = { x: e.x, z: e.z, hx: 0 },
      best = 9;
    for (const s of terrain.solids) {
      const d = Math.hypot(s.x - e.x, s.z - e.z) - s.hx;
      if (s.bouncy && d < best) [near, best] = [s, d];
    }
    const l = Math.hypot(e.x - near.x, e.z - near.z) || 1,
      nx = (e.x - near.x) / l, nz = (e.z - near.z) / l,
      x = near.x + nx * near.hx, z = near.z + nz * near.hx;
    kit.sparks.emit(RAYS, x, 1.1, z, 0, 0, 0, { scale: 4 * w, rot: Math.random() * 6 });
    kit.sparks.emit(POP, x, 1.1, z, 0, 0, 0, { scale: 3.4 * w, rot: Math.random() * 0.6 });
    for (let i = kit.some(12 * w); i > 0; i--) {
      const a = Math.atan2(nx, nz) + (Math.random() - 0.5) * 2.4, v = 5 + Math.random() * 6;
      kit.sparks.emit(STARS, x, 1, z, Math.sin(a) * v, 3 + Math.random() * 5, Math.cos(a) * v);
    }
    kit.rings.emit(near.x, 0.07, near.z, { from: near.hx, to: near.hx + 5, band: 1.3, life: 0.45, color: PINK, power: 1.6, wall: 0.8 });
    kit.rings.emit(x, 1, z, { from: 0.4, to: 2.6 * w, band: 0.6, life: 0.3, color: PALETTE.white, power: 1.4, nx, nz });
    kit.lights.flash(x, 1.3, z, PINK, 2.4 * w, 10, 0.4);
  }

  /** A speed pad: bright lines shoot past the car and a wave runs out behind it. */
  function pad(e: GameEvent) {
    kit.team(e.id, side);
    const a = kit.anchors[e.id].z,
      fx = Math.sin(a), fz = -Math.cos(a),
      w = kit.weight(e.id, undefined, e.x, e.z);
    for (let i = kit.some(34 * w); i > 0; i--) {
      const s = (Math.random() < 0.5 ? -1 : 1) * (1.1 + Math.random() * 1.5),
        ahead = 1 + Math.random() * 4, v = 14 + Math.random() * 10;
      kit.sparks.emit(RUSH, fx * ahead - fz * s, 0.15 + Math.random() * 1.5, fz * ahead + fx * s, -fx * v, 0, -fz * v, {
        anchor: e.id, delay: Math.random() * 0.4, tint: i % 3 ? side : PALETTE.gold,
      });
    }
    kit.rings.emit(e.x, 0.07, e.z, { from: 1.2, to: 5.5, band: 1.5, life: 0.4, color: side, power: 1.5, wall: 0.6 });
    kit.sparks.emit(FLARE, -fx * 1.8, 0.8, -fz * 1.8, 0, 0, 0, { anchor: e.id, scale: 5 * w, tint: side, rot: 0 });
    kit.lights.flash(0, 0.8, 0, side, 1.7 * w, 8, 0.5, e.id);
  }

  return { land, thud, bounce, pad };
}
