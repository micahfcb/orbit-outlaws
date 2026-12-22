import * as T from "three";
import { random } from "../paint";
import { MODEL_COUNT } from "./slots";
import { LIVERIES } from "./models/liveries";

/**
 * One texture for all eight cars. Each model has a 512 px tile: a view from above, then a view from the
 * side. A strip of stickers runs along the bottom.
 *
 * Red marks the second paint colour, green the panel seams, blue white artwork, alpha wear noise.
 * Edges are stored as soft ramps and sharpened in the shader, so they stay crisp in the garage.
 */
export const ATLAS = { width: 2048, height: 1152, tile: 512, sticker: 128 } as const;
/** Metres covered by a tile. */
export const VIEW = { length: 4.4, width: 3, height: 2 } as const;
const PX = ATLAS.tile / VIEW.length;
const TOP_ROWS = VIEW.width * PX;
const SIDE_ROWS = ATLAS.tile - TOP_ROWS;

export const STICKER = {
  number: 0,
  target: 8,
  friend: 9,
  rival: 10,
  hazard: 11,
  chevrons: 12,
  star: 13,
  gauge: 14,
  vents: 15,
} as const;
/** Atlas rectangle of a sticker: left, top, right, bottom, in shader coordinates. */
export function sticker(name: keyof typeof STICKER): [number, number, number, number] {
  const i = STICKER[name],
    edge = 2 / ATLAS.width;
  return [
    i / 16 + edge,
    1024 / ATLAS.height + 2 / ATLAS.height,
    (i + 1) / 16 - edge,
    1 - 2 / ATLAS.height,
  ];
}

export type Pen = {
  /** Fills or strokes in metres. Points are [x, z] from above or [z, y] from the side. */
  fill(points: [number, number][], smooth?: boolean): void;
  line(points: [number, number][], width?: number, smooth?: boolean): void;
  ring(x: number, y: number, r: number, width?: number): void;
  dot(x: number, y: number, r: number): void;
  text(words: string, x: number, y: number, size: number, turn?: number): void;
  /** Removes this colour layer inside a shape. */
  cut(points: [number, number][]): void;
};
export type Livery = (view: {
  accent: Pen;
  seam: Pen;
  white: Pen;
  /** Runs the drawing on both sides. */
  both(draw: (side: 1 | -1) => void): void;
}, side: { accent: Pen; seam: Pen; white: Pen }) => void;

const INK = { accent: "#f00", seam: "#0f0", white: "#00f" };
const HOLE = { accent: "#0ff", seam: "#f0f", white: "#ff0" };

