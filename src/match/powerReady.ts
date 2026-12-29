import { freezeTarget } from "../sim/powers.ts";
import { HEALTH } from "../sim/rules.ts";
import type { Game, Power } from "../sim/types.ts";

export function canUsePower(game: Game) {
  const me = game.cars[0];
  if (!me.power || me.fallen) return false;
  if (me.power === "repair") return me.hp > 0 && me.hp < HEALTH;
  return me.power !== "freeze" || Boolean(freezeTarget(game, me));
}

const HOLD = 0.6;

export function createPowerReady() {
  let power: Power | null = null,
    ready = false,
    changedAt = 0,
    missedAt = -Infinity;
  return {
    ready: false,
    coach: false,
    /** A press just failed: the lamp must not contradict the "not now" picture. */
    refuse(now: number) {
      ready = this.ready = this.coach = false;
      changedAt = missedAt = now;
    },
    update(game: Game) {
      const held = game.cars[0].power,
        usable = canUsePower(game),
        now = game.time;
      if (held !== power) {
        power = held;
        ready = usable;
        changedAt = now;
        missedAt = -Infinity;
      } else if (power !== "freeze" || now - changedAt >= HOLD - 1e-7) {
        if (usable !== ready) changedAt = now;
        ready = usable;
      }
      if (power === "freeze" && !usable) missedAt = now;
      this.ready = ready;
      // The lamp has a minimum dwell. The hand leaves immediately and returns
      // only after the target stays available, so it cannot point at a refusal.
      this.coach = ready && usable && now - missedAt >= HOLD - 1e-7;
    },
  };
}
