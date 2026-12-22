import * as T from "three";
import { PALETTE } from "./kit";
import type { Kit } from "./kit";
import { terrain } from "../terrain";
import { base } from "./pool";
import { CELL, look } from "./sprites";
import { STREAM } from "./streams";

const ROCKET = look({ cell: CELL.streak, mode: "streak", size: [0.35, 0.2], life: 0.6, power: 2.4, color: 0xfff0c0, drag: 1.2, gravity: 4 });
const BURST = look({ cell: CELL.streak, mode: "streak", size: [0.62, 0.3], vary: 0.3, life: [0.8, 1.4], power: 2.4, drag: 2.1, gravity: 5 });
const GLITTER = look({ cell: CELL.flare, size: [0.9, 0.2], vary: 0.5, life: [0.7, 1.5], power: 2, drag: 2, gravity: 3.4, spin: 0.4 });
const POP = look({ cell: CELL.glow, size: [1, 7], life: 0.4, power: 1.1, alpha: 0.7 });
const LANTERN = look({ cell: CELL.halo, size: [0.35, 0.7], vary: 0.4, life: [2, 3], power: 1.1, alpha: 0.55, gravity: -0.35, drag: 0.6 });

const SIDES = [-0.55, 0.6, 0.05, -0.8, 0.35];
/** The result panel covers the left 56% from here on, so the party moves to the free right side. */
const PANEL_AT = 2.4;
const FREE_SIDES = [0.3, 0.88, 0.55, 0.2, 0.74];
const PARTY = [PALETTE.cyan, PALETTE.gold, PALETTE.coral, PALETTE.green, PALETTE.magenta, PALETTE.white];

