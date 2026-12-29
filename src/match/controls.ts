import type { Input } from "../sim/types.ts";

/** A press shorter than this is a tap: the short burst finishes by itself. */
export const TAP_MS = 180;
export const BUFFER_MS = 150;
type Press = { at: number; pointer?: number };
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
    keyAt = 0,
    turboTap: number | null = null,
    powerPress: Press | null = null;
  const holds = (names: string[]) => names.some((k) => keys.has(k));
  const target = () =>
    holds(RIGHT) ? (holds(LEFT) ? 0 : 1) : holds(LEFT) ? -1 : wheel;
  const heldTurbo = () => turboId !== null || holds(BOOST);
  const syncTurbo = () => {
    input.turbo = heldTurbo();
  };
  const tap = (at: number) => {
    turboTap = at;
    input.tap = true;
  };
  const clearActions = () => {
    turboId = null;
    BOOST.forEach((key) => keys.delete(key));
    turboTap = powerPress = null;
    input.turbo = input.tap = input.power = false;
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
      return heldTurbo();
    },
    get turboPressed() {
      return turboId !== null;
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
      if (cancelled) {
        turboTap = null;
        input.tap = false;
      } else if (now - turboAt < TAP_MS) tap(turboAt);
      syncTurbo();
    },
    tapTurbo(now = performance.now()) {
      tap(now);
    },
    firePower(press?: Press, available = true) {
      powerPress = press ?? null;
      input.power = available;
    },
    cancelPower(pointer: number) {
      if (powerPress?.pointer !== pointer) return;
      powerPress = null;
      input.power = false;
    },
    releasePower(pointer: number) {
      if (powerPress?.pointer === pointer) powerPress.pointer = undefined;
    },
    keyDown(key: string, now: number) {
      // A held key repeats. Only its first press counts.
      if (BOOST.includes(key) && !keys.has(key)) keyAt = now;
      keys.add(key);
      syncTurbo();
    },
    keyUp(key: string, now: number) {
      if (keys.delete(key) && BOOST.includes(key) && now - keyAt < TAP_MS)
        tap(keyAt);
      syncTurbo();
    },
    /** Once per display frame. Steers in quickly, straightens a little softer. */
    frame(dt: number) {
      const to = target(),
        rate = to === 0 && wheelId === null ? 11 : 34;
      input.steer += (to - input.steer) * (1 - Math.exp(-rate * dt));
      if (Math.abs(input.steer - to) < 0.004) input.steer = to;
    },
    /** A tap released on an empty control waits for the first charge tick. */
    prepareTick(
      now: number,
      turbo: boolean,
      power: boolean,
      charging: boolean,
    ) {
      input.turbo = (turbo || charging) && heldTurbo();
      if (turboTap !== null) {
        input.tap = turbo || (charging && now - turboTap <= BUFFER_MS + 1e-7);
        if (input.tap || now - turboTap > BUFFER_MS + 1e-7) turboTap = null;
      }
      if (powerPress && !input.power) {
        if (now - powerPress.at > BUFFER_MS + 1e-7) powerPress = null;
        else input.power = power || charging;
      }
    },
    /** After a tick has read the one-tick flags. */
    spent() {
      if (input.power) powerPress = null;
      input.tap = false;
      input.power = false;
    },
    clearActions,
    clear() {
      keys.clear();
      wheelId = null;
      wheel = 0;
      input.steer = 0;
      clearActions();
    },
  };
}
export type Controls = ReturnType<typeof createControls>;

function clamp(n: number) {
  return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0;
}
