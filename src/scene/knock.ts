import type { Frame } from "./contract";
import { CAR_COUNT } from "./contract";

/**
 * How a struck car moves in the picture: it hops, spins, fishtails or flies. The simulation keeps the
 * real place and heading, so every curve here starts and ends at zero. The cars part draws it, the
 * effects follow it, and the camera feels it.
 */
export type Knock = {
  kind: "none" | "rear" | "side" | "spin" | "fly";
  /** Seconds since the contact, with a head start, so a frozen first frame already shows the blow. */
  age: number;
  life: number;
  /** Where the blow sends the car, +1 or -1 around its height axis. */
  way: number;
  /** Offset from the place of the simulation, metres. */
  x: number;
  y: number;
  z: number;
  /** Extra heading, pitch (nose up) and roll, radians. */
  turn: number;
  pitch: number;
  roll: number;
  /** Height and lean of the hop. */
  hop: number;
  leanX: number;
  leanZ: number;
  /** True in the one frame in which the car comes down. */
  landed: boolean;
  /** A ram on turbo or out of a drop threw it. */
  hard: boolean;
};

/** The effects of a ram start this much earlier than the ram. The match holds the first picture. */
export const LEAD = 0.05;
const TAU = Math.PI * 2;

const make = (): Knock => ({
  kind: "none", age: 0, life: 1, way: 1, x: 0, y: 0, z: 0, turn: 0, pitch: 0, roll: 0,
  hop: 0, leanX: 0, leanZ: 0, landed: false, hard: false,
});

function rest(k: Knock) {
  k.kind = "none";
  k.x = k.y = k.z = k.turn = k.pitch = k.roll = 0;
  k.landed = k.hard = false;
}

function pose(k: Knock, reduced: boolean) {
  const t = Math.min(1, k.age / k.life),
    left = 1 - t;
  // The hop takes the first three quarters. The tail end lets the springs settle.
  const h = Math.min(1, t / (k.kind === "fly" ? 1 : 0.76)),
    up = 4 * h * (1 - h);
  k.y = k.hop * up;
  k.x = k.z = k.turn = k.pitch = k.roll = 0;
  if (reduced) return;
  if (k.kind === "fly") {
    const over = 1 - (1 - t) ** 1.35;
    k.x = k.leanX * Math.sin(Math.PI * t);
    k.z = k.leanZ * Math.sin(Math.PI * t);
    // The tail goes over the nose once, with a full turn, and it lands on its wheels.
    k.pitch = -TAU * over;
    k.turn = k.way * TAU * over;
    k.roll = k.way * 0.5 * Math.sin(Math.PI * t);
  } else if (k.kind === "spin") {
    k.turn = k.way * TAU * (1 - left ** 2.3);
    k.pitch = -0.3 * up * left;
    k.roll = -k.way * 0.22 * up;
  } else {
    const wide = k.kind === "rear" ? 1.15 : 0.5;
    // One big swing, one small swing back.
    k.turn = k.way * wide * Math.sin(t * TAU * 0.92) * left ** 1.1;
    k.pitch = k.kind === "rear" ? -0.3 * up * left : 0;
    k.roll = -k.way * (k.kind === "rear" ? 0.12 : 0.3) * up;
  }
}

export const knock = {
  cars: Array.from({ length: CAR_COUNT }, make),
  /** 1 right after a ram of the followed car that deserves it. The camera punches in and lets go. */
  punch: 0,
  game: null as Frame["game"] | null,

  /** Reads the events of this frame and moves every struck car on. `lens` = the camera of the last frame. */
  update({ game, events, poses, reduced, focus }: Frame, dt: number, lens: { x: number; z: number }) {
    if (game !== knock.game) {
      knock.game = game;
      knock.punch = 0;
      for (const k of knock.cars) rest(k);
    }
    for (const k of knock.cars) {
      if (k.kind === "none") continue;
      if (k.landed || (k.kind !== "fly" && k.age >= k.life)) {
        rest(k);
        continue;
      }
      k.age += dt;
      if (k.kind === "fly" && k.age >= k.life) k.landed = true;
      pose(k, reduced);
    }
    knock.punch *= Math.exp(-dt * 9);
    if (knock.punch < 0.01) knock.punch = 0;
    for (const e of events) {
      if ((e.kind !== "hit" && e.kind !== "wreck") || e.sourceId === undefined) continue;
      const k = knock.cars[e.id],
        victim = game.cars[e.id],
        source = game.cars[e.sourceId];
      if (!k || !victim || !source || victim.fallen) continue;
      const i = e.id * 3,
        x = poses[i], z = poses[i + 1], a = poses[i + 2];
      const own = e.id === focus,
        mine = e.sourceId === focus,
        rear = e.panel === "rear" || (!e.panel && (e.damage ?? 0) >= 30),
        // The contact says it for a hit. A wreck is told in the same frame, right after its hit.
        hard = source.boosting || (e.dive ?? 0) > 0.45 || (e.kind === "wreck" && k.hard);
      // The tail swings away from the side on which the blow landed.
      const side = (source.x - x) * Math.cos(a) + (source.z - z) * Math.sin(a);
      k.way = side > 0 ? -1 : 1;
      k.landed = false;
      k.hard = hard;
      k.age = LEAD;
      k.leanX = k.leanZ = 0;
      if (e.kind === "wreck") {
        if (e.sourceId !== 0 || own) continue;
        // The knockout of the child: the rival flies up towards the camera.
        const dx = lens.x - x, dz = lens.z - z,
          d = Math.hypot(dx, dz) || 1,
          // It passes beside the lens, never through it. A car that is already close flies away.
          lean = Math.max(-6, Math.min(8, d - 8)),
          aside = k.way * 2.6;
        k.kind = "fly";
        k.life = reduced ? 0.7 : 1.3;
        k.hop = reduced ? 1 : 5.8;
        k.leanX = (dx / d) * lean - (dz / d) * aside;
        k.leanZ = (dz / d) * lean + (dx / d) * aside;
        if (mine) knock.punch = 1;
      } else if (rear) {
        // The child keeps its way: its own car never spins round.
        k.kind = hard && !own ? "spin" : "rear";
        k.life = k.kind === "spin" ? 0.72 : 0.56;
        k.hop = (k.kind === "spin" ? 1.9 : 1.15) * (reduced ? 0.3 : 1);
        if (mine && hard) knock.punch = Math.max(knock.punch, 0.8);
      } else {
        k.kind = "side";
        k.life = 0.42;
        k.hop = (hard ? 0.75 : 0.45) * (reduced ? 0.4 : 1);
      }
      // Ice holds a frozen car in its place.
      if (victim.freeze > 0 && k.kind !== "fly") {
        k.kind = "side";
        k.life = 0.3;
        k.hop = 0;
      }
      pose(k, reduced);
    }
    if (reduced) knock.punch = 0;
  },
};
