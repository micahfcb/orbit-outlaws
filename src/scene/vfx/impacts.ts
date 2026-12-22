import * as T from "three";
import type { GameEvent } from "../../sim/types";
import { PALETTE } from "./kit";
import type { Kit } from "./kit";
import { CELL, look } from "./sprites";

const STAR = look({ cell: CELL.star, mode: "pop", size: [0.4, 1], life: 0.36, power: 1.7, color: 0xff7d08, fade: 0xffd21e, additive: 0 });
const RAYS = look({ cell: CELL.rays, mode: "pop", size: [0.9, 1.75], life: 0.3, power: 1.8, color: 0xffa21e });
const SLASH = look({ cell: CELL.slash, mode: "pop", size: [0.35, 1], life: 0.34, power: 1.4, additive: 0 });
const FLARE = look({ cell: CELL.flare, mode: "pop", size: [0.4, 1], life: 0.22, power: 1.7, alpha: 0.85 });
const GOLD = look({ cell: CELL.streak, mode: "streak", size: [0.34, 0.2], vary: 0.4, life: [0.35, 0.8], power: 2.6, color: 0xffb52a, fade: 0xff4a08, drag: 1.9, gravity: 15, floor: true });
const STEEL = look({ cell: CELL.streak, mode: "streak", size: [0.28, 0.16], vary: 0.4, life: [0.25, 0.5], power: 2.6, color: 0xa8ccff, fade: 0x3f86ff, drag: 2.2, gravity: 13, floor: true });
const TINTED = look({ cell: CELL.streak, mode: "streak", size: [0.32, 0.18], vary: 0.4, life: [0.28, 0.6], power: 2.2, drag: 2.6, gravity: 12, floor: true });
const TWINKLE = look({ cell: CELL.flare, size: [0.75, 0.2], vary: 0.4, life: [0.45, 0.8], power: 2, color: 0xfff0b8, fade: 0xffc21f, drag: 1.6, gravity: 9, spin: 0.7, floor: true });
const DUST = look({ cell: [CELL.puffA, CELL.puffB], size: [0.5, 1.7], vary: 0.3, life: [0.35, 0.6], color: 0x8e93b8, power: 0.6, additive: 0, alpha: 0.36, drag: 4, spin: 0.12, floor: true });
const GLOW = look({ cell: CELL.glow, mode: "flat", size: [1, 1], life: 0.35, power: 0.9 });

