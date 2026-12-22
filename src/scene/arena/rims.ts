import * as T from "three";
import type { Arena } from "../../sim/types";
import { FIX, Kit, TAU } from "./kit";
import type { Look } from "./looks";

type P2 = [offset: number, y: number];

/**
 * Rims, posts and bumpers. Built straight, as (metres along the rim, height, offset), and wrapped
 * around the current rim in the vertex shader, so a collapse only changes one uniform.
 */
export function buildRims(
  kit: Kit,
  arena: Arena,
  look: Look,
  walls: boolean,
  outer: number,
  inner: number,
) {
  kit.place(new T.Matrix4());
  for (const side of inner > 0
    ? (["outer", "inner"] as const)
    : (["outer"] as const)) {
    const R = side === "outer" ? outer : inner,
      // Offsets point away from the drivable floor.
      out = side === "outer" ? 1 : -1,
      kind = FIX[side];
    kit.move(0, 0, kind, 0);
    const steps = side === "outer" ? 128 : 72;
    const strip = (from: P2, to: P2, count = steps) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU * R,
          b = ((i + 1) / count) * TAU * R;
        const p: [number, number, number][] = [
          [a, from[1], from[0] * out],
          [b, from[1], from[0] * out],
          [b, to[1], to[0] * out],
          [a, to[1], to[0] * out],
        ];
        if (out > 0) kit.quad(p[0], p[1], p[2], p[3]);
        else kit.quad(p[1], p[0], p[3], p[2]);
      }
    };
    /** A profile from bottom to top, seen from the drop. */
    const profile = (points: P2[]) => {
      for (let i = 0; i + 1 < points.length; i++)
        strip(points[i], points[i + 1]);
    };

    // The lip: a glowing tube held by a dark metal kerb.
    kit.paint({ color: look.side, gloss: 0.5 });
    profile([
      [0.62, -0.5],
      [0.62, -0.02],
      [0.46, 0.1],
      [0.36, 0.1],
    ]);
    kit.paint({ color: look.rim, glow: 1 });
    profile([
      [0.36, 0.02],
      [0.4, 0.17],
      [0.2, 0.25],
      [0, 0.17],
      [-0.03, 0],
    ]);
    // Fascia, a second line of light, then the hull tapering into the dark.
    kit.paint({
      color: look.side,
      color2: look.rock2,
      y0: -1.4,
      y1: 0,
      crack: 0.5,
    });
    profile([
      [0.42, -1.25],
      [0.55, -1.1],
      [0.55, -0.5],
    ]);
    kit.paint({ color: look.rim, glow: 0.85 });
    profile([
      [0.38, -1.45],
      [0.42, -1.25],
    ]);
    const deep = side === "inner" ? -5.5 : -4.2;
    kit.paint({ color: look.side, crack: 1, color2: look.side });
    profile([
      [side === "inner" ? 0.1 : -5, deep - 1.4],
      [side === "inner" ? 0.15 : -2.2, deep],
      [side === "inner" ? 0.35 : -0.2, -2.6],
      [0.38, -1.45],
    ]);

    // Upright lamps outside the drop give the rim height and rhythm, and read from far away.
    const posts = Math.round((TAU * R) / (side === "outer" ? 7.5 : 6.5));
    kit.move(0, 0, kind, walls ? 0 : 1);
    for (let i = 0; i < posts; i++) {
      const a = ((i + 0.5) / posts) * TAU * R;
      if (walls) bumperPost(a);
      else lamp(a, i);
    }

    function block(
      a: number,
      w: number,
      y0: number,
      y1: number,
      o0: number,
      o1: number,
      taper = 1,
      lean = 0,
    ) {
      // Offsets grow away from the floor.
      const h = w / 2;
      const ring = (
        y: number,
        k: number,
        l: number,
      ): [number, number, number][] => {
        const m = (o0 + o1) / 2,
          d = ((o1 - o0) / 2) * k;
        const lo = (m - d + l) * out,
          hi = (m + d + l) * out;
        const near = Math.max(lo, hi),
          far = Math.min(lo, hi);
        return [
          [a - h * k, y, near],
          [a + h * k, y, near],
          [a + h * k, y, far],
          [a - h * k, y, far],
        ];
      };
      kit.loft([ring(y0, 1, 0), ring(y1, taper, lean)], { bottom: false });
    }
    function lamp(a: number, i: number) {
      const tall = ["ice", "frost", "floes"].includes(look.surface);
      const dark = {
        color: look.rock,
        color2: look.rock2,
        y0: 0,
        y1: 1.6,
        gloss: 0.5,
      };
      if (tall) {
        // Ice teeth
        for (const [da, h, w] of [
          [-0.55, 0.9, 0.6],
          [0, 1.7 + (i % 3) * 0.35, 0.8],
          [0.6, 0.7, 0.55],
        ]) {
          kit.paint({ ...dark, clear: 0.9, gloss: 0.9 });
          block(a + da, w, -0.7, h, 0.75, 0.75 + w, 0.12, 0.25);
        }
        if (i % 3 === 0) {
          // A lantern among the teeth
          kit.paint(dark);
          block(a + 1.35, 0.16, -0.5, 1.15, 0.95, 1.11);
          kit.paint({ color: look.accent, glow: 1 });
          block(a + 1.35, 0.4, 1.15, 1.55, 0.83, 1.23, 0.6);
        }
      } else if (arena === "lava" || arena === "meteor" || arena === "void") {
        // Rock fangs leaning out over the drop
        kit.paint({ ...dark, crack: 1 });
        block(a, 1.1, -1, 1.1 + (i % 3) * 0.4, 0.7, 1.7, 0.2, 0.55);
        block(a + 0.95, 0.7, -1, 0.6, 0.75, 1.5, 0.25, 0.3);
        if (arena === "meteor") {
          kit.paint({ color: look.accent, glow: 1 });
          block(a, 0.2, 1.4, 1.75, 1.6, 1.8);
        } else {
          // A splinter of the contrast colour grows between the fangs
          kit.paint({
            color: look.accent,
            glow: 0.3,
            clear: 1,
            gloss: 1,
          });
          block(
            a - 0.95,
            0.42,
            -0.4,
            0.75 + (i % 2) * 0.35,
            0.9,
            1.3,
            0.1,
            0.2,
          );
          block(a - 1.3, 0.3, -0.4, 0.45, 0.85, 1.15, 0.1, 0.1);
        }
      } else {
        // Machined bollard with a light head
        kit.paint(dark);
        block(a, 0.75, -0.6, 0.5, 0.7, 1.45, 0.75, 0.08);
        block(a, 0.34, 0.5, 1.05, 0.98, 1.32, 0.9, 0.05);
        kit.paint({ color: look.accent, glow: 1, pulse: ((i % 8) + 1) / 8 });
        block(a, 0.42, 1.05, 1.42, 0.99, 1.41, 0.7, 0.05);
      }
    }
    function bumperPost(a: number) {
      kit.paint({
        color: look.side,
        color2: look.rock2,
        y0: 0,
        y1: 1.7,
        gloss: 0.5,
      });
      block(a, 0.7, -0.3, 1.75, 0.35, 1.0, 0.7, 0.05);
      kit.paint({ color: look.rim, glow: 1 });
      block(a, 0.4, 1.75, 2.0, 0.48, 0.95, 0.6);
    }
    if (walls) {
      // A fat padded bumper in two tones with a light tube on top. Its face stands on the rim.
      kit.move(0, 0, kind, 0);
      const pads = Math.round((TAU * R) / 2.6),
        faces = 3;
      const shape: P2[] = [
        [0.12, 0.14],
        [-0.02, 0.36],
        [-0.04, 0.7],
        [0.12, 0.98],
        [0.42, 1.08],
      ];
      for (let i = 0; i < pads; i++) {
        kit.paint({
          color: i % 2 ? 0xf2f4ff : look.rim,
          color2: i % 2 ? 0xffffff : look.rim,
          y1: 1,
          gloss: 0.7,
        });
        const gap = 0.05;
        for (let f = 0; f < faces; f++) {
          const a = ((i + f / faces) / pads) * TAU * R + (f === 0 ? gap : 0),
            b =
              ((i + (f + 1) / faces) / pads) * TAU * R -
              (f === faces - 1 ? gap : 0);
          for (let s = 0; s + 1 < shape.length; s++) {
            const [o0, y0] = shape[s],
              [o1, y1] = shape[s + 1];
            // Faces the floor, so the winding is the reverse of the fascia.
            const q: [number, number, number][] = [
              [b, y0, o0 * out],
              [a, y0, o0 * out],
              [a, y1, o1 * out],
              [b, y1, o1 * out],
            ];
            if (out > 0) kit.quad(q[0], q[1], q[2], q[3]);
            else kit.quad(q[1], q[0], q[3], q[2]);
          }
        }
      }
      kit.paint({ color: look.rim, glow: 1 });
      profile([
        [0.7, 1.02],
        [0.66, 1.2],
        [0.5, 1.26],
        [0.38, 1.2],
        [0.36, 1.05],
      ]);
      kit.paint({ color: look.side });
      profile([
        [0.75, 0],
        [0.7, 1.02],
      ]);
    }
  }
  kit.move(0, 0, FIX.none, 0);
}
