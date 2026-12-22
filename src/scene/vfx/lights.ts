import * as T from "three";
import { FLASH_COUNT } from "../contract";
import type { SharedUniforms } from "../contract";
import { base } from "./pool";

type Flash = {
  x: number;
  y: number;
  z: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  born: number;
  life: number;
  /** Seconds to full strength. A soft rise keeps flashes from strobing. */
  rise: number;
  anchor: number;
  level: number;
};

/** The four lights effects may throw on the floor and the cars. A new flash replaces the weakest. */
export function createLights(shared: SharedUniforms) {
  const flashes: Flash[] = Array.from({ length: FLASH_COUNT }, () => ({
    x: 0, y: 0, z: 0, radius: 1, r: 0, g: 0, b: 0,
    born: -1e4, life: 1, rise: 0.03, anchor: -1, level: 0,
  }));
  let clock = 0;

  return {
    begin(now: number) {
      clock = now;
    },
    flash(
      x: number,
      y: number,
      z: number,
      color: T.Color,
      strength: number,
      radius: number,
      life: number,
      anchor = -1,
      delay = 0,
      rise = 0.03,
    ) {
      let f = flashes[0];
      for (const other of flashes) if (other.level < f.level) f = other;
      if (f.level > strength) return;
      f.x = x;
      f.y = anchor < 0 ? y + base.y : y;
      f.z = z;
      f.radius = radius;
      f.r = color.r * strength;
      f.g = color.g * strength;
      f.b = color.b * strength;
      f.born = clock + delay - base.lead;
      f.life = life;
      f.rise = rise;
      f.anchor = anchor;
      f.level = strength;
    },
    update(anchors: T.Vector4[]) {
      flashes.forEach((f, i) => {
        const age = clock - f.born,
          t = age / f.life;
        const on = age < 0 || t >= 1 ? 0 : Math.min(1, age / f.rise) * (1 - t) * (1 - t);
        const anchor = f.anchor >= 0 ? anchors[f.anchor] : null;
        shared.uFlashPos.value[i].set(
          f.x + (anchor ? anchor.x : 0),
          f.y + (anchor ? anchor.w : 0),
          f.z + (anchor ? anchor.y : 0),
          f.radius,
        );
        shared.uFlashColor.value[i].set(f.r * on, f.g * on, f.b * on);
        // A flash waiting for its delay keeps its slot.
        f.level = age < 0 ? 99 : Math.max(f.r, f.g, f.b) * on;
      });
    },
    clear() {
      for (const f of flashes) {
        f.born = -1e4;
        f.level = 0;
      }
    },
  };
}
export type Lights = ReturnType<typeof createLights>;
