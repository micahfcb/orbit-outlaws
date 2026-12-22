import type { Grid, Outline, Point, Solid, Stage } from "../sim/stage.ts";

/**
 * Small pictures of a stage, always painted from its data: the radar map and the picker card.
 * Both are painted once and then only copied.
 */
type Rgb = readonly [number, number, number];
const INK = "#070921",
  /** Next to a ledge the height jumps. That is a wall, not a slope. */
  WALL = 0.6;

export function canvasOf(width: number, height: number) {
  const el = document.createElement("canvas");
  el.width = Math.ceil(width);
  el.height = Math.ceil(height);
  return el;
}
export const rgbOf = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const blend = (a: Rgb, b: Rgb, by: number): Rgb => [
  a[0] + (b[0] - a[0]) * by,
  a[1] + (b[1] - a[1]) * by,
  a[2] + (b[2] - a[2]) * by,
];
const css = ([r, g, b]: Rgb, by = 1, alpha = 1) =>
  `rgba(${Math.min(255, r * by) | 0},${Math.min(255, g * by) | 0},${Math.min(255, b * by) | 0},${alpha})`;

/** The floor as an image of one pixel per grid point: higher is lighter, lit from the top left. */
function relief(g: Grid, base: Rgb, top: Rgb, seams: boolean) {
  const el = canvasOf(g.nx, g.nz),
    c = el.getContext("2d")!,
    image = c.createImageData(g.nx, g.nz),
    px = image.data;
  let low = Infinity,
    high = -Infinity;
  for (let i = 0; i < g.height.length; i++)
    if (g.edge[i] > 0) {
      low = Math.min(low, g.height[i]);
      high = Math.max(high, g.height[i]);
    }
  const range = Math.max(2.5, high - low);
  const rise = (a: number, b: number) => {
    const d = g.height[a] - g.height[b];
    return Math.abs(d) > WALL ? 0 : d;
  };
  for (let iz = 0, i = 0; iz < g.nz; iz++)
    for (let ix = 0; ix < g.nx; ix++, i++) {
      const left = ix ? i - 1 : i,
        up = iz ? i - g.nx : i;
      const level = Math.max(0, Math.min(1, (g.height[i] - low) / range));
      const lit = Math.max(
        -0.34,
        Math.min(0.42, (rise(i, left) + rise(i, up)) * 1.5),
      );
      const seam =
        seams &&
        (g.phase[i] !== g.phase[left] || g.phase[i] !== g.phase[up]) &&
        g.edge[i] > 1;
      const white = level * 0.42 + Math.max(0, lit),
        dark = (seam ? 0.5 : 1) * (1 + Math.min(0, lit)) * (0.86 + level * 0.2);
      for (let k = 0; k < 3; k++)
        px[i * 4 + k] = (base[k] + (top[k] - base[k]) * white) * dark;
      px[i * 4 + 3] = 255;
    }
  c.putImageData(image, 0, 0);
  return el;
}

type Plan = {
  /** World to picture. */
  x: (x: number) => number;
  y: (z: number) => number;
};
function line(c: CanvasRenderingContext2D, points: readonly Point[], at: Plan) {
  points.forEach(([x, z], i) =>
    i ? c.lineTo(at.x(x), at.y(z)) : c.moveTo(at.x(x), at.y(z)),
  );
}
/** Outer line and pits in one path, for fill and clip with "evenodd". */
function floorPath(
  c: CanvasRenderingContext2D,
  outlines: readonly Outline[],
  at: Plan,
) {
  c.beginPath();
  for (const o of outlines) {
    line(c, o.points, at);
    c.closePath();
  }
}
/** The outline of a solid seen from above. */
function solidPath(c: CanvasRenderingContext2D, s: Solid, at: Plan, grow = 0) {
  const cos = Math.cos(s.a),
    sin = Math.sin(s.a),
    n = s.shape === "round" ? 14 : 4;
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * Math.PI * 2,
      k = s.shape === "round" ? 1 : Math.SQRT2,
      lx = Math.cos(t) * k * (s.hx + grow),
      lz = Math.sin(t) * k * (s.hz + grow),
      x = at.x(s.x + lx * cos - lz * sin),
      y = at.y(s.z + lx * sin + lz * cos);
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  }
  c.closePath();
}
function padPath(c: CanvasRenderingContext2D, stage: Stage, at: Plan) {
  c.beginPath();
  for (const p of stage.pads) {
    const sin = Math.sin(p.a),
      cos = Math.cos(p.a),
      point = (side: number, ahead: number): [number, number] => [
        at.x(p.x + cos * side + sin * ahead),
        at.y(p.z + sin * side - cos * ahead),
      ];
    for (const shift of [-2.4, 1.4]) {
      c.moveTo(...point(-2.8, shift - 1.4));
      c.lineTo(...point(0, shift + 1.6));
      c.lineTo(...point(2.8, shift - 1.4));
    }
  }
}

