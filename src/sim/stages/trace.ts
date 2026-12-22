/** Lines and distances from sampled shapes. */
import type { Point } from "../stage.ts";

export type Frame = {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
};
/** The cells through which the border of the positive part runs. */
function crossings(field: Float32Array, nx: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + nx + 1 < field.length; i++) {
    const inside = field[i] > 0;
    if (
      inside !== field[i + 1] > 0 ||
      inside !== field[i + nx] > 0 ||
      inside !== field[i + nx + 1] > 0
    )
      if ((i + 1) % nx) out.push(i);
  }
  return out;
}
/** Closed lines around the positive part of a field, with that part on the left. */
export function traceLoops(field: Float32Array, f: Frame): Point[][] {
  const { nx, nz, step, x0, z0 } = f;
  const side = nx * nz;
  // Nothing reaches beyond the grid, so every line closes.
  const close = (i: number) => {
    if (field[i] > -0.01) field[i] = -0.01;
  };
  for (let ix = 0; ix < nx; ix++) {
    close(ix);
    close(side - 1 - ix);
  }
  for (let i = 0; i < side; i += nx) {
    close(i);
    close(i + nx - 1);
  }
  /** Line pieces by the grid edge where they begin: right edges first, then down edges. */
  const next = new Int32Array(side * 2).fill(-1);
  const starts: number[] = [];
  for (const i of crossings(field, nx)) {
    const a = field[i] > 0,
      b = field[i + 1] > 0,
      c = field[i + nx + 1] > 0,
      d = field[i + nx] > 0;
    const top = i,
      right = side + i + 1,
      bottom = i + nx,
      left = side + i;
    const put = (from: number, to: number) => {
      next[from] = to;
      starts.push(from);
    };
    if (a === c && b === d) {
      const full =
        field[i] + field[i + 1] + field[i + nx] + field[i + nx + 1] > 0;
      if (a) {
        put(left, full ? bottom : top);
        put(right, full ? top : bottom);
      } else {
        put(top, full ? left : right);
        put(bottom, full ? right : left);
      }
      continue;
    }
    const from = !d && a ? left : !a && b ? top : !b && c ? right : bottom;
    const to = a && !b ? top : b && !c ? right : c && !d ? bottom : left;
    put(from, to);
  }
  const at = (edge: number): Point => {
    const down = edge >= side,
      i = down ? edge - side : edge;
    const j = i + (down ? nx : 1);
    const t = field[i] / (field[i] - field[j]);
    const x = x0 + (i % nx) * step,
      z = z0 + Math.floor(i / nx) * step;
    return down ? [x, z + t * step] : [x + t * step, z];
  };
  const loops: Point[][] = [];
  for (const first of starts) {
    if (next[first] < 0) continue;
    const loop: Point[] = [];
    let e = first;
    while (next[e] >= 0) {
      loop.push(at(e));
      const to = next[e];
      next[e] = -1;
      e = to;
    }
    loops.push(even(loop, 1));
  }
  return loops;
}

/** Area of a loop, positive when it has its inside on the left. */
export function area(loop: Point[]) {
  let sum = 0;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++)
    sum += loop[i][0] * loop[j][1] - loop[j][0] * loop[i][1];
  return sum / 2;
}

/** The same closed line with points about `gap` metres apart. */
export function even(loop: Point[], gap: number): Point[] {
  let length = 0;
  for (let i = 0; i < loop.length; i++) {
    const [ax, az] = loop[i],
      [bx, bz] = loop[(i + 1) % loop.length];
    length += Math.hypot(bx - ax, bz - az);
  }
  const count = Math.max(3, Math.round(length / gap)),
    stride = length / count;
  const out: Point[] = [];
  let due = 0,
    walked = 0;
  for (let i = 0; i < loop.length; i++) {
    const [ax, az] = loop[i],
      [bx, bz] = loop[(i + 1) % loop.length];
    const piece = Math.hypot(bx - ax, bz - az);
    while (due < walked + piece && out.length < count) {
      const t = (due - walked) / piece;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
      due += stride;
    }
    walked += piece;
  }
  return out;
}

/** Rounds off a few points into a smooth line (Catmull-Rom), points about 2 m apart. */
export function curve(points: Point[]): Point[] {
  const n = points.length,
    last = points[n - 1];
  const closed = points[0][0] === last[0] && points[0][1] === last[1];
  const count = closed ? n - 1 : n;
  const p = (i: number) =>
    closed
      ? points[(i + count) % count]
      : points[Math.max(0, Math.min(n - 1, i))];
  const out: Point[] = [];
  for (let i = 0; i < (closed ? count : n - 1); i++) {
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const steps = Math.max(
      1,
      Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2),
    );
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const mix = (k: 0 | 1) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([mix(0), mix(1)]);
    }
  }
  out.push(closed ? out[0] : last);
  return out;
}

