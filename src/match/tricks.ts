import { edgeAfter } from "../game.ts";
import { fromSolid } from "../sim/ground.ts";
import { RADIUS } from "../sim/rules.ts";
import type { Stage } from "../sim/stage.ts";
import type { Arena, Game } from "../sim/types.ts";

/**
 * The fourth star: one trick per stage, made from what is special there.
 * dive: ram a rival out of a drop or down a hill, or just after a jump off a ledge. pad: ram soon after a speed pad.
 * bounce: ram soon after a springy bumper.
 * crash: ram a rival so that it slams into a block. The round barrier does not count.
 * flee: drive on the shaking part, leave in time and see it fall.
 */
export type Trick = "dive" | "pad" | "bounce" | "crash" | "flee";

/** From this much `dive` on, a ram counts as straight out of a drop or down a steep hill. */
export const DIVE = 0.3;
/** Seconds after a pad or a bumper in which a ram still counts. */
const FRESH = 3,
  /** Seconds a rammed rival may slide before it slams into something. */
  SLIDE = 0.6,
  /** Seconds after the wheels left a ledge in which a ram still comes from above. */
  LEAP = 1.5,
  /** A drop of this many metres is a ledge, a smaller one just a bump in the floor. */
  LEDGE = 0.5;

const TRICKS: Record<Arena, Trick> = {
  lava: "pad",
  ice: "crash",
  meteor: "pad",
  comet: "bounce",
  crumble: "dive",
  solar: "pad",
  reactor: "crash",
  core: "bounce",
  glacier: "dive",
  frost: "flee",
  eclipse: "flee",
  void: "flee",
};
/** With walls the floor never falls, so those stages ask for a crash instead. */
export const trickOf = (arena: Arena, walls: boolean): Trick =>
  walls && TRICKS[arena] === "flee" ? "crash" : TRICKS[arena];
export const trickWords: Record<Trick, { short: string; spoken: string }> = {
  dive: { short: "From above", spoken: "Ram a rival from high up" },
  pad: { short: "Speed ram", spoken: "Speed pad, then ram a rival" },
  bounce: { short: "Bounce ram", spoken: "Bounce, then ram a rival" },
  crash: { short: "Block smash", spoken: "Smash a rival into a block" },
  flee: {
    short: "Quick escape",
    spoken: "Drive on the red floor, then get away",
  },
};

/** Watches one trick through one round. `observe` is true in the one tick where it succeeds. */
export function createTrick(trick: Trick, stage: Stage | null) {
  const timed = trick === "pad" || trick === "bounce" ? trick : null;
  let helped = -Infinity,
    /** Height and round time when the wheels were last on the floor, and of the last leap. */
    stood = { y: 0, at: 0 },
    leapt = -99,
    shaking = 0,
    done = false;
  /** Round time of the child's newest ram on each car. */
  const rammed = new Map<number, number>();
  function succeeds(game: Game, fallen: number, warning: number) {
    const me = game.cars[0];
    if (trick === "flee") {
      if (!stage || me.fallen || me.hp <= 0) return false;
      // In the air it may still come down where the floor was.
      const survived =
        shaking > 0 &&
        fallen >= shaking &&
        !me.air &&
        edgeAfter(stage, fallen, me.x, me.z) > 0;
      if (warning && !me.air && edgeAfter(stage, warning, me.x, me.z) < 0)
        shaking = warning;
      return survived;
    }
    if (!me.air) stood = { y: me.y, at: game.time };
    else if (stood.y - me.y > LEDGE) leapt = stood.at;
    for (const e of game.events) {
      if (e.id === 0 && e.kind === timed && !me.fallen && me.hp > 0)
        helped = game.time;
      if (
        trick === "crash" &&
        e.kind === "thud" &&
        e.id !== 0 &&
        game.time - (rammed.get(e.id) ?? -99) <= SLIDE &&
        stage?.solids.some((b) => fromSolid(b, e.x, e.z) < RADIUS + 0.3)
      )
        return true;
      if (e.id === 0 || e.sourceId !== 0) continue;
      if (e.kind !== "hit" || !e.damage || me.hp <= 0 || me.fallen) continue;
      rammed.set(e.id, game.time);
      if (
        trick === "dive" &&
        ((e.dive ?? 0) >= DIVE || game.time - leapt <= LEAP)
      )
        return true;
      if (timed && game.time - helped <= FRESH) return true;
    }
    return false;
  }
  return {
    get done() {
      return done;
    },
    remaining(now: number) {
      return timed && !done ? Math.max(0, 1 - (now - helped) / FRESH) : 0;
    },
    observe(game: Game, floor: { fallen: number; warning: number }) {
      if (done) return false;
      return (done = succeeds(game, floor.fallen, floor.warning));
    },
  };
}