// ---- radar ----
export type RadarMap = {
  map: HTMLCanvasElement;
  /** The part that falls next, or null. */
  shaking: HTMLCanvasElement | null;
  /** World position of the top left corner, and pixels per metre. */
  x0: number;
  z0: number;
  scale: number;
};
const RADAR_SCALE = 3,
  RADAR_MARGIN = 3;
/** One picture per state of the floor. `outlines` are those that are left after `fallen` collapses. */
export function paintRadar(
  stage: Stage,
  fallen: number,
  outlines: readonly Outline[],
  walls: boolean,
): RadarMap {
  const { bounds: b, grid: g } = stage,
    x0 = b.minX - RADAR_MARGIN,
    z0 = b.minZ - RADAR_MARGIN,
    k = RADAR_SCALE,
    at: Plan = { x: (x) => (x - x0) * k, y: (z) => (z - z0) * k };
  const width = (b.maxX - b.minX + RADAR_MARGIN * 2) * k,
    height = (b.maxZ - b.minZ + RADAR_MARGIN * 2) * k;
  const cover = (c: CanvasRenderingContext2D, image: HTMLCanvasElement) =>
    c.drawImage(
      image,
      at.x(g.x0 - g.step / 2),
      at.y(g.z0 - g.step / 2),
      g.nx * g.step * k,
      g.nz * g.step * k,
    );
  const map = canvasOf(width, height),
    c = map.getContext("2d")!;
  c.lineJoin = c.lineCap = "round";
  c.save();
  floorPath(c, outlines, at);
  c.clip("evenodd");
  cover(c, relief(g, [62, 78, 140], [214, 226, 255], false));
  // A ledge: bright on top, with a dark foot on the lower side.
  for (const ledge of stage.ledges) {
    const shade: Point[] = ledge.map((p, i) => {
      const a = ledge[Math.max(0, i - 1)],
        e = ledge[Math.min(ledge.length - 1, i + 1)],
        l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1;
      // The upper level is on the left, so the foot is on the right.
      return [p[0] - (e[1] - a[1]) / l, p[1] + (e[0] - a[0]) / l];
    });
    c.beginPath();
    line(c, shade, at);
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.stroke();
    c.beginPath();
    line(c, ledge, at);
    c.strokeStyle = "#e6ecff";
    c.lineWidth = 3;
    c.stroke();
  }
  padPath(c, stage, at);
  c.strokeStyle = "#46faff";
  c.lineWidth = 5;
  c.stroke();
  for (const s of stage.solids) {
    solidPath(c, s, at, 0.5);
    c.fillStyle = s.bouncy ? "#ff70d8" : INK;
    c.fill();
    c.strokeStyle = s.bouncy ? "#fff" : "#aebbf0";
    c.lineWidth = 3;
    c.stroke();
  }
  c.restore();
  floorPath(c, outlines, at);
  c.strokeStyle = INK;
  c.lineWidth = 10;
  c.stroke();
  c.strokeStyle = walls ? "#46faff" : "#ffda37";
  c.lineWidth = 6;
  c.stroke();

  let shaking: HTMLCanvasElement | null = null;
  if (!walls && stage.collapse && fallen < stage.collapse.count) {
    shaking = canvasOf(width, height);
    const s = shaking.getContext("2d")!,
      cells = canvasOf(g.nx, g.nz),
      cc = cells.getContext("2d")!,
      image = cc.createImageData(g.nx, g.nz);
    for (let i = 0; i < g.phase.length; i++)
      if (g.phase[i] === fallen + 1) {
        image.data.set([255, 104, 64, 255], i * 4);
      }
    cc.putImageData(image, 0, 0);
    floorPath(s, outlines, at);
    s.clip("evenodd");
    cover(s, cells);
  }
  return { map, shaking, x0, z0, scale: k };
}

