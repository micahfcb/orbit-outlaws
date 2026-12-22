import * as T from "three";
import type { GameEvent } from "../../sim/types";
import { PALETTE } from "./kit";
import type { Kit } from "./kit";
import { CELL, look } from "./sprites";
import { STREAM } from "./streams";

const BLAST = look({ cell: CELL.star, mode: "pop", size: [0.5, 1], life: 0.2, power: 2.2, color: 0xff5a08, fade: 0xffc21e, additive: 0 });
const FLASH = look({ cell: CELL.flare, mode: "pop", size: [0.5, 1], life: 0.22, power: 3, color: 0xffe2a0 });
const SPARK = look({ cell: CELL.streak, mode: "streak", size: [0.36, 0.2], vary: 0.5, life: [0.4, 1], power: 2.8, color: 0xffb640, fade: 0xff3d08, drag: 1.5, gravity: 14, floor: true });
const SMOKE = look({ cell: [CELL.puffA, CELL.puffB], size: [1, 2.9], vary: 0.3, life: [0.7, 1.15], color: 0x8a7ca6, fade: 0x3c3858, power: 0.6, additive: 0, alpha: 0.72, drag: 2.2, gravity: -2.4, spin: 0.12, floor: true });
const SCORCH = look({ cell: CELL.scorch, mode: "flat", size: [11, 12], life: 9, color: 0x06050c, power: 1, additive: 0, alpha: 0.8 });
const HOT_SPOT = look({ cell: CELL.glow, mode: "flat", size: [11, 6], life: 1.3, color: 0xff6a1a, fade: 0xc01c06, power: 1.3 });
const PLUME = look({ cell: [CELL.puffA, CELL.puffB], size: [0.4, 1.7], vary: 0.3, life: [0.9, 1.4], color: 0x7c7698, fade: 0x44445f, power: 0.55, additive: 0, alpha: 0.4, drag: 0.8, gravity: -1.6, spin: 0.15 });
const EMBER = look({ cell: CELL.dot, size: [0.16, 0.05], vary: 0.5, life: [0.6, 1.3], power: 3, color: 0xffb43c, fade: 0xff3408, drag: 1.1, gravity: -1.4 });
const LICK = look({ cell: CELL.glow, size: [1.1, 0.4], vary: 0.4, life: [0.2, 0.36], power: 1.9, color: 0xffa630, fade: 0xff3a10, gravity: -5 });
const DROP = look({ cell: CELL.streak, mode: "streak", size: [0.6, 0.34], vary: 0.4, life: [0.8, 1.4], power: 2.4, drag: 0.4, gravity: 13 });
const TRAIL = look({ cell: CELL.streak, mode: "streak", size: [1, 0.3], vary: 0.4, life: [0.5, 0.85], power: 2.2 });
const EDGE_DUST = look({ cell: [CELL.puffA, CELL.puffB], size: [0.7, 2.4], vary: 0.45, life: [0.6, 1.3], color: 0x8a84a6, fade: 0x4a4766, power: 0.55, additive: 0, alpha: 0.42, drag: 1.6, gravity: 2.4, spin: 0.1 });

