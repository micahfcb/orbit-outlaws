import * as T from "three";
import { random } from "../paint";

/** Sprite pictures. The number is the cell in a 4 x 4 sheet. */
export const CELL = {
  glow: 0,
  streak: 1,
  flare: 2,
  star: 3,
  puffA: 4,
  puffB: 5,
  halo: 6,
  plus: 7,
  hex: 8,
  snow: 9,
  slash: 10,
  rays: 11,
  scorch: 12,
  bolt: 13,
  wisp: 14,
  dot: 15,
} as const;

const SIZE = 192;
const INK = "rgb(0,0,0)",
  BODY = "rgb(0,255,0)",
  HOT = "rgb(255,255,0)";

const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Paints all sprites into one sheet. Channels are masks, not colours:
 * red = white-hot core or lit side, green = body colour (0 is dark ink), alpha = coverage.
 */
export function createAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE * 4;
  const c = canvas.getContext("2d")!;
  const rand = random(41);

  /** x and y run from -1 to 1, y up. */
  function pixels(
    cell: number,
    shade: (x: number, y: number, out: number[]) => void,
  ) {
    const image = c.createImageData(SIZE, SIZE);
    const out = [0, 0, 0];
    for (let j = 0, k = 0; j < SIZE; j++)
      for (let i = 0; i < SIZE; i++, k += 4) {
        const x = ((i + 0.5) / SIZE) * 2 - 1,
          y = 1 - ((j + 0.5) / SIZE) * 2;
        shade(x, y, out);
        // An empty border keeps neighbours from bleeding in at small sizes.
        const edge = step(1, 0.93, Math.max(Math.abs(x), Math.abs(y)));
        image.data[k] = out[0] * 255;
        image.data[k + 1] = out[1] * 255;
        image.data[k + 3] = out[2] * edge * 255;
      }
    c.putImageData(image, (cell % 4) * SIZE, Math.floor(cell / 4) * SIZE);
  }

  /** Draws with y up and the cell spanning -1 to 1. */
  function draw(cell: number, paint: () => void) {
    c.save();
    c.translate(
      ((cell % 4) + 0.5) * SIZE,
      (Math.floor(cell / 4) + 0.5) * SIZE,
    );
    c.scale(SIZE / 2, -SIZE / 2);
    c.lineJoin = "round";
    c.lineCap = "round";
    paint();
    c.restore();
  }

  function shape(points: number[][], fill: string) {
    c.fillStyle = fill;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fill();
  }

  pixels(CELL.glow, (x, y, o) => {
    const d = Math.hypot(x, y);
    o[0] = step(0.42, 0, d);
    o[1] = 1;
    o[2] = d < 1 ? Math.pow(1 - d, 2.4) : 0;
  });
  pixels(CELL.streak, (x, y, o) => {
    const along = (y + 1) / 2,
      w = 0.12 + 0.7 * along * step(1.0, 0.82, along);
    o[0] = step(w * 0.55, 0, Math.abs(x)) * step(0.25, 0.8, along);
    o[1] = 1;
    o[2] = step(w, w * 0.15, Math.abs(x)) * step(0, 0.75, along);
  });
  pixels(CELL.flare, (x, y, o) => {
    const d = Math.hypot(x, y),
      ax = Math.abs(x),
      ay = Math.abs(y);
    const spike =
      Math.max(0, 1 - ax) * Math.exp(-ay * 26 * (1 + ax * 2)) +
      Math.max(0, 1 - ay) * Math.exp(-ax * 26 * (1 + ay * 2));
    const a = Math.min(1, spike + Math.pow(Math.max(0, 1 - d * 1.6), 3));
    o[0] = a * a;
    o[1] = 1;
    o[2] = a;
  });

  const spikes = (count: number, inner: number, wild: number) =>
    Array.from({ length: count * 2 }, (_, i) => {
      const a = (i * Math.PI) / count + (i % 2 ? 0 : (rand() - 0.5) * 0.16),
        r = i % 2 ? inner : 1 - rand() * wild;
      return [Math.sin(a) * r, Math.cos(a) * r];
    });
  const scaled = (points: number[][], s: number) =>
    points.map(([x, y]) => [x * s, y * s]);
  draw(CELL.star, () => {
    const outer = spikes(11, 0.56, 0.3);
    shape(scaled(outer, 0.93), INK);
    shape(scaled(outer, 0.8), BODY);
    // Printed dots between the body and the hot centre, as in old comics.
    c.fillStyle = "rgb(110,255,0)";
    for (let y = -6; y <= 6; y++)
      for (let x = -6; x <= 6; x++) {
        const px = (x + (y % 2 ? 0.5 : 0)) * 0.085,
          py = y * 0.074,
          d = Math.hypot(px, py);
        if (d > 0.5) continue;
        c.beginPath();
        c.arc(px, py, 0.034 * step(0.52, 0.3, d) + 0.008, 0, 7);
        c.fill();
      }
    shape(scaled(spikes(9, 0.4, 0.25), 0.46), HOT);
  });

  for (const cell of [CELL.puffA, CELL.puffB]) {
    // A cloud of round lobes, lit from above like a plump cartoon puff.
    const lobes = Array.from({ length: 11 }, (_, i) => {
      const a = i * 2.4 + rand(),
        r = i ? 0.2 + rand() * 0.3 : 0;
      return [
        Math.cos(a) * r,
        Math.sin(a) * r,
        i ? 0.24 + rand() * 0.2 : 0.48,
      ];
    });
    pixels(cell, (x, y, o) => {
      let height = 0,
        light = 0;
      for (const [lx, ly, r] of lobes) {
        const dx = x - lx,
          dy = y - ly,
          h2 = r * r - dx * dx - dy * dy;
        if (h2 <= 0) continue;
        const h = Math.sqrt(h2);
        if (h > height) {
          height = h;
          light = (dy * 0.8 - dx * 0.35 + h * 0.45) / r;
        }
      }
      o[0] = step(0.1, 0.95, light);
      o[1] = 0.55 + 0.45 * step(-0.6, 0.5, light);
      o[2] = step(0, 0.2, height);
    });
  }
  pixels(CELL.halo, (x, y, o) => {
    const d = Math.hypot(x, y),
      line = Math.exp(-Math.pow((d - 0.78) * 15, 2));
    o[0] = line * 0.7;
    o[1] = 1;
    o[2] = Math.min(1, line + 0.25 * step(0.2, 0.78, d) * step(0.8, 0.76, d));
  });
  draw(CELL.plus, () => {
    for (const [width, color] of [
      [0.72, INK],
      [0.5, BODY],
      [0.2, HOT],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(-0.5, 0);
      c.lineTo(0.5, 0);
      c.moveTo(0, -0.5);
      c.lineTo(0, 0.5);
      c.stroke();
    }
  });
  pixels(CELL.hex, (x, y, o) => {
    const ax = Math.abs(x),
      d = Math.max(ax * 0.866 + Math.abs(y) * 0.5, Math.abs(y)) / 0.8,
      line = step(0.8, 0.9, d) * step(1, 0.94, d);
    o[0] = line;
    o[1] = 1;
    o[2] = d < 1 ? line + 0.35 * d : 0;
  });
  draw(CELL.snow, () => {
    for (const [width, color] of [
      [0.13, BODY],
      [0.05, HOT],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = width;
      for (let i = 0; i < 6; i++) {
        c.rotate(Math.PI / 3);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(0, 0.84);
        for (const s of [-1, 1]) {
          c.moveTo(0, 0.38);
          c.lineTo(s * 0.2, 0.58);
          c.moveTo(0, 0.6);
          c.lineTo(s * 0.15, 0.75);
        }
        c.stroke();
      }
    }
  });
  draw(CELL.slash, () => {
    // One torn stroke: a long needle with a few barbs, thick in the middle.
    const stroke = (length: number, width: number) => {
      const side = (s: number) =>
        [-0.62, -0.4, -0.2, 0.02, 0.24, 0.46, 0.66].map((x, i) => [
          x * length + (i % 2 ? 0.05 : 0),
          s * width * (1 - x * x) * (i % 2 ? 1.25 : 0.72) * (s > 0 ? 1 : 0.9),
        ]);
      return [[-length, 0.02], ...side(1), [length, -0.02], ...side(-1).reverse()];
    };
    shape(stroke(0.98, 0.2), INK);
    shape(stroke(0.92, 0.13), BODY);
    shape(stroke(0.74, 0.055), HOT);
  });
  draw(CELL.rays, () => {
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + rand() * 0.2,
        near = 0.28 + rand() * 0.24,
        far = 0.66 + rand() * 0.3,
        w = 0.018 + rand() * 0.03;
      const at = (r: number, s: number) => [
        Math.sin(a) * r + Math.cos(a) * s,
        Math.cos(a) * r - Math.sin(a) * s,
      ];
      shape(
        [at(near, 0), at((near + far) / 2, w), at(far, 0), at(near + 0.1, -w)],
        i % 3 ? BODY : HOT,
      );
    }
  });
  const arms = Array.from({ length: 40 }, () => rand());
  pixels(CELL.scorch, (x, y, o) => {
    const d = Math.hypot(x, y),
      a = ((Math.atan2(y, x) / Math.PI + 1) / 2) * 40,
      i = Math.floor(a),
      f = step(0, 1, a - i),
      reach =
        0.46 + 0.5 * (arms[i % 40] * (1 - f) + arms[(i + 1) % 40] * f);
    o[0] = 0;
    o[1] = 1;
    o[2] = step(reach, reach * 0.55, d);
  });
  draw(CELL.bolt, () => {
    const zap = [
      [0.12, 0.92],
      [-0.42, -0.08],
      [-0.06, 0.02],
      [-0.2, -0.92],
      [0.42, 0.2],
      [0.06, 0.1],
    ];
    c.strokeStyle = INK;
    c.lineWidth = 0.14;
    c.beginPath();
    for (const [x, y] of zap) c.lineTo(x, y);
    c.closePath();
    c.stroke();
    shape(zap, BODY);
    shape(scaled(zap, 0.6), HOT);
  });
  const wisps = Array.from({ length: 14 }, () => [
    (rand() - 0.5) * 1.1,
    (rand() - 0.5) * 0.9,
    0.25 + rand() * 0.3,
    0.3 + rand() * 0.7,
  ]);
  pixels(CELL.wisp, (x, y, o) => {
    let a = 0;
    for (const [wx, wy, r, power] of wisps)
      a += power * step(r, 0, Math.hypot(x - wx, y - wy)) * 0.5;
    o[0] = 0;
    o[1] = 0.8 + 0.2 * step(-0.6, 0.6, y);
    o[2] = Math.min(1, a) * step(1, 0.4, Math.hypot(x, y));
  });
  pixels(CELL.dot, (x, y, o) => {
    const d = Math.hypot(x, y);
    o[0] = step(0.5, 0.2, d);
    o[1] = 1;
    o[2] = step(0.75, 0.55, d);
  });

  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}
