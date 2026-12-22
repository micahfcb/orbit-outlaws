import type { Input } from "../sim/types.ts";

/** A press shorter than this is a tap: the short burst finishes by itself. */
export const TAP_MS = 180;
const LEFT = ["arrowleft", "a"],
  RIGHT = ["arrowright", "d"],
  BOOST = [" ", "shift"];

/**
 * Wheel, turbo, power and keyboard in one place. Every control remembers its own pointer,
 * so two thumbs never mix and a cancelled touch frees only its own control.
 */
export function createControls() {
  const input: Input = { steer: 0, turbo: false, tap: false, power: false };
  const keys = new Set<string>();
  let wheelId: number | null = null,
    wheel = 0,
    turboId: number | null = null,
    turboAt = 0,
    keyAt = 0;
  const holds = (names: string[]) => names.some((k) => keys.has(k));
  const target = () =>
    holds(RIGHT) ? (holds(LEFT) ? 0 : 1) : holds(LEFT) ? -1 : wheel;
  const syncTurbo = () => {
    input.turbo = turboId !== null || holds(BOOST);
  };

  return {
    input,
    /** Where the wheel should be drawn, -1 to 1. Follows the thumb with no delay. */
    get target() {
      return target();
    },
    get steering() {
      return wheelId !== null;
    },
    get boosting() {
      return input.turbo;
    },
    wheelDown(id: number, value: number) {
      if (wheelId !== null) return false;
      wheelId = id;
      wheel = clamp(value);
      return true;
    },
    wheelMove(id: number, value: number) {
      if (wheelId === id) wheel = clamp(value);
    },
    wheelUp(id: number) {
      if (wheelId !== id) return;
      wheelId = null;
      wheel = 0;
    },
    /** Pushes from the very next tick. */
    turboDown(id: number, now: number) {
      if (turboId !== null) return false;
      turboId = id;
      turboAt = now;
      syncTurbo();
      return true;
    },
    turboUp(id: number, now: number, cancelled = false) {
      if (turboId !== id) return;
      turboId = null;
      // Also covers a press and release between two ticks.
      if (!cancelled && now - turboAt < TAP_MS) input.tap = true;
      syncTurbo();
    },
    tapTurbo() {
      input.tap = true;
    },
    firePower() {
      input.power = true;
    },
    keyDown(key: string, now: number) {
      // A held key repeats. Only its first press counts.
      if (BOOST.includes(key) && !keys.has(key)) keyAt = now;
      keys.add(key);
      syncTurbo();
    },
    keyUp(key: string, now: number) {
      if (keys.delete(key) && BOOST.includes(key) && now - keyAt < TAP_MS)
        input.tap = true;
      syncTurbo();
    },
    /** Once per display frame. Steers in quickly, straightens a little softer. */
    frame(dt: number) {
      const to = target(),
        rate = to === 0 && wheelId === null ? 11 : 34;
      input.steer += (to - input.steer) * (1 - Math.exp(-rate * dt));
      if (Math.abs(input.steer - to) < 0.004) input.steer = to;
    },
    /** After a tick has read the one-tick flags. */
    spent() {
      input.tap = false;
      input.power = false;
    },
    clear() {
      keys.clear();
      wheelId = turboId = null;
      wheel = 0;
      input.steer = 0;
      input.turbo = input.tap = input.power = false;
    },
  };
}
export type Controls = ReturnType<typeof createControls>;

function clamp(n: number) {
  return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0;
}
