import * as T from "three";
import { CAR_COUNT } from "../contract";
import type { Car } from "../../sim/types";
import { CHANNELS, PALETTE } from "./kit";
import type { Kit } from "./kit";
import type { RibbonLook } from "./ribbons";
import { CELL, look } from "./sprites";
import { knock } from "../knock";
import { terrain } from "../terrain";
import { base } from "./pool";

const JET = look({ cell: CELL.streak, mode: "streak", size: [0.24, 0.1], vary: 0.4, life: [0.14, 0.3], power: 2.8, drag: 3 });
const KICK = look({ cell: CELL.flare, size: [2.6, 0.6], life: 0.2, power: 2.4 });
const DUST = look({ cell: CELL.wisp, size: [0.5, 1.8], vary: 0.3, life: [0.4, 0.75], power: 0.5, additive: 0, alpha: 0.26, drag: 2, gravity: -0.6, spin: 0.1, floor: true });
const PUFF = look({ cell: [CELL.puffA, CELL.puffB], size: [0.5, 1.9], vary: 0.3, life: [0.35, 0.6], power: 0.6, additive: 0, alpha: 0.4, drag: 2.6, spin: 0.12, floor: true });
const ICE_SPRAY = look({ cell: CELL.streak, mode: "streak", size: [0.17, 0.07], vary: 0.5, life: [0.3, 0.6], power: 2.3, color: 0xeafcff, fade: 0x86d8ff, drag: 1.6, gravity: 9, floor: true });
const SNOW = look({ cell: [CELL.puffA, CELL.wisp], size: [0.35, 1.9], vary: 0.4, life: [0.35, 0.7], power: 1.9, color: 0xe4f7ff, additive: 0.2, alpha: 0.32, drag: 2.2, gravity: 2, spin: 0.15, floor: true });
const SURGE = look({ cell: CELL.streak, mode: "orbitStreak", size: [0.4, 0.3], vary: 0.3, life: [0.42, 0.6], power: 2.4, drag: -4.4 });
const SURGE_POP = look({ cell: CELL.flare, mode: "pop", size: [0.3, 1], life: 0.32, power: 2.2 });
const SURGE_BOLT = look({ cell: CELL.bolt, mode: "pop", size: [0.3, 1], life: 0.55, power: 1.5, color: 0xffda37, additive: 0 });
const RISE = look({ cell: CELL.dot, mode: "orbit", size: [0.16, 0.05], vary: 0.4, life: [0.4, 0.75], power: 2.4 });