function pen(c: CanvasRenderingContext2D, ink: keyof typeof INK, scale: number): Pen {
  const trace = (points: [number, number][], smooth?: boolean) => {
    c.beginPath();
    c.moveTo(...points[0]);
    if (smooth && points.length > 2) {
      for (let i = 1; i < points.length - 1; i++) {
        const [x, y] = points[i],
          [nx, ny] = points[i + 1];
        const last = i === points.length - 2;
        c.quadraticCurveTo(x, y, last ? nx : (x + nx) / 2, last ? ny : (y + ny) / 2);
      }
    } else for (const q of points.slice(1)) c.lineTo(...q);
  };
  const begin = () => {
    c.globalCompositeOperation = "lighter";
    c.fillStyle = c.strokeStyle = INK[ink];
    c.lineJoin = c.lineCap = "round";
  };
  return {
    fill(points, smooth) {
      begin();
      trace(points, smooth);
      c.fill();
    },
    line(points, width = 0.032, smooth) {
      begin();
      trace(points, smooth);
      c.lineWidth = width;
      c.stroke();
    },
    ring(x, y, r, width = 0.032) {
      begin();
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.lineWidth = width;
      c.stroke();
    },
    dot(x, y, r) {
      begin();
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    },
    text(words, x, y, size, turn = 0) {
      begin();
      c.save();
      c.translate(x, y);
      c.rotate(turn);
      c.scale(1 / scale, 1 / scale);
      c.font = `italic 900 ${size * scale}px "Arial Black", Arial, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(words, 0, 0);
      c.restore();
    },
    cut(points) {
      trace(points);
      c.globalCompositeOperation = "multiply";
      c.fillStyle = HOLE[ink];
      c.fill();
    },
  };
}

function paintStickers(c: CanvasRenderingContext2D) {
  const S = ATLAS.sticker;
  c.setTransform(1, 0, 0, 1, 0, 1024);
  const tile = (i: number, draw: () => void) => {
    c.save();
    c.beginPath();
    c.rect(i * S, 0, S, S);
    c.clip();
    c.translate(i * S + S / 2, S / 2);
    c.globalCompositeOperation = "lighter";
    c.fillStyle = c.strokeStyle = "#00f";
    c.lineJoin = c.lineCap = "round";
    draw();
    c.restore();
  };
  const shape = (points: number[][]) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  };
  const wipe = () => {
    c.globalCompositeOperation = "destination-out";
  };
  for (let i = 0; i < 8; i++)
    tile(i, () => {
      c.font = 'italic 900 84px "Arial Black", Arial, sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(String(i + 1), -4, 6);
      c.lineWidth = 6;
      c.beginPath();
      c.arc(0, 0, 55, 0, 7);
      c.stroke();
      // The plate behind the number.
      c.fillStyle = "#f00";
      c.beginPath();
      c.arc(0, 0, 60, 0, 7);
      c.fill();
    });
  tile(STICKER.target, () => {
    // Blue: bright rings. Red: the coloured rings between them.
    for (const [r, style] of [
      [60, "#00f"],
      [47, "#f00"],
      [33, "#00f"],
      [18, "#f00"],
    ] as const) {
      c.globalCompositeOperation = "source-over";
      c.fillStyle = style;
      c.beginPath();
      c.arc(0, 0, r, 0, 7);
      c.fill();
    }
  });
  tile(STICKER.friend, () => {
    // A ringed planet: round, calm.
    c.beginPath();
    c.arc(0, 0, 32, 0, 7);
    c.fill();
    c.save();
    c.rotate(-0.45);
    c.lineWidth = 9;
    c.beginPath();
    c.ellipse(0, 0, 55, 17, 0, 0, 7);
    c.stroke();
    c.restore();
  });
  tile(STICKER.rival, () => {
    // A horned mask: pointed, cheeky.
    shape([[-54, -52], [-24, -20], [0, -28], [24, -20], [54, -52], [48, 12], [18, 52], [0, 34], [-18, 52], [-48, 12]]);
    c.fill();
    wipe();
    for (const s of [-1, 1]) {
      shape([[s * 8, 6], [s * 36, -8], [s * 30, 16]]);
      c.fill();
    }
  });
  tile(STICKER.hazard, () => {
    for (let i = -3; i < 4; i++) {
      shape([[i * 42, 64], [i * 42 + 21, 64], [i * 42 + 85, -64], [i * 42 + 64, -64]]);
      c.fill();
    }
  });
  tile(STICKER.chevrons, () => {
    c.lineWidth = 15;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(-40, -6 + i * 30);
      c.lineTo(0, -40 + i * 30);
      c.lineTo(40, -6 + i * 30);
      c.stroke();
    }
  });
  tile(STICKER.star, () => {
    shape(Array.from({ length: 10 }, (_, i) => {
      const a = (i * Math.PI) / 5 - Math.PI / 2,
        r = i % 2 ? 24 : 58;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }));
    c.fill();
  });
  tile(STICKER.gauge, () => {
    c.lineWidth = 9;
    c.beginPath();
    c.arc(0, 8, 48, Math.PI * 0.85, Math.PI * 2.15);
    c.stroke();
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (0.85 + (1.3 * i) / 8);
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(Math.cos(a) * 30, 8 + Math.sin(a) * 30);
      c.lineTo(Math.cos(a) * 38, 8 + Math.sin(a) * 38);
      c.stroke();
    }
  });
  tile(STICKER.vents, () => {
    for (let i = 0; i < 5; i++) c.fillRect(-50, -50 + i * 22, 100, 11);
  });
}

/** Three-tap box blur along one axis, in place, for the three painted channels. */
function soften(data: Uint8ClampedArray, w: number, h: number) {
  const row = new Uint8ClampedArray(w * 4);
  for (let y = 0; y < h; y++) {
    const o = y * w * 4;
    for (let i = 4; i < w * 4 - 4; i++) row[i] = (data[o + i - 4] + 2 * data[o + i] + data[o + i + 4]) >> 2;
    data.set(row.subarray(4, w * 4 - 4), o + 4);
  }
  let above = data.slice(0, w * 4);
  for (let y = 1; y < h - 1; y++) {
    const o = y * w * 4;
    const here = data.slice(o, o + w * 4);
    for (let i = 0; i < w * 4; i++) data[o + i] = (above[i] + 2 * here[i] + data[o + w * 4 + i]) >> 2;
    above = here;
  }
}

/** Tiling cloud noise used for scuffs, soot and scratches. */
function wearNoise(size: number) {
  const r = random(77);
  const out = new Float32Array(size * size);
  let total = 0;
  for (const [cells, weight] of [[8, 0.4], [16, 0.3], [32, 0.2], [64, 0.16]] as const) {
    total += weight;
    const grid = Float32Array.from({ length: cells * cells }, r);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const a = y0 * cells, b = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
        const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * sx;
        const low = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * sx;
        out[y * size + x] += (top + (low - top) * sy) * weight;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  // Long scratches.
  for (let i = 0; i < 90; i++) {
    let x = r() * size, y = r() * size;
    const a = r() * 0.8 - 0.4, l = 10 + r() * 50;
    for (let k = 0; k < l; k++) {
      x += Math.cos(a); y += Math.sin(a);
      const o = ((y + size) % size | 0) * size + ((x + size) % size | 0);
      out[o] = Math.min(1, out[o] + 0.3);
    }
  }
  return out;
}

export function createAtlas(anisotropy: number) {
  const { width: w, height: h, tile } = ATLAS;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.fillStyle = "#000";
  c.fillRect(0, 0, w, h);
  for (let m = 0; m < MODEL_COUNT; m++) {
    const ox = (m % 4) * tile,
      oy = (m >> 2) * tile;
    const view = (y: number, rows: number, transform: () => void, draw: () => void) => {
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.beginPath();
      c.rect(ox, oy + y, tile, rows);
      c.clip();
      transform();
      draw();
      c.restore();
    };
    const sidePens = { accent: pen(c, "accent", PX), seam: pen(c, "seam", PX), white: pen(c, "white", PX) };
    const topPens = { ...sidePens };
    // The livery draws the top view first, then the side view, through two transforms.
    const top = () => c.setTransform(0, PX, PX, 0, ox + tile / 2, oy + TOP_ROWS / 2);
    const sy = SIDE_ROWS / VIEW.height;
    const side = () => c.setTransform(PX, 0, 0, -sy, ox + tile / 2, oy + tile);
    const wrap = (pens: typeof topPens, only: "top" | "side", pass: "top" | "side") =>
      only === pass ? pens : mute;
    for (const pass of ["top", "side"] as const)
      view(pass === "top" ? 0 : TOP_ROWS, pass === "top" ? TOP_ROWS : SIDE_ROWS, pass === "top" ? top : side, () => {
        LIVERIES[m](
          { ...wrap(topPens, "top", pass), both: (draw) => (draw(1), draw(-1)) },
          wrap(sidePens, "side", pass),
        );
      });
  }
  paintStickers(c);

  const image = c.getImageData(0, 0, w, h);
  soften(image.data, w, h);
  soften(image.data, w, h);
  const noise = wearNoise(256);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) image.data[(y * w + x) * 4 + 3] = noise[(y & 255) * 256 + (x & 255)] * 255;
  const texture = new T.DataTexture(new Uint8Array(image.data.buffer), w, h, T.RGBAFormat);
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}
const nothing = () => {};
const silent: Pen = { fill: nothing, line: nothing, ring: nothing, dot: nothing, text: nothing, cut: nothing };
const mute = { accent: silent, seam: silent, white: silent };