/** Wrecks, falls and the crumbling floor. */
export function createDisasters(kit: Kit) {
  const color = new T.Color(),
    glow = new T.Color();
  const falls = Array.from({ length: 3 }, () => ({ x: 0, y: 0, z: 0, born: -1e4, color: 0 }));
  let outer = 0;

  /** Flash, fireball, sparks, parts, smoke, scorch. Over in about 1.2 s and mostly above the car. */
  function wreck(e: GameEvent) {
    const p = kit.anchors[e.id],
      x = p.x, z = p.y,
      own = e.id === kit.frame.focus,
      w = kit.weight(e.id, e.sourceId, x, z),
      // The child must still see the road, so the own blast stays lower and shorter.
      size = own ? 0.8 : 0.75 + w * 0.3;
    kit.team(e.id, color);
    kit.sparks.emit(FLASH, x, 1.4, z, 0, 0, 0, { scale: 9 * size, rot: 0.3 });
    kit.sparks.emit(BLAST, x, 1.5, z, 0, 0, 0, { scale: 6 * size, rot: Math.random() });
    const car = kit.frame.game.cars[e.id],
      vx = car.vx * 0.45, vz = car.vz * 0.45;
    // The child's own fire rides with the car and lifts off it. Left behind, it would fill the
    // space between the chase camera and the car.
    const ride = own ? e.id : -1, bx = own ? 0 : x, bz = own ? 0 : z,
      dx = own ? 0 : vx, dz = own ? 0 : vz, lift = own ? 3 : 0;
    kit.fireballs.emit(bx, 1.2, bz, dx, 2.4 + lift, dz, 0.8, 2.3 * size, own ? 0.5 : 0.62, 0.02, ride);
    for (let i = 0; i < (kit.frame.quality.tier === "low" ? 3 : 4); i++) {
      const a = i * 1.57 + Math.random();
      kit.fireballs.emit(
        bx + Math.sin(a) * 0.8, 0.9 + Math.random(), bz + Math.cos(a) * 0.8,
        dx + Math.sin(a) * 5, 2.5 + lift + Math.random() * 3.5, dz + Math.cos(a) * 5,
        0.35, (0.95 + Math.random() * 0.6) * size, (own ? 0.38 : 0.5) + Math.random() * 0.25, 0.05 + i * 0.04, ride,
      );
    }
    for (let i = kit.some(46 * w); i > 0; i--) {
      const a = Math.random() * 6.28, v = 5 + Math.random() * 13;
      kit.sparks.emit(SPARK, x, 1, z, Math.sin(a) * v, 3 + Math.random() * 10, Math.cos(a) * v);
    }
    for (let i = kit.some(14); i > 0; i--) {
      const a = Math.random() * 6.28, v = 3 + Math.random() * 8,
        big = i <= 4, s = big ? 0.42 : 0.16 + Math.random() * 0.2;
      kit.solids.toss(x, 1.1, z, vx + Math.sin(a) * v, 6 + Math.random() * 7, vz + Math.cos(a) * v, {
        life: 1.5 + Math.random() * 0.7,
        size: big ? [s * 1.3, s * 1.7, 0.24] : [s, s * 1.6, s * 0.7],
        taper: Math.random() * 0.6,
        color: i % 3 === 0 ? color : i % 3 === 1 ? PALETTE.pearl : PALETTE.dark,
        heat: 1,
      });
    }
    for (let i = own ? 0 : kit.some(9); i > 0; i--) {
      const a = Math.random() * 6.28;
      kit.smoke.emit(SMOKE, x + Math.sin(a) * 0.7, 1.5 + Math.random(), z + Math.cos(a) * 0.7, vx * 0.5 + Math.sin(a) * 2.6, 2.6 + Math.random() * 2, vz * 0.5 + Math.cos(a) * 2.6, {
        delay: 0.2 + Math.random() * 0.25,
      });
    }
    kit.rings.emit(x, 0.08, z, { from: 1, to: 8.5 * size, band: 2, life: 0.5, color: PALETTE.orange, power: 2, wall: 1, rough: true });
    if (kit.overFloor(x, z)) {
      kit.decals.emit(SCORCH, x, 0.035, z, 0, 0, 0, { rot: Math.random() * 6 });
      kit.decals.emit(HOT_SPOT, x, 0.05, z);
    }
    kit.lights.flash(x, 1.8, z, PALETTE.orange, 4 * w, 15, 0.9);
  }

  /** Thin smoke and embers from a wreck that still drives. */
  function smoulder() {
    const { game, poses, focus } = kit.frame;
    for (const c of game.cars) {
      if (c.hp > 0 || c.fallen) continue;
      const own = c.id === focus,
        a = poses[c.id * 3 + 2],
        fx = Math.sin(a), fz = -Math.cos(a),
        // Rivals burn at the front. The child's own fire sits at the exhausts and its thin
        // smoke stays low behind the car, so the car and the road ahead are never covered.
        side = own ? (Math.random() < 0.5 ? -0.85 : 0.85) : 0,
        along = own ? -1.7 : 0.9,
        x = poses[c.id * 3] + fx * along - fz * side,
        z = poses[c.id * 3 + 1] + fz * along + fx * side,
        back = own ? 1.5 : 0,
        size = own ? 0.6 : 1;
      const r = () => (Math.random() - 0.5) * size;
      for (let i = kit.often(own ? 3 : 5); i > 0; i--)
        kit.smoke.emit(PLUME, x + r() * 0.6, own ? 0.8 : 1.3, z + r() * 0.6, c.vx * 0.12 - fx * back, own ? 0.2 : 1.3, c.vz * 0.12 - fz * back, { alpha: own ? 0.2 : 0.4, scale: size });
      for (let i = kit.often(5); i > 0; i--)
        kit.sparks.emit(EMBER, x + r(), 1, z + r(), c.vx * 0.4 + r() * 2, 1.2 + Math.random() * 1.5, c.vz * 0.4 + r() * 2);
      for (let i = kit.often(11); i > 0; i--)
        kit.sparks.emit(LICK, x + r() * 0.7, own ? 0.9 : 1.15, z + r() * 0.7, c.vx, 0.6, c.vz, { scale: size });
    }
  }

  /** Sparks at the edge, a comet trail down, and a ring of light where it lands far below. */
  function fall(e: GameEvent) {
    const { theme, game, info } = kit.frame,
      car = game.cars[e.id],
      r = Math.hypot(e.x, e.z) || 1,
      inside = info.inner > 0 && r < info.inner + 2,
      ox = (e.x / r) * (inside ? -1 : 1), oz = (e.z / r) * (inside ? -1 : 1),
      w = kit.weight(e.id, e.sourceId, e.x, e.z);
    glow.setHex(inside ? theme.bright : theme.rim);
    kit.team(e.id, color);
    const edge = inside ? info.inner : info.outer,
      ex = (e.x / r) * edge, ez = (e.z / r) * edge;
    for (let i = kit.some(26 * w); i > 0; i--) {
      const s = (Math.random() - 0.5) * 3;
      kit.sparks.emit(SPARK, ex - oz * s, 0.1, ez + ox * s, ox * Math.random() * 5 - oz * s * 2, 2 + Math.random() * 6, oz * Math.random() * 5 + ox * s * 2);
    }
    for (let i = kit.some(5 * w); i > 0; i--)
      kit.smoke.emit(EDGE_DUST, ex + (Math.random() - 0.5) * 2, 0, ez + (Math.random() - 0.5) * 2, ox * 2, 0.4, oz * 2, { scale: 0.7 });
    // The trail follows the path on which the cars part drops the car: same speed limit, drag and pull.
    let vx = car.vx, vz = car.vz;
    if (Math.hypot(vx, vz) < 3) {
      vx += ox * 3.5;
      vz += oz * 3.5;
    }
    const limit = Math.min(1, 13 / (Math.hypot(vx, vz) || 1));
    vx *= limit;
    vz *= limit;
    // The child watches its own fall for 1.5 s, so the ring of light opens while the car dives through it.
    const land = inside ? 0.78 : 0.95,
      travel = (t: number) => (1 - Math.exp(-1.1 * t)) / 1.1,
      drop = (t: number) => (t < 0.18 ? -3 * t * t : -7.5 * (t - 0.09) ** 2 - 0.04),
      steps = kit.some(44);
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * land, k = Math.exp(-1.1 * t), r = () => (Math.random() - 0.5) * 1.6;
      kit.sparks.emit(TRAIL, e.x + vx * travel(t) + r() * 0.6, 0.8 + drop(t), e.z + vz * travel(t) + r() * 0.6, vx * k * 0.4 + r(), -11 * t * 0.4, vz * k * 0.4 + r(), { delay: t, tint: i % 3 ? color : glow });
    }
    const x = e.x + vx * travel(land), z = e.z + vz * travel(land), y = inside ? -3.3 : drop(land);
    kit.rings.emit(x, y, z, { from: 1.5, to: 10, band: 3.2, life: 1.1, color: glow, power: 2.4, delay: land - 0.1 });
    kit.rings.emit(x, y, z, { from: 0.5, to: 5, band: 1.4, life: 0.8, color: PALETTE.white, power: 1.3, delay: land + 0.12 });
    for (let i = kit.some(22 * w); i > 0; i--) {
      const a = Math.random() * 6.28, v = 1 + Math.random() * 4;
      kit.sparks.emit(DROP, x, y, z, Math.sin(a) * v, 9 + Math.random() * 10, Math.cos(a) * v, { delay: land + Math.random() * 0.08, tint: glow });
    }
    if (inside) kit.fireballs.emit(x, y, z, 0, 5, 0, 0.7, 2.2, 0.6, land, -1, theme.kind === "ice");
    let slot = falls[0];
    for (const f of falls) if (f.born < slot.born) slot = f;
    slot.x = x;
    slot.z = z;
    slot.y = y;
    slot.born = kit.clock + land;
    slot.color = inside ? theme.bright : theme.rim;
    kit.lights.flash(ex, 0.8, ez, color, 1.4 * w, 7, 0.4);
    kit.lights.flash(x, inside ? -1 : -4, z, glow, 2.4 * w, 14, 0.8, -1, land);
  }

  /** A pillar of light rises from the landing place for a moment. */
  function pillars() {
    for (const f of falls) {
      const t = (kit.clock - f.born) / 0.75;
      if (t < 0 || t >= 1) continue;
      const y = f.y, top = y + 22 * Math.min(1, t * 3);
      glow.setHex(f.color);
      kit.streams.add(STREAM.sweep, f.x, y, f.z, f.x, (y + top) / 2, f.z, f.x, top, f.z, 5 * (1 - t * 0.6), glow, 2, (1 - t) * 0.9);
    }
  }

  /** Dust and embers where the outer ring has just broken away. */
  function crumble(from: number, to: number) {
    const { theme, focus } = kit.frame;
    glow.setHex(theme.rim);
    const count = kit.some(90),
      own = kit.anchors[focus] ?? kit.anchors[0],
      near = Math.atan2(own.x, own.y);
    for (let i = 0; i < count; i++) {
      // Two thirds along the stretch of rim nearest to the child, the rest anywhere.
      const a = near + (Math.random() - 0.5) * (i % 3 ? 1.5 : 6.28),
        r = to + Math.random() * (from - to), s = Math.sin(a), c = Math.cos(a), delay = Math.random() * 0.35;
      // The arena part throws its own dust all around. This is the near, thick part of it.
      if (i % 3 === 1)
        kit.smoke.emit(EDGE_DUST, s * (to + 0.6), -0.3, c * (to + 0.6), s * 3 * Math.random(), 1 + 2.4 * Math.random(), c * 3 * Math.random(), { delay });
      kit.sparks.emit(SPARK, s * to, 0.1, c * to, s * (1 + Math.random() * 6), 2 + Math.random() * 7, c * (1 + Math.random() * 6), { delay, tint: glow });
      kit.sparks.emit(EMBER, s * r, 0, c * r, (Math.random() - 0.5) * 2, 3 + Math.random() * 3, (Math.random() - 0.5) * 2, { delay, tint: glow, life: 1.4 });
    }
    kit.rings.emit(0, 0.08, 0, { from: to - 0.2, to: to + 2.6, band: 1.4, life: 0.9, color: glow, power: 1.4, wall: 1.2, rough: true });
  }

  /** Before a ring breaks, embers leak out of its cracks. */
  function creak() {
    const { info, theme, focus } = kit.frame;
    if (!info.warning) return;
    glow.setHex(theme.rim);
    const own = kit.anchors[focus] ?? kit.anchors[0],
      near = Math.atan2(own.x, own.y);
    for (let i = kit.often(34); i > 0; i--) {
      const a = near + (Math.random() + Math.random() - 1) * 1.2,
        r = info.warning + Math.random() * (info.outer - info.warning);
      kit.sparks.emit(EMBER, Math.sin(a) * r, 0.05, Math.cos(a) * r, (Math.random() - 0.5) * 0.8, 1 + Math.random() * 2.4, (Math.random() - 0.5) * 0.8, { tint: glow });
    }
  }

  return {
    wreck,
    fall,
    update() {
      const now = kit.frame.info.outer;
      if (outer && now < outer - 0.1) crumble(outer, now);
      outer = now;
      creak();
      smoulder();
      pillars();
    },
    clear() {
      outer = 0;
      for (const f of falls) f.born = -1e4;
    },
  };
}
