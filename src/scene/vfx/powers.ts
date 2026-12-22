import * as T from "three";
import { CAR_COUNT } from "../contract";
import type { Car, GameEvent } from "../../sim/types";
import { PALETTE } from "./kit";
import type { Kit } from "./kit";
import { terrain } from "../terrain";
import { base } from "./pool";
import { CELL, look } from "./sprites";
import { STREAM } from "./streams";

const SHARD = look({ cell: CELL.streak, mode: "streak", size: [0.16, 0.08], vary: 0.4, life: [0.25, 0.5], power: 2.4, color: 0xe6fbff, fade: 0x4aa8ff, drag: 3, gravity: 9, floor: true });
const FLAKE = look({ cell: CELL.snow, size: [0.3, 0.75], vary: 0.4, life: [0.5, 1], power: 1.7, color: 0xd9f6ff, fade: 0x6cc4ff, drag: 2.4, gravity: 1.2, spin: 0.35 });
const MIST = look({ cell: CELL.wisp, size: [1.2, 3.4], vary: 0.3, life: [0.6, 1], color: 0x9fdcff, power: 0.75, additive: 0.5, alpha: 0.32, drag: 3, spin: 0.08, floor: true });
const PLUS = look({ cell: CELL.plus, size: [0.5, 0.85], vary: 0.25, life: [0.7, 1.05], power: 1.35, color: 0x2bff86, additive: 0, gravity: -1.5, mode: "orbit" });
const SWIRL = look({ cell: CELL.streak, mode: "orbitStreak", size: [0.2, 0.1], vary: 0.4, life: [0.5, 0.8], power: 2.4, color: 0x7dffb6, fade: 0x12d968 });
const WELD = look({ cell: CELL.streak, mode: "streak", size: [0.1, 0.05], vary: 0.4, life: [0.16, 0.32], power: 3, color: 0xfff6c9, fade: 0xffb02e, drag: 2, gravity: 14 });
const MOTE = look({ cell: CELL.glow, mode: "orbit", size: [0.35, 0.1], vary: 0.5, life: [0.35, 0.6], power: 2.6, color: 0xffa8fb, fade: 0xc33bff, drag: -2 });
const WAVE_DUST = look({ cell: [CELL.puffA, CELL.puffB], size: [0.9, 2.6], vary: 0.3, life: [0.45, 0.75], color: 0xc7b27a, power: 0.6, additive: 0, alpha: 0.42, drag: 2.2, gravity: -1, spin: 0.1, floor: true });
const WAVE_SPARK = look({ cell: CELL.streak, mode: "streak", size: [0.2, 0.1], vary: 0.4, life: [0.35, 0.65], power: 2.8, color: 0xffef9a, fade: 0xffa412, drag: 1.7, gravity: 5, floor: true });
const FLARE = look({ cell: CELL.flare, mode: "pop", size: [0.4, 1], life: 0.3, power: 2.3 });
const WISP = look({ cell: CELL.wisp, size: [0.9, 2.2], vary: 0.3, life: [0.5, 0.9], color: 0xa48cff, power: 0.9, additive: 0.6, alpha: 0.4, drag: 2.5, gravity: -1.2, spin: 0.15 });
const FROST = look({ cell: CELL.scorch, mode: "flat", size: [6, 14], life: 2.4, color: 0xa8e4ff, power: 0.8, additive: 0.1, alpha: 0.6 });
const POOL = look({ cell: CELL.glow, mode: "flat", size: [1, 1], life: 0.6, power: 0.8 });
const PULL_RANGE = 19;

type Bolt = { from: number; to: number; born: number };