/** Contacts. Each kind has its own shape: metal fan, slash, golden star, hexagon wall. */
export function createImpacts(kit: Kit) {
  const n = new T.Vector3();
  const attacker = new T.Color(),
    victim = new T.Color();

  /** Unit vector from the source to the affected car. */
  function normal(e: GameEvent) {
    const a = e.sourceId === undefined ? null : kit.anchors[e.sourceId],
      b = kit.anchors[e.id];
    if (a) n.set(b.x - a.x, 0, b.y - a.y);
    else n.set(b.x - e.x, 0, b.y - e.z);
    if (n.lengthSq() < 0.01) n.set(Math.sin(b.z), 0, -Math.cos(b.z));
    n.normalize();
  }
  /** Direction of the contact as an angle on the screen, for drawn shapes. */
  function screenAngle() {
    const m = kit.frame.camera.matrixWorld.elements;
    const right = n.x * m[0] + n.z * m[2],
      up = n.x * m[4] + n.z * m[6];
    return Math.atan2(-right, up);
  }
  const strength = (e: GameEvent) =>
    T.MathUtils.clamp((e.speed ?? 12) / 13, 0.35, 1.4);

  /** Front to front: metal sparks fan out between the bumpers. Funny, harmless, short. */
  function bump(e: GameEvent) {
    normal(e);
    const s = strength(e),
      w = kit.weight(e.id, e.sourceId, e.x, e.z);
    for (let i = kit.some(26 * s * w); i > 0; i--) {
      const a = Math.random() * Math.PI,
        side = Math.cos(a) * (5 + Math.random() * 9) * (0.6 + s * 0.5),
        out = (Math.random() - 0.5) * 2.4;
      kit.sparks.emit(
        STEEL,
        e.x, 1, e.z,
        -n.z * side + n.x * out,
        Math.sin(a) * (3 + Math.random() * 5),
        n.x * side + n.z * out,
      );
    }
    kit.sparks.emit(FLARE, e.x, 0.95, e.z, 0, 0, 0, {
      scale: (3 + s * 1.8) * w,
      tint: PALETTE.steel,
      rot: Math.random(),
    });
    kit.rings.emit(e.x, 0.85, e.z, {
      from: 0.3, to: (1.4 + s * 1.1) * w, band: 0.5, life: 0.3,
      color: PALETTE.steel, power: 1.7, nx: n.x, nz: n.z,
    });
    if (s > 0.6)
      for (let i = kit.some(3 * w); i > 0; i--)
        kit.sparks.emit(
          TWINKLE,
          e.x, 1.1, e.z,
          (Math.random() - 0.5) * 5, 5 + Math.random() * 2, (Math.random() - 0.5) * 5,
        );
    if (w > 0.6)
      kit.lights.flash(e.x, 0.9, e.z, PALETTE.steel, 0.9 * s, 5, 0.22);
  }

  /** A ram into the side: two crossed slashes in the attacker's colour. */
  function side(e: GameEvent) {
    normal(e);
    const s = strength(e),
      w = kit.weight(e.id, e.sourceId, e.x, e.z),
      angle = screenAngle();
    kit.team(e.sourceId ?? 0, attacker);
    kit.sparks.emit(SLASH, e.x, 1.05, e.z, 0, 0, 0, {
      scale: (6 + s) * w, tint: attacker, rot: angle + 0.6, alpha: 1,
    });
    kit.sparks.emit(SLASH, e.x, 1.05, e.z, 0, 0, 0, {
      scale: (5 + s) * w, tint: attacker, rot: angle - 0.7, delay: 0.05,
    });
    kit.sparks.emit(FLARE, e.x, 1.05, e.z, 0, 0, 0, {
      scale: 6 * w, tint: attacker, rot: 0.4,
    });
    for (let i = kit.some(24 * s * w); i > 0; i--) {
      const spread = (Math.random() - 0.5) * 2.4,
        c = Math.cos(spread), sn = Math.sin(spread),
        v = 4 + Math.random() * 8 * s;
      kit.sparks.emit(
        i % 3 ? TINTED : GOLD,
        e.x, 0.8, e.z,
        (n.x * c - n.z * sn) * v, 2 + Math.random() * 5, (n.z * c + n.x * sn) * v,
        i % 3 ? { tint: attacker } : undefined,
      );
    }
    const dive = e.dive ?? 0;
    if (dive > 0.15) plunge(e, dive, w);
    chips(e, 4 * w, s);
    kit.rings.emit(e.x, 0.07, e.z, {
      from: 0.6, to: 3.1 * w, band: 0.8, life: 0.36, color: attacker, power: 1.3,
    });
    kit.lights.flash(e.x, 1, e.z, attacker, 1.5 * w, 7, 0.32);
  }

  /** A ram into the tail, the best move in the game: a golden comic star. */
  function rear(e: GameEvent) {
    normal(e);
    const s = strength(e),
      w = kit.weight(e.id, e.sourceId, e.x, e.z),
      angle = Math.random() * 6;
    kit.sparks.emit(RAYS, e.x, 1.3, e.z, 0, 0, 0, { scale: 4.4 * w, rot: angle });
    kit.sparks.emit(STAR, e.x, 1.3, e.z, 0, 0, 0, {
      scale: (3.5 + s * 0.6) * w, rot: angle * 0.1 - 0.3,
    });
    for (let i = kit.some(42 * w); i > 0; i--) {
      const spread = (Math.random() - 0.5) * 3.6,
        c = Math.cos(spread), sn = Math.sin(spread),
        v = 5 + Math.random() * 12 * s;
      kit.sparks.emit(
        GOLD,
        e.x, 0.9, e.z,
        (n.x * c - n.z * sn) * v, 2 + Math.random() * 8, (n.z * c + n.x * sn) * v,
      );
    }
    const dive = e.dive ?? 0;
    if (dive > 0.15) plunge(e, dive, w);
    chips(e, 9 * w, s);
    for (let i = kit.some(6 * w); i > 0; i--) {
      const a = Math.random() * 6.28;
      kit.smoke.emit(DUST, e.x, 0.35, e.z, Math.sin(a) * 7, 0.5, Math.cos(a) * 7);
    }
    kit.rings.emit(e.x, 0.07, e.z, {
      from: 0.8, to: 6 * w, band: 1.5, life: 0.46, color: PALETTE.gold, power: 1.7, wall: 0.7,
    });
    kit.decals.emit(GLOW, e.x, 0.05, e.z, 0, 0, 0, { scale: 11 * w, tint: PALETTE.orange });
    kit.lights.flash(e.x, 1.2, e.z, PALETTE.gold, 2.8 * w, 11, 0.42);
  }

  /** The bonus for a ram out of a drop or down a hill: the same hit, but the floor feels it too. */
  function plunge(e: GameEvent, dive: number, w: number) {
    kit.sparks.emit(FLARE, e.x, 1.5, e.z, 0, 0, 0, { scale: (7 + 5 * dive) * w, tint: PALETTE.white, rot: 0.78 });
    kit.sparks.emit(RAYS, e.x, 1.5, e.z, 0, 0, 0, { scale: (4 + 3 * dive) * w, rot: 0.3, delay: 0.07 });
    kit.rings.emit(e.x, 0.07, e.z, {
      from: 1.5, to: (6 + 5 * dive) * w, band: 2.2, life: 0.55, color: PALETTE.gold, power: 1.6, wall: 1.4 * dive, rough: true, delay: 0.05,
    });
    for (let i = kit.some(10 * dive * w), n = i; i > 0; i--) {
      const a = (i / n) * 6.28;
      kit.smoke.emit(DUST, e.x + Math.sin(a), 0.35, e.z + Math.cos(a), Math.sin(a) * 11, 0.6, Math.cos(a) * 11, { scale: 1.2 });
    }
    kit.lights.flash(e.x, 1.6, e.z, PALETTE.white, (2.2 + 1.6 * dive) * w, 14, 0.4);
  }

  /** Broken bits of bodywork in the victim's colour. */
  function chips(e: GameEvent, count: number, s: number) {
    kit.team(e.id, victim);
    for (let i = kit.some(count); i > 0; i--) {
      const a = Math.atan2(n.x, n.z) + (Math.random() - 0.5) * 2.6,
        v = 3 + Math.random() * 6 * s,
        size = 0.18 + Math.random() * 0.22;
      kit.solids.toss(e.x, 0.9, e.z, Math.sin(a) * v, 4 + Math.random() * 5, Math.cos(a) * v, {
        life: 0.9 + Math.random() * 0.4,
        size: [size, size * 1.6, size * 0.6],
        taper: Math.random() * 0.7,
        color: i % 3 === 0 ? victim : i % 3 === 1 ? PALETTE.pearl : PALETTE.dark,
        heat: 0.6,
      });
    }
  }

  /** The shield holds: hexagons light up and throw the sparks back at the attacker. */
  function block(e: GameEvent) {
    normal(e);
    const s = strength(e),
      w = kit.weight(e.id, e.sourceId, e.x, e.z);
    kit.hexes.emit("block", e.id, PALETTE.cyan, 2.1, 0.5, 2.5, -n.x, -n.z);
    for (let i = kit.some(22 * s * w); i > 0; i--) {
      const spread = (Math.random() - 0.5) * 2.7,
        c = Math.cos(spread), sn = Math.sin(spread),
        v = 5 + Math.random() * 8;
      kit.sparks.emit(
        TINTED,
        e.x, 0.9, e.z,
        -(n.x * c - n.z * sn) * v, 1 + Math.random() * 6, -(n.z * c + n.x * sn) * v,
        { tint: PALETTE.cyan },
      );
    }
    kit.sparks.emit(FLARE, e.x, 1.1, e.z, 0, 0, 0, { scale: 7 * w, tint: PALETTE.cyan, rot: 0 });
    kit.rings.emit(e.x, 0.9, e.z, {
      from: 0.4, to: 2.5 * w, band: 0.5, life: 0.32, color: PALETTE.cyan, power: 1.6, nx: n.x, nz: n.z,
    });
    kit.lights.flash(e.x, 1, e.z, PALETTE.cyan, 1.9 * w, 8, 0.36);
  }

  return {
    bump,
    block,
    hit(e: GameEvent) {
      if (e.panel === "side" || (!e.panel && (e.damage ?? 0) < 30)) side(e);
      else rear(e);
    },
  };
}
