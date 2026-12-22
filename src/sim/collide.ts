/** Contact between cars: who is hurt, who is shoved, and one event per contact. */
import { clamp, facing } from "./maths.ts";
import { apart, diveOf } from "./motion.ts";
import {
  CARS,
  DAMAGE,
  DIVE_BONUS,
  RADIUS,
  roughness,
  TURBO_RAM,
  WRECK_DAMAGE,
} from "./rules.ts";
import { creditShove, emit, stateOf } from "./state.ts";
import type { Car, Game, Panel } from "./types.ts";

/** Half angle of the armoured nose and of the open tail: cos 60 degrees. */
const CONE = 0.5;
const TOUCH = RADIUS * 2;
/** A gap this wide always ends a contact. */
const PART = TOUCH + 1.5;
/** A small gap ends it only after this time, so one crash with a rebound hurts once. */
const GAP = TOUCH + 0.4;
const CRASH_SECONDS = 0.6;

/** The panel that `source` rams on `victim`, or null when no nose meets an open panel. */
export function rammedPanel(victim: Car, source: Car): Panel | null {
  const dx = source.x - victim.x,
    dz = source.z - victim.z;
  if (facing(source.a, -dx, -dz) < CONE) return null;
  const seen = facing(victim.a, dx, dz);
  return seen >= CONE ? null : seen <= -CONE ? "rear" : "side";
}

/** How long a bot keeps clear of the car that hurt it. */
const WARY_SECONDS = 7;

/** Returns true when the ram was a hit or a block. */
function ram(
  game: Game,
  victim: Car,
  source: Car,
  wreckedSource: boolean,
  contact: { x: number; z: number; y: number; speed: number },
): boolean {
  if (victim.team === source.team || victim.hp <= 0) return false;
  const panel = rammedPanel(victim, source);
  if (!panel) return false;
  const state = stateOf(game);
  const dive = diveOf(source, state.cars[source.id]);
  const about = {
    ...contact,
    panel,
    sourceId: source.id,
    ...(dive && { dive }),
  };
  if (victim.shield > 0) {
    emit(game, victim, "block", about);
    return true;
  }
  const damage =
    DAMAGE[panel] *
    (wreckedSource ? WRECK_DAMAGE : 1) *
    (1 + DIVE_BONUS * dive);
  victim.hp = Math.max(0, victim.hp - damage);
  victim.hit = 0.3;
  const { mind } = state.cars[victim.id];
  if (source.id === 0) state.playerHitAt = game.time;
  if (victim.id === 0) state.playerHurtAt = game.time;
  mind.wary = source.id;
  mind.waryUntil = game.time + WARY_SECONDS;
  mind.targetUntil = 0;
  emit(game, victim, "hit", { ...about, damage });
  if (victim.hp === 0) {
    victim.fuel = 0;
    victim.boosting = false;
    if (victim.power === "repair") victim.power = null;
    emit(game, victim, "wreck", { sourceId: source.id });
  }
  return true;
}

export function resolveContacts(game: Game) {
  const state = stateOf(game),
    { contacts, cars } = state;
  for (let i = 0; i < game.cars.length; i++)
    for (let j = i + 1; j < game.cars.length; j++) {
      const a = game.cars[i],
        b = game.cars[j],
        key = i * CARS + j;
      const dx = b.x - a.x,
        dz = b.z - a.z,
        dist = Math.hypot(dx, dz);
      const solid =
        !a.fallen && !b.fallen && a.ghost <= 0 && b.ghost <= 0 && !apart(a, b);
      const settled = game.time - contacts[key] > CRASH_SECONDS;
      if (!solid || dist > PART || (dist > GAP && settled)) {
        contacts[key] = 0;
        continue;
      }
      if (dist >= TOUCH) continue;
      const nx = dist > 0.001 ? dx / dist : 1,
        nz = dist > 0.001 ? dz / dist : 0;
      const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      const fresh = !contacts[key];
      if (fresh) {
        contacts[key] = game.time;
        const contact = {
          x: (a.x + b.x) / 2,
          z: (a.z + b.z) / 2,
          y: (a.y + b.y) / 2,
          speed: Math.max(0, closing),
        };
        // Both rams use the condition at the start of the contact.
        const aWrecked = a.hp <= 0,
          bWrecked = b.hp <= 0;
        const hurtA = ram(game, a, b, bWrecked, contact);
        const hurtB = ram(game, b, a, aWrecked, contact);
        if (!hurtA && !hurtB)
          emit(game, a, "bump", { ...contact, sourceId: b.id });
        if (!bWrecked) cars[i].mind.bumped = true;
        if (!aWrecked) cars[j].mind.bumped = true;
        if (i === 0 && a.team !== b.team) state.playerTouched = game.time;
      }
      // A car that comes down on another one slides off it. It does not jump.
      const overlap = Math.min(0.4, (TOUCH - dist) / 2 + 0.005);
      a.x -= nx * overlap;
      a.z -= nz * overlap;
      b.x += nx * overlap;
      b.z += nz * overlap;
      if (closing <= -0.4) continue;

      const aFront = facing(a.a, nx, nz) >= CONE,
        bFront = facing(b.a, -nx, -nz) >= CONE;
      const headOn = aFront && bFront;
      const impulse = clamp(
        closing * 0.9 + 2,
        headOn ? 7 : 3,
        headOn ? 26 : 20,
      );
      let shareA = bFront && !aFront ? 1.4 : aFront && !bFront ? 0.35 : 1;
      let shareB = aFront && !bFront ? 1.4 : bFront && !aFront ? 0.35 : 1;
      // A shield is a trampoline: the shielded car stands and the other one flies.
      const shieldA = a.shield > 0 && b.shield <= 0 && a.team !== b.team,
        shieldB = b.shield > 0 && a.shield <= 0 && a.team !== b.team;
      if (shieldA) [shareA, shareB] = [0.25, 1.5];
      if (shieldB) [shareA, shareB] = [1.5, 0.25];
      const dive = Math.max(
        aFront ? diveOf(a, cars[i]) : 0,
        bFront ? diveOf(b, cars[j]) : 0,
      );
      const force =
        (shieldA || shieldB ? Math.max(12, impulse) : impulse) *
        (1 + DIVE_BONUS * dive);
      if (!headOn && a.team !== b.team) {
        if (bFront && b.boosting) shareA *= turboRam(game, a);
        if (aFront && a.boosting) shareB *= turboRam(game, b);
      }
      push(a, cars[i], -nx * force * shareA, -nz * force * shareA);
      push(b, cars[j], nx * force * shareB, nz * force * shareB);
      creditShove(game, a, b);
      creditShove(game, b, a);
    }
}

/** How much farther a ram in turbo throws this car. New drivers feel no difference. */
const turboRam = (game: Game, victim: Car) =>
  1 + TURBO_RAM * (victim.id === 0 ? roughness(game.config) : 1);

function push(
  c: Car,
  hidden: { kickX: number; kickZ: number },
  x: number,
  z: number,
) {
  c.vx += x;
  c.vz += z;
  hidden.kickX += x;
  hidden.kickZ += z;
}