/** Turbo, tyre marks, ice spray, dust and the 14 second charge. */
export function createDriving(kit: Kit) {
  const team = new T.Color(),
    dust = new T.Color();
  const wasBoosting = new Uint8Array(CAR_COUNT);
  const trail: RibbonLook = { color: team, power: 2, width: 0.62, life: 0.66, alpha: 0.9, additive: 1 };
  const rubber: RibbonLook = { color: new T.Color(0x05060f), power: 1, width: 0.36, life: 3.6, alpha: 0.5, additive: 0, mark: "rubber" };
  const scratch: RibbonLook = { color: new T.Color(0xc4efff), power: 1.25, width: 0.42, life: 2.8, alpha: 0.85, additive: 0.6, mark: "ice" };
  let rush = 0;

  function ignite(c: Car, x: number, z: number, fx: number, fz: number) {
    const w = kit.weight(c.id, undefined, x, z);
    for (const s of [-0.8, 0.8]) {
      const px = x - fx * 2 - fz * s, pz = z - fz * 2 + fx * s;
      kit.sparks.emit(KICK, px, 0.9, pz, c.vx, 0, c.vz, { tint: team, scale: w });
      for (let i = kit.some(9 * w); i > 0; i--) {
        const v = 6 + Math.random() * 12, r = () => (Math.random() - 0.5) * 5;
        kit.sparks.emit(JET, px, 0.85, pz, c.vx * 0.4 - fx * v + r(), r() * 0.5 + 1, c.vz * 0.4 - fz * v + r(), { tint: team, scale: 1.3 });
      }
      if (kit.overFloor(px, pz))
        for (let i = kit.some(3 * w); i > 0; i--)
          kit.smoke.emit(PUFF, px, 0.35, pz, -fx * 6 - fz * s * 4, 0.6, -fz * 6 + fx * s * 4, { tint: dust });
    }
    kit.rings.emit(x - fx * 2.3, 0.95, z - fz * 2.3, { from: 0.4, to: 2.5 * w, band: 0.6, life: 0.3, color: team, power: 1.7, nx: fx, nz: fz });
    kit.lights.flash(-fx * 2.6, 0.7, -fz * 2.6, team, 1.6 * w, 7, 0.4, c.id);
  }

  function drive(c: Car, icy: boolean) {
    const p = kit.anchors[c.id],
      fx = Math.sin(p.z), fz = -Math.cos(p.z),
      first = c.id * CHANNELS,
      moving = Math.hypot(c.vx, c.vz),
      // A car that a hard ram threw drags a burning track on the two channels of its turbo.
      dragged = knock.cars[c.id].hard,
      working = c.hp > 0 && !c.fallen && c.ghost <= 0;
    kit.team(c.id, team);
    // Everything here happens at the tail, which is lower than the middle on the way up a hill.
    base.y = p.w - (c.air ? 0 : terrain.incline(p.x, p.y, p.z).along * 1.9);

    if (working && c.boosting && moving > 2) {
      if (!wasBoosting[c.id]) ignite(c, p.x, p.y, fx, fz);
      for (let k = 0; k < 2 && !dragged; k++) {
        const s = k ? 0.83 : -0.83;
        kit.ribbons.extend(first + k, p.x - fx * 1.95 - fz * s, base.y + 0.8, p.y - fz * 1.95 + fx * s, fx, fz, trail);
      }
      if (!kit.reduced)
        for (let i = kit.often(26); i > 0; i--) {
          const s = Math.random() < 0.5 ? -0.83 : 0.83;
          kit.sparks.emit(JET, p.x - fx * 2 - fz * s, 0.8, p.y - fz * 2 + fx * s, c.vx * 0.5 - fx * 7 + (Math.random() - 0.5) * 2, Math.random() * 1.6, c.vz * 0.5 - fz * 7 + (Math.random() - 0.5) * 2, { tint: team });
        }
    } else {
      for (let k = 0; k < 2 && !dragged; k++) kit.ribbons.stop(first + k);
    }
    wasBoosting[c.id] = working && c.boosting ? 1 : 0;

    // Sideways speed across the tyres is a skid.
    const slip = Math.abs(c.vx * -fz + c.vz * fx),
      grounded = !c.fallen && !c.air && c.ghost <= 0 && knock.cars[c.id].y < 0.12 && kit.overFloor(p.x, p.y);
    const marks = grounded && moving > 4 && (slip > (icy ? 2.4 : 1.6) || (c.boosting && working));
    for (let k = 0; k < 2; k++) {
      const s = k ? 1.15 : -1.15, channel = first + 2 + k;
      if (!marks) {
        kit.ribbons.stop(channel);
        continue;
      }
      const x = p.x - fx * 1.1 - fz * s, z = p.y - fz * 1.1 + fx * s;
      kit.ribbons.mark(channel, x, base.y, z, icy ? scratch : rubber);
    }
    if (!grounded || moving < 4) return;
    const side = Math.random() < 0.5 ? -1.15 : 1.15,
      x = p.x - fx * 1.3 - fz * side, z = p.y - fz * 1.3 + fx * side,
      near = c.id === kit.frame.focus ? 1 : 0.5;
    if (icy) {
      // Snow is thrown to the outside of the turn, so the plume shows which way the car slides.
      const cut = Math.min(slip, 6), out = c.vx * -fz + c.vz * fx > 0 ? 1 : -1;
      for (let i = kit.often((8 + cut * 11) * near); i > 0; i--) {
        const v = out * (1 + cut * 0.6) * Math.random();
        kit.sparks.emit(ICE_SPRAY, x, 0.1, z, c.vx * 0.3 - fz * v, 1.5 + Math.random() * (2 + cut * 0.5), c.vz * 0.3 + fx * v);
      }
      if (cut > 1.5 || c.boosting)
        for (let i = kit.often((8 + cut * 3) * near); i > 0; i--) {
          const v = out * (0.6 + cut * 0.35);
          kit.smoke.emit(SNOW, x, 0.25, z, c.vx * 0.25 - fz * v, 1 + Math.random() * 1.6, c.vz * 0.25 + fx * v);
        }
    } else {
      for (let i = kit.often((c.boosting ? 15 : 2.5 + Math.min(slip, 5) * 4) * near); i > 0; i--)
        kit.smoke.emit(DUST, x, 0.3, z, c.vx * 0.18, 0.5, c.vz * 0.18, { tint: dust });
    }
  }

  return {
    update() {
      const { game, focus, theme, view, camera, dt } = kit.frame;
      dust.setHex(theme.rock).lerp(PALETTE.steel, 0.35);
      for (const c of game.cars) drive(c, theme.kind === "ice");

      const c = game.cars[focus] ?? game.cars[0],
        speed = Math.hypot(c.vx, c.vz);
      rush = kit.reduced || view === "outro" || kit.frame.quality.tier === "low"
        ? 0
        : T.MathUtils.clamp((speed - 13) / 22, 0, 0.3) + (c.boosting && c.hp > 0 ? 0.6 : 0);
      kit.speedLines.update(rush, camera.aspect, dt);
      if (kit.reduced) kit.speedLines.mesh.visible = false;
    },

    /** Energy spirals into the car and locks in with a flash. Loud for the child, a hint for others. */
    charge(id: number) {
      const own = id === kit.frame.focus;
      if (!own) {
        for (let i = kit.some(6); i > 0; i--)
          kit.sparks.emit(RISE, 1.4, 0.3, Math.random() * 6.28, 0, 2.6, 2, { anchor: id, tint: PALETTE.gold });
        return;
      }
      kit.team(id, team);
      for (let i = kit.some(34), n = i; i > 0; i--)
        kit.sparks.emit(SURGE, 4.6 + Math.random() * 1.4, 0.2 + Math.random() * 2.8, (i / n) * 12.56, -2.6, (Math.random() - 0.5) * 0.6, 1.1, {
          anchor: id, tint: i % 3 ? team : PALETTE.gold, delay: Math.random() * 0.16,
        });
      kit.rings.emit(0, 0.07, 0, { from: 6, to: 1.5, band: 1.3, life: 0.5, color: team, power: 1.5, anchor: id, steady: true });
      kit.rings.emit(0, 0.07, 0, { from: 1.6, to: 4.6, band: 1.2, life: 0.45, color: PALETTE.gold, power: 1.6, wall: 1.1, anchor: id, delay: 0.5 });
      kit.sparks.emit(SURGE_POP, 0, 1.2, 0, 0, 0, 0, { anchor: id, tint: team, scale: 6, delay: 0.48, rot: 0 });
      kit.sparks.emit(SURGE_BOLT, 0, 2.7, 0, 0, 1.4, 0, { anchor: id, scale: 2.1, delay: 0.5, rot: 0.15 });
      for (let i = kit.some(12); i > 0; i--)
        kit.sparks.emit(RISE, 1.5, 0.4, Math.random() * 6.28, 0.6, 3.2, 1.5, { anchor: id, tint: PALETTE.gold, delay: 0.5 });
      kit.lights.flash(0, 1.4, 0, team, 2, 8, 0.7, id, 0.44, 0.08);
    },
    clear() {
      wasBoosting.fill(0);
    },
  };
}