/**
 * Distance of every grid point to the nearest line, with the sign of the field. Each point
 * learns the nearest line piece from its neighbours, in four sweeps over the grid.
 */
export function distances(
  field: Float32Array,
  { nx, nz, step, x0, z0 }: Frame,
  loops: Point[][],
): Float32Array {
  let count = 0;
  for (const loop of loops) count += loop.length;
  /** Start x, start z, run x, run z and 1 / squared length of every line piece. */
  const line = new Float64Array(count * 5);
  const near = new Int32Array(nx * nz).fill(-1),
    out = new Float32Array(nx * nz).fill(1e9);
  const offer = (i: number, x: number, z: number, piece: number) => {
    if (piece < 0 || piece === near[i]) return;
    const ex = line[piece + 2],
      ez = line[piece + 3],
      dx = x - line[piece],
      dz = z - line[piece + 1];
    let t = (dx * ex + dz * ez) * line[piece + 4];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = dx - ex * t,
      qz = dz - ez * t,
      d = qx * qx + qz * qz;
    if (d < out[i]) {
      out[i] = d;
      near[i] = piece;
    }
  };
  /** Every cell of a row hears from the cell before it and from two in the row `from` away. */
  const learn = (first: number, dir: number, from: number) => {
    const z = z0 + Math.floor(first / nx) * step;
    let x = x0 + (first % nx) * step,
      before = -1,
      slant = -1;
    for (let n = 0, i = first; n < nx; n++, i += dir, x += dir * step) {
      offer(i, x, z, before);
      if (from) {
        offer(i, x, z, near[i + from]);
        offer(i, x, z, slant);
        slant = near[i + from];
      }
      before = near[i];
    }
  };
  let piece = 0;
  for (const loop of loops)
    for (let k = 0; k < loop.length; k++, piece += 5) {
      const a = loop[k],
        b = loop[(k + 1) % loop.length],
        ex = b[0] - a[0] || 1e-9,
        ez = b[1] - a[1];
      line[piece] = a[0];
      line[piece + 1] = a[1];
      line[piece + 2] = ex;
      line[piece + 3] = ez;
      line[piece + 4] = 1 / (ex * ex + ez * ez);
      const ix = Math.floor((a[0] - x0) / step),
        iz = Math.floor((a[1] - z0) / step),
        endX = Math.min(nx - 1, ix + 2),
        endZ = Math.min(nz - 1, iz + 2);
      for (let jz = Math.max(0, iz - 1); jz <= endZ; jz++)
        for (let jx = Math.max(0, ix - 1); jx <= endX; jx++)
          offer(jz * nx + jx, x0 + jx * step, z0 + jz * step, piece);
    }
  // Down and up again, each row both ways.
  for (let pass = 0; pass < 2; pass++)
    for (let m = 0; m < nz; m++) {
      const iz = pass ? nz - 1 - m : m,
        from = m ? (pass ? nx : -nx) : 0;
      learn(iz * nx, 1, from);
      learn(iz * nx + nx - 1, -1, from);
    }
  for (let i = 0; i < out.length; i++) {
    const d = Math.sqrt(out[i]);
    out[i] = field[i] > 0 ? d : -d;
  }
  return out;
}

/**
 * Moves a route away from edges and solids until it has `room` metres on both sides, or
 * runs in the middle. `clear` is the free space at a place.
 */
export function settle(
  line: Point[],
  clear: (x: number, z: number) => number,
  room: number,
): Point[] {
  const n = line.length - 1;
  const closed = line[0][0] === line[n][0] && line[0][1] === line[n][1];
  let now = closed ? line.slice(0, n) : line;
  const m = now.length;
  for (let round = 0; round < 40; round++) {
    const moved = now.map(([x, z]): Point => {
      const lack = room - clear(x, z);
      if (lack <= 0) return [x, z];
      const gx = clear(x + 0.5, z) - clear(x - 0.5, z),
        gz = clear(x, z + 0.5) - clear(x, z - 0.5);
      const push = Math.min(0.5, lack * 0.3);
      return [x + gx * push, z + gz * push];
    });
    now = moved.map((p, i): Point => {
      if (!closed && (i === 0 || i === m - 1)) return p;
      const a = moved[(i + m - 1) % m],
        b = moved[(i + 1) % m];
      return [
        p[0] * 0.6 + (a[0] + b[0]) * 0.2,
        p[1] * 0.6 + (a[1] + b[1]) * 0.2,
      ];
    });
  }
  return closed ? [...now, now[0]] : now;
}