/** The end of a round around the winner's car. */
export function createCelebration(kit: Kit) {
  const spot = new T.Vector3();
  let since = -1,
    nextRocket = 0,
    rockets = 0;

  /** x, y, z are a place in the picture, so its height is a world height. */
  function firework(x: number, y: number, z: number, color: T.Color, size: number) {
    const ground = base.y;
    kit.fromZero();
    // The rocket climbs for 0.55 s, then everything else is born with that delay.
    const delay = 0.55;
    kit.sparks.emit(ROCKET, x, y - 9, z, 0, 23, 0);
    kit.sparks.emit(POP, x, y, z, 0, 0, 0, { tint: color, delay, scale: size });
    for (let i = kit.some(46), n = i; i > 0; i--) {
      // Points spread evenly over a ball give a round, designed burst.
      const h = 1 - (2 * (i - 0.5)) / n,
        r = Math.sqrt(1 - h * h), a = i * 2.4, v = 19 * size;
      kit.sparks.emit(BURST, x, y, z, Math.cos(a) * r * v, h * v, Math.sin(a) * r * v, { tint: i % 4 ? color : PALETTE.white, delay });
    }
    for (let i = kit.some(8); i > 0; i--)
      kit.sparks.emit(GLITTER, x, y, z, (Math.random() - 0.5) * 12 * size, (Math.random() - 0.5) * 12 * size, (Math.random() - 0.5) * 12 * size, { tint: PALETTE.gold, delay: delay + 0.15 });
    if (rockets % 2 === 0) kit.lights.flash(x * 0.6, 5, z * 0.6, color, 1.3, 26, 0.9, -1, delay, 0.12);
    base.y = ground;
  }

  function party(x: number, z: number, camera: T.Camera) {
    const { dt } = kit.frame;
    nextRocket -= dt;
    if (nextRocket <= 0) {
      const calm = since > PANEL_AT;
      nextRocket = calm ? 0.95 + Math.random() * 0.5 : 0.36 + Math.random() * 0.16;
      // Placed on the picture, not in the world, so every burst is in view and frames the winner.
      const side = (calm ? FREE_SIDES : SIDES)[rockets % SIDES.length];
      kit.onScreen(side + (Math.random() - 0.5) * (calm ? 0.1 : 0.2), 0.62 + Math.random() * 0.2, 27 + Math.random() * 8, spot);
      firework(spot.x, spot.y, spot.z, PARTY[rockets % 5], (calm ? 0.7 : 0.85) + Math.random() * 0.35);
      rockets++;
    }
    for (let i = kit.often(since < 0.6 ? 70 : since < PANEL_AT ? 26 : 15); i > 0; i--) {
      const a = Math.random() * 6.28, r = 2 + Math.random() * 6;
      confetti(x + Math.sin(a) * r, 5 + Math.random() * 3, z + Math.cos(a) * r, 0, 0.5, 0, 1);
    }
    const lit = Math.min(1, since * 1.5);
    // The lamps stand behind the car as the camera sees it, so no beam washes over the lens.
    const away = Math.atan2(x - camera.position.x, z - camera.position.z);
    for (let i = 0; i < 4; i++) {
      const a = away + (i - 1.5) * 0.75,
        swing = kit.reduced ? 0.4 : Math.sin(kit.clock * 0.9 + i * 1.7) * 0.7;
      const px = x + Math.sin(a) * 8, pz = z + Math.cos(a) * 8,
        tx = px + Math.sin(a + swing) * 5, tz = pz + Math.cos(a + swing) * 5;
      kit.streams.add(STREAM.sweep, px, terrain.height(px, pz) + 0.05, pz, (px + tx) / 2, base.y + 7, (pz + tz) / 2, tx, base.y + 14, tz, 3, PARTY[i], 1, lit * 0.5);
    }
  }

  function confetti(x: number, y: number, z: number, vx: number, vy: number, vz: number, bright: number) {
    const { position } = kit.frame.camera;
    if (Math.hypot(x - position.x, base.y + y - position.y, z - position.z) < 5) return;
    kit.solids.flutter(x, y, z, vx, vy, vz, {
      life: 3 + Math.random(), size: [0.17, 0.26, 0.015], heat: -1, color: PARTY[Math.floor(Math.random() * PARTY.length * bright)],
    });
  }

  /** The child did not win: warm lanterns and a little confetti. Kind, not a funeral. */
  function lanterns(x: number, z: number) {
    for (let i = kit.often(5); i > 0; i--) {
      const a = Math.random() * 6.28, r = 2.5 + Math.random() * 7;
      kit.sparks.emit(LANTERN, x + Math.sin(a) * r, 0.4 + Math.random() * 1.5, z + Math.cos(a) * r, 0, 0.9, 0, { tint: Math.random() < 0.6 ? PALETTE.gold : PALETTE.cyan });
    }
    for (let i = kit.often(4); i > 0; i--) {
      const a = Math.random() * 6.28, r = 2 + Math.random() * 5;
      confetti(x + Math.sin(a) * r, 5, z + Math.cos(a) * r, 0, 0.2, 0, 0.5);
    }
    const lit = Math.min(1, since) * 0.3,
      { position } = kit.frame.camera,
      away = Math.atan2(x - position.x, z - position.z);
    for (let i = 0; i < 2; i++) {
      const a = away + (i - 0.5) * 1.3, px = x + Math.sin(a) * 6, pz = z + Math.cos(a) * 6;
      kit.streams.add(STREAM.sweep, px, terrain.height(px, pz) + 0.05, pz, px, base.y + 6, pz, px * 0.98, base.y + 12, pz * 0.98, 3, PALETTE.cyan, 0.8, lit);
    }
  }

  return {
    update() {
      const { view, game, focus, camera, dt } = kit.frame;
      if (view !== "outro") {
        since = -1;
        return;
      }
      kit.fromCar(kit.anchors[focus] ? focus : 0);
      const p = kit.anchors[focus] ?? kit.anchors[0],
        won = game.winner !== null && game.winner === game.cars[0].team;
      if (since < 0) {
        since = 0;
        nextRocket = 0.05;
        rockets = 0;
        if (won) {
          for (let i = kit.some(46), n = i; i > 0; i--) {
            // Two confetti cannons beside the car.
            const s = i % 2 ? 1 : -1, a = p.z + (s * Math.PI) / 2;
            const v = 5 + Math.random() * 7, spread = (Math.random() - 0.5) * 1.2;
            confetti(p.x + Math.sin(a) * 3, 0.6, p.y - Math.cos(a) * 3, -Math.sin(a + spread) * v * 0.6, 13 + Math.random() * 9, Math.cos(a + spread) * v * 0.6, 1);
          }
          kit.rings.emit(p.x, 0.08, p.y, { from: 2, to: 11, band: 2.4, life: 0.8, color: PALETTE.gold, power: 1.5, wall: 1.2 });
          kit.lights.flash(0, 2, 0, PALETTE.gold, 1.8, 12, 1.4, focus, 0, 0.15);
        }
      }
      since += dt;
      if (won) party(p.x, p.y, camera);
      else lanterns(p.x, p.y);
    },
  };
}