// ---- picker card ----
export type CardColors = { color: string; floor: string };
const CARD_SCALE = 3.4,
  TILT = 0.82,
  THICK = 13;
/** The stage as a floating slab, seen a little from the front. Cropped tight, so CSS can fit it. */
export function paintCard(stage: Stage, colors: CardColors) {
  const { bounds: b, grid: g } = stage,
    k = CARD_SCALE,
    pad = 14,
    tallest = Math.max(0, ...stage.solids.map((s) => s.h)),
    head = pad + tallest * 1.2,
    at: Plan = {
      x: (x) => (x - b.minX) * k + pad,
      y: (z) => (z - b.minZ) * k * TILT + head,
    };
  const el = canvasOf(
    (b.maxX - b.minX) * k + pad * 2,
    (b.maxZ - b.minZ) * k * TILT + head + pad + THICK,
  );
  const c = el.getContext("2d")!,
    glow = rgbOf(colors.color),
    own = rgbOf(colors.floor),
    // A touch of the arena colour, so no floor looks grey.
    floor = blend(own, glow, 0.16),
    crest = blend([255, 255, 255], glow, 0.3);
  c.lineJoin = c.lineCap = "round";
  // The pits glow in the colour of the arena.
  c.beginPath();
  for (const o of stage.outlines)
    if (o.kind === "pit") {
      line(c, o.points, at);
      c.closePath();
    }
  c.fillStyle = css(glow, 0.95);
  c.fill();
  // Side of the slab, from the bottom up.
  for (let d = THICK; d > 0; d--) {
    c.save();
    c.translate(0, d);
    floorPath(c, stage.outlines, at);
    c.fillStyle = d > THICK - 3 ? css(glow, 0.55) : css(floor, 0.42);
    c.fill("evenodd");
    c.restore();
  }
  c.save();
  floorPath(c, stage.outlines, at);
  c.clip("evenodd");
  c.imageSmoothingQuality = "high";
  c.drawImage(
    relief(g, floor, crest, true),
    at.x(g.x0 - g.step / 2),
    at.y(g.z0 - g.step / 2),
    g.nx * g.step * k,
    g.nz * g.step * k * TILT,
  );
  for (const ledge of stage.ledges) {
    c.beginPath();
    line(c, ledge, at);
    c.save();
    c.translate(0, 5);
    c.strokeStyle = css(floor, 0.3);
    c.lineWidth = 9;
    c.stroke();
    c.restore();
    c.strokeStyle = "#ffffffd9";
    c.lineWidth = 3.5;
    c.stroke();
  }
  padPath(c, stage, at);
  c.strokeStyle = INK;
  c.lineWidth = 10;
  c.stroke();
  c.strokeStyle = "#46faff";
  c.lineWidth = 5.5;
  c.stroke();
  c.restore();
  floorPath(c, stage.outlines, at);
  c.strokeStyle = css(glow, 0.35);
  c.lineWidth = 8;
  c.stroke();
  c.strokeStyle = colors.color;
  c.lineWidth = 4.5;
  c.stroke();
  // Back to front, so the near ones cover the far ones.
  for (const s of [...stage.solids].sort((p, q) => p.z - q.z)) {
    const up = Math.max(7, s.h * 2.4),
      side: Rgb = s.bouncy ? [178, 44, 140] : blend(floor, [0, 0, 0], 0.6);
    for (let d = 0; d < up; d++) {
      c.save();
      c.translate(0, -d);
      solidPath(c, s, at, 0.6);
      c.fillStyle = css(side);
      if (!d) {
        c.strokeStyle = INK;
        c.lineWidth = 6;
        c.stroke();
      }
      c.fill();
      c.restore();
    }
    c.save();
    c.translate(0, -up);
    solidPath(c, s, at, 0.6);
    c.fillStyle = s.bouncy
      ? "#ff8be0"
      : css(blend(floor, [255, 255, 255], 0.55));
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    c.stroke();
    c.restore();
  }
  return el;
}