/** Six powers, six stories. Shape and motion carry the meaning, colour helps. */
export function createPowers(kit: Kit) {
  const bolts: Bolt[] = Array.from({ length: 3 }, () => ({ from: 0, to: 0, born: -1e4 }));
  const helix = new Float32Array(CAR_COUNT).fill(-1e4);
  const magnetPulse = new Float32Array(CAR_COUNT);
  const ghostStep = new Float32Array(CAR_COUNT);
  const wasFrozen = new Uint8Array(CAR_COUNT);
  const side = new T.Color();

  /** Plates fly in from all sides and lock into a dome, in the colour of the car's side. */
  function shield(id: number) {
    const own = kit.team(id, side);
    kit.hexes.emit("snap", id, own, 1.7, 0.85, 2.5, kit.rival(id));
    kit.rings.emit(0, 0.07, 0, { from: 5, to: 2.3, band: 1, life: 0.3, color: own, power: 1.3, anchor: id, steady: true });
    kit.rings.emit(0, 0.07, 0, { from: 2.4, to: 4.4, band: 0.9, life: 0.4, color: own, power: 1.6, wall: 1, anchor: id, delay: 0.32 });
    kit.sparks.emit(FLARE, 0, 1.9, 0, 0, 0, 0, { tint: own, scale: 5, anchor: id, delay: 0.32, rot: 0 });
    kit.lights.flash(0, 1.6, 0, own, 2, 8, 0.6, id, 0.28);
  }

  /** The start of the pull. The field itself is drawn in update() while Car.magnet lasts. */
  function magnet(id: number) {
    for (let i = 0; i < 3; i++)
      kit.rings.emit(0, 0.09, 0, { from: 10 - i * 1.5, to: 1.6, band: 0.9, life: 0.5, color: PALETTE.magenta, power: 1.3, anchor: id, delay: i * 0.12, steady: true });
    kit.sparks.emit(FLARE, 0, 1.6, 0, 0, 0, 0, { tint: PALETTE.magenta, scale: 5.5, anchor: id, rot: 0.78 });
    kit.lights.flash(0, 1.4, 0, PALETTE.magenta, 2, 10, 0.7, id);
  }

  /** A real front that rolls out over the floor and throws up dust and light. */
  function shockwave(e: GameEvent) {
    const w = kit.weight(e.id, undefined, e.x, e.z);
    kit.rings.emit(e.x, 0.08, e.z, { from: 1.2, to: 18, band: 3.2, life: 0.72, color: PALETTE.gold, power: 1.1, wall: 2.6, rough: true });
    kit.rings.emit(e.x, 0.1, e.z, { from: 0.6, to: 12, band: 1.2, life: 0.55, color: PALETTE.white, power: 1.1, alpha: 0.7, delay: 0.07 });
    kit.sparks.emit(FLARE, 0, 1.4, 0, 0, 0, 0, { tint: PALETTE.gold, scale: 5.5, anchor: e.id, rot: 0 });
    for (let i = kit.some(24 * w), n = i; i > 0; i--) {
      const a = (i / n) * 6.28 + Math.random() * 0.2,
        s = Math.sin(a), c = Math.cos(a), v = 24 + Math.random() * 7;
      kit.smoke.emit(WAVE_DUST, e.x + s * 2, 0.4, e.z + c * 2, s * v, 0.8, c * v, { delay: Math.random() * 0.06 });
    }
    for (let i = kit.some(44 * w); i > 0; i--) {
      const a = Math.random() * 6.28, v = 14 + Math.random() * 18;
      kit.sparks.emit(WAVE_SPARK, e.x, 0.5, e.z, Math.sin(a) * v, 1 + Math.random() * 6, Math.cos(a) * v);
    }
    for (let i = kit.some(12 * w); i > 0; i--) {
      const a = Math.random() * 6.28, v = 8 + Math.random() * 8;
      kit.solids.toss(e.x + Math.sin(a) * 2, 0.2, e.z + Math.cos(a) * 2, Math.sin(a) * v, 5 + Math.random() * 5, Math.cos(a) * v, {
        life: 1, size: [0.22, 0.26, 0.16], taper: 0.4, color: PALETTE.dark, heat: 0.35,
      });
    }
    kit.lights.flash(e.x, 1.5, e.z, PALETTE.gold, 3.2 * w, 19, 0.65);
  }

  function freeze(e: GameEvent) {
    // The event names the driver. The frozen car is the one whose clock has just started.
    let target: Car | undefined;
    for (const c of kit.frame.game.cars)
      if (c.id !== e.id && c.freeze > 0 && !wasFrozen[c.id]) target = c;
    kit.sparks.emit(FLARE, 0, 1.3, 0, 0, 0, 0, { tint: PALETTE.ice, scale: 3, anchor: e.id, rot: 0.4 });
    if (!target) {
      kit.rings.emit(e.x, 0.08, e.z, { from: 0.8, to: 7, band: 1.6, life: 0.5, color: PALETTE.ice, power: 1.2, rough: true });
      return;
    }
    let bolt = bolts[0];
    for (const b of bolts) if (b.born < bolt.born) bolt = b;
    bolt.from = e.id;
    bolt.to = target.id;
    bolt.born = kit.clock;
    const a = kit.anchors[e.id], b = kit.anchors[target.id];
    // Frost falls out of the beam along its whole way.
    for (let i = kit.some(26); i > 0; i--) {
      const t = Math.random();
      base.y = a.w + (b.w - a.w) * t;
      kit.sparks.emit(
        i % 3 ? SHARD : FLAKE,
        a.x + (b.x - a.x) * t, 1.1 + Math.random() * 0.4, a.y + (b.y - a.y) * t,
        (Math.random() - 0.5) * 4, 1 + Math.random() * 2, (Math.random() - 0.5) * 4,
        { delay: t * 0.12 },
      );
    }
    encase(target.id, b.x, b.y);
  }

  /** Crystals burst from the floor around the car that is frozen. */
  function encase(id: number, x: number, z: number) {
    kit.fromCar(id);
    const own = id === kit.frame.focus,
      count = kit.some(own ? 9 : 13);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 6.28 + Math.random() * 0.3,
        s = Math.sin(a), c = Math.cos(a), r = 1.9 + Math.random() * 0.5,
        tall = own ? 0.7 + Math.random() * 0.5 : 1.5 + Math.random() * 1.5;
      kit.solids.spike(x + s * r, z + c * r, s * 0.6, 1, c * 0.6, {
        life: 1.5 + Math.random() * 0.5, size: [0.62, tall, 0.62], taper: 0.92, color: PALETTE.frost, delay: 0.1 + Math.random() * 0.1,
      });
    }
    for (let i = kit.some(5); i > 0; i--)
      kit.smoke.emit(MIST, x + (Math.random() - 0.5) * 3, 0.6, z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 0.3, (Math.random() - 0.5) * 3, { delay: 0.1 });
    for (let i = kit.some(14); i > 0; i--) {
      const a = Math.random() * 6.28;
      kit.sparks.emit(FLAKE, x, 1, z, Math.sin(a) * 6, 2 + Math.random() * 3, Math.cos(a) * 6, { delay: 0.12 });
    }
    kit.decals.emit(FROST, x, 0.05, z, 0, 0, 0, { rot: Math.random() * 6, delay: 0.1 });
    kit.sparks.emit(FLARE, x, 1.2, z, 0, 0, 0, { tint: PALETTE.ice, scale: 5, delay: 0.1, rot: 0 });
    kit.lights.flash(0, 1.4, 0, PALETTE.ice, 2.2, 9, 0.7, id, 0.1);
  }

  /** The ice gives way: shards fly off. */
  function thaw(x: number, z: number) {
    for (let i = kit.some(12); i > 0; i--) {
      const a = Math.random() * 6.28, v = 3 + Math.random() * 5, size = 0.18 + Math.random() * 0.25;
      kit.solids.toss(x + Math.sin(a), 0.7 + Math.random(), z + Math.cos(a), Math.sin(a) * v, 3 + Math.random() * 4, Math.cos(a) * v, {
        life: 0.9, size: [size, size * 2, size], taper: 0.85, color: PALETTE.frost,
      });
    }
    for (let i = kit.some(16); i > 0; i--) {
      const a = Math.random() * 6.28, v = 3 + Math.random() * 7;
      kit.sparks.emit(SHARD, x, 1, z, Math.sin(a) * v, 2 + Math.random() * 4, Math.cos(a) * v);
    }
  }

  /** Green bands wind up around the car, plus signs rise, sparks weld the dents. */
  function repair(id: number) {
    helix[id] = kit.clock;
    for (let i = kit.some(11), n = i; i > 0; i--)
      kit.sparks.emit(PLUS, 1.5 + Math.random() * 0.8, 0.5 + Math.random() * 0.6, (i / n) * 6.28, 0.25, 1.6, 1.4, { anchor: id, delay: (n - i) * 0.045 });
    for (let i = kit.some(26); i > 0; i--)
      kit.sparks.emit(SWIRL, 1.9 + Math.random() * 0.6, 0.2 + Math.random() * 0.5, Math.random() * 6.28, -0.9, 2.6 + Math.random(), 6, { anchor: id, delay: Math.random() * 0.45 });
    for (let i = kit.some(18); i > 0; i--) {
      const a = Math.random() * 6.28;
      kit.sparks.emit(WELD, Math.sin(a), 0.9, Math.cos(a) * 1.4, Math.sin(a) * 4, 2 + Math.random() * 4, Math.cos(a) * 4, { anchor: id, delay: 0.1 + Math.floor(Math.random() * 3) * 0.2 });
    }
    kit.rings.emit(0, 0.07, 0, { from: 3.4, to: 1.7, band: 0.9, life: 0.7, color: PALETTE.green, power: 1.3, wall: 1.3, anchor: id });
    kit.decals.emit(POOL, 0, 0.05, 0, 0, 0, 0, { tint: PALETTE.green, scale: 6.5, anchor: id, life: 0.9 });
    kit.lights.flash(0, 1.3, 0, PALETTE.green, 1.7, 8, 1, id, 0, 0.15);
  }

  /** The car slips out of phase: ripples peel off and violet copies drift away. */
  function ghost(e: GameEvent) {
    const p = kit.anchors[e.id],
      sx = Math.cos(p.z), sz = Math.sin(p.z);
    for (const s of [-1, 1])
      for (let i = 1; i <= 2; i++)
        kit.echoes.emit(p.x + sx * s * i * 0.55, p.y + sz * s * i * 0.55, p.z, PALETTE.violet, 1.7, 0.8, 0.45 + i * 0.12, 0.12, 0, i * 0.05);
    for (let i = 0; i < 3; i++)
      kit.rings.emit(0, 0.3 + i * 0.75, 0, { from: 1.4, to: 3.6 - i * 0.5, band: 0.55, life: 0.55, color: PALETTE.violet, power: 1.5, anchor: e.id, delay: i * 0.08, free: true });
    for (let i = kit.some(8); i > 0; i--) {
      const a = Math.random() * 6.28;
      kit.smoke.emit(WISP, p.x + Math.sin(a) * 1.2, 0.8, p.y + Math.cos(a) * 1.2, Math.sin(a) * 3, 1, Math.cos(a) * 3);
    }
    kit.lights.flash(0, 1.2, 0, PALETTE.violet, 1.5, 8, 0.6, e.id);
  }

  /** Field lines bow out from both poles of the car and pull inward for as long as the power lasts. */
  function field(c: Car) {
    const p = kit.anchors[c.id],
      level = Math.min(1, c.magnet * 1.6) * Math.min(1, (5 - Math.min(5, c.magnet)) * 4 + 0.25),
      lines = kit.frame.quality.tier === "low" ? 6 : 8,
      turn = kit.reduced ? 0 : kit.clock * 0.35;
    for (let i = 0; i < lines; i++) {
      const a = (i / lines) * 6.28 + turn,
        s = Math.sin(a), co = Math.cos(a),
        reach = 6.4 + Math.sin(i * 2.3 + kit.clock * 1.3) * 0.8;
      kit.streams.add(
        STREAM.pull,
        p.x + s * reach, terrain.height(p.x + s * reach, p.y + co * reach) + 0.15, p.y + co * reach,
        p.x + (s + co * 0.5) * reach * 0.55, p.w + 3.1, p.y + (co - s * 0.5) * reach * 0.55,
        p.x + s * 0.7, p.w + 1.1, p.y + co * 0.7,
        0.42, PALETTE.magenta, 1.7, level * 0.6, i * 0.37,
      );
    }
    // A thick band to every rival in reach says who is being pulled.
    for (const e of kit.frame.game.cars) {
      if (e.team === c.team || e.fallen || e.ghost > 0) continue;
      const q = kit.anchors[e.id],
        d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d > PULL_RANGE || d < 2.5) continue;
      kit.streams.add(
        STREAM.pull,
        q.x, q.w + 0.9, q.y,
        (p.x + q.x) / 2, (p.w + q.w) / 2 + 1.2 + d * 0.16, (p.y + q.y) / 2,
        p.x, p.w + 1.2, p.y,
        0.95, PALETTE.magenta, 2.1, level, e.id * 0.31,
      );
    }
    for (let i = kit.often(26); i > 0; i--)
      kit.sparks.emit(MOTE, 5 + Math.random() * 2.5, 0.2 + Math.random() * 1.5, Math.random() * 6.28, -4, 0.4, 0.7, { anchor: c.id });
    if (kit.clock - magnetPulse[c.id] > 0.55) {
      magnetPulse[c.id] = kit.clock;
      kit.rings.emit(0, 0.08, 0, { from: 7.5, to: 1.6, band: 1.1, life: 0.75, color: PALETTE.magenta, power: 1, alpha: 0.4 * level, anchor: c.id, steady: true });
    }
  }

  function beams() {
    for (const b of bolts) {
      const t = (kit.clock - b.born) / 0.42;
      if (t < 0 || t >= 1) continue;
      const p = kit.anchors[b.from], q = kit.anchors[b.to],
        reach = Math.min(1, t * 5),
        x = p.x + (q.x - p.x) * reach, y = p.w + (q.w - p.w) * reach, z = p.y + (q.y - p.y) * reach,
        fade = 1 - t * t;
      for (let i = 0; i < 3; i++) {
        const w = Math.sin(kit.clock * 21 + i * 2.1) * 0.7 * (1 - t);
        kit.streams.add(
          i ? STREAM.lightning : STREAM.beam,
          p.x, p.w + 1, p.y,
          (p.x + x) / 2 + w, (p.w + y) / 2 + 1.5 + Math.cos(kit.clock * 17 + i * 2.1) * 0.5, (p.y + z) / 2 - w,
          x, y + 1, z,
          i ? 0.4 : 1.1 * fade + 0.15, PALETTE.ice, i ? 2 : 2.6, fade * (i ? 0.8 : 1), i,
        );
      }
    }
    for (let id = 0; id < CAR_COUNT; id++) {
      const t = (kit.clock - helix[id]) / 0.95;
      if (t < 0 || t >= 1) continue;
      const p = kit.anchors[id], spin = kit.clock * 7;
      for (let i = 0; i < 3; i++)
        kit.streams.add(
          STREAM.helix,
          p.x, p.w + 0.1 + t * 0.9, p.y,
          2.3, 1.7 - t * 0.6, 2.2,
          0.9, spin + (i / 3) * 6.28, 0,
          0.42, PALETTE.green, 1.9, Math.sin(Math.min(1, t * 1.15) * 3.14),
        );
    }
  }

  return {
    activate(e: GameEvent) {
      switch (e.power) {
        case "magnet": return magnet(e.id);
        case "shockwave": return shockwave(e);
        case "freeze": return freeze(e);
        case "repair": return repair(e.id);
        case "ghost": return ghost(e);
        default: return shield(e.id);
      }
    },
    update() {
      beams();
      for (const c of kit.frame.game.cars) {
        const p = kit.anchors[c.id];
        if (c.magnet > 0 && !c.fallen) field(c);
        kit.fromCar(c.id);
        const frozen = c.freeze > 0 ? 1 : 0;
        if (!frozen && wasFrozen[c.id] && !c.fallen) thaw(p.x, p.y);
        wasFrozen[c.id] = frozen;
        // Only the child's own ghost leaves copies. A rival ghost must stay hidden.
        if (c.ghost > 0 && c.id === kit.frame.focus && !c.fallen && !kit.reduced) {
          ghostStep[c.id] += kit.dt;
          if (ghostStep[c.id] > 0.16 && Math.hypot(c.vx, c.vz) > 3) {
            ghostStep[c.id] = 0;
            kit.echoes.emit(p.x, p.y, p.z, PALETTE.violet, 1.2, 0.42, 0.55);
          }
        }
      }
    },
    clear() {
      for (const b of bolts) b.born = -1e4;
      helix.fill(-1e4);
      magnetPulse.fill(0);
      wasFrozen.fill(0);
    },
  };
}
