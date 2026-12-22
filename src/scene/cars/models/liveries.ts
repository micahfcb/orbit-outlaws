import type { Livery, Pen } from "../atlas";

type P = [number, number];
/** Paint schemes and panel seams, drawn in metres. From above: [x, z], nose at -z. From the side: [z, y]. */
const mirror = (points: P[], s: number): P[] => points.map(([x, z]) => [x * s, z]);
const rivets = (pen: Pen, points: P[], s = 1) => points.forEach(([x, z]) => pen.dot(x * s, z, 0.024));

const nova: Livery = ({ accent, seam, white, both }, side) => {
  both((s) => {
    accent.fill(mirror([[0.1, -2.2], [0.24, -2.2], [0.3, 2.2], [0.1, 2.2]], s));
    seam.line(mirror([[0.62, -1.7], [0.6, -0.9], [0.72, -0.2], [0.72, 1.4]], s), 0.026);
    seam.line(mirror([[0.36, -1.45], [0.36, -0.85], [0.6, -0.75]], s), 0.026);
    seam.line(mirror([[0.84, -1.42], [1.4, -1.42]], s), 0.026);
    seam.line(mirror([[0.84, -0.62], [1.4, -0.56]], s), 0.026);
    accent.fill(mirror([[0.88, -1.24], [1.4, -1.24], [1.4, -1.06], [0.88, -1.06]], s));
    // Rocket arrow.
    accent.fill(mirror([[0.84, -0.12], [0.98, 0.16], [0.98, 0.34], [0.84, 0.12], [0.7, 0.34], [0.7, 0.16]], s));
    rivets(seam, [[0.5, -1.38], [0.5, -0.94], [0.94, -1.5], [1.24, -1.5], [0.94, -0.5], [1.24, -0.48]], s);
  });
  seam.line([[-0.5, -1.5], [0.5, -1.5]], 0.026);
  seam.line([[-0.62, -0.72], [0.62, -0.72]], 0.026);
  seam.line([[-1.5, 0.5], [1.5, 0.5]], 0.026);
  seam.line([[-1.5, 0.98], [1.5, 0.98]], 0.026);
  white.line([[-0.05, -0.62], [0.05, -0.62]], 0.04);
  side.accent.fill([[-0.6, 0.5], [0.7, 0.5], [0.7, 0.6], [-0.4, 0.62]]);
  side.accent.fill([[0.5, 1.2], [0.98, 1.2], [0.98, 1.26], [0.5, 1.26]]);
  side.seam.line([[0.5, 0.2], [0.5, 1.8]], 0.026);
  side.seam.line([[0.98, 0.2], [0.98, 1.8]], 0.026);
};

const comet: Livery = ({ accent, seam, white, both }, side) => {
  both((s) => {
    // A comet streak that starts at the nose and widens to the tail.
    accent.fill(mirror([[0.0, -1.7], [0.1, -1.1], [0.34, -0.1], [0.62, 1.7], [0.44, 1.7], [0.16, 0.1], [0, -0.9]], s), true);
    white.line(mirror([[0.2, -1.05], [0.42, 0.1], [0.7, 1.6]], s), 0.045, true);
    seam.line(mirror([[0.3, -1.35], [0.52, -0.6], [0.58, 1.4]], s), 0.026, true);
    accent.fill(mirror([[1.0, -1.45], [1.2, -1.45], [1.2, -1.15], [1.1, -1.05], [1.0, -1.15]], s));
    accent.fill(mirror([[1.0, 0.42], [1.24, 0.42], [1.24, 0.72], [1.12, 0.84], [1.0, 0.72]], s));
    seam.line(mirror([[0.8, -0.72], [1.4, -0.72]], s), 0.026);
    seam.line(mirror([[0.8, 1.2], [1.4, 1.2]], s), 0.026);
  });
  seam.line([[-0.6, -0.62], [0.6, -0.62]], 0.026);
  seam.line([[-0.9, 0.86], [0.9, 0.86]], 0.026);
  seam.line([[-0.9, 1.16], [0.9, 1.16]], 0.026);
  side.accent.fill([[-1.7, 0.46], [-0.4, 0.42], [1.7, 0.42], [1.7, 0.54], [-0.4, 0.54]], true);
  side.seam.line([[-0.62, 0.2], [-0.62, 1.2]], 0.026);
  side.seam.line([[0.86, 0.2], [0.86, 1.9]], 0.026);
  side.seam.line([[1.16, 0.9], [1.16, 1.9]], 0.026);
};

const titan: Livery = ({ accent, seam, white, both }, side) => {
  accent.fill([[-0.26, -1.8], [0.26, -1.8], [0.26, -0.72], [-0.26, -0.72]]);
  both((s) => {
    white.fill(mirror([[0.31, -1.8], [0.36, -1.8], [0.36, -0.72], [0.31, -0.72]], s));
    seam.line(mirror([[0.62, -1.75], [0.62, -0.72], [0.4, -0.72]], s), 0.034);
    seam.line(mirror([[0.55, -0.5], [0.55, 0.4]], s), 0.034);
    seam.line(mirror([[0.84, -1.4], [1.4, -1.4]], s), 0.034);
    accent.fill(mirror([[0.84, 1.18], [1.4, 1.36], [1.4, 1.6], [0.84, 1.42]], s));
    accent.fill(mirror([[0.84, 0.74], [1.4, 0.92], [1.4, 1.16], [0.84, 0.98]], s));
    seam.line(mirror([[0.84, 0.55], [1.4, 0.55]], s), 0.034);
    rivets(seam, [[0.7, -1.5], [0.7, -1.2], [0.7, -0.9], [1.0, -1.3], [1.28, -1.3], [1.0, -0.9], [1.28, -0.9], [0.86, 0.7], [0.86, 1.0], [0.86, 1.3]], s);
  });
  seam.line([[-0.9, 0.2], [0.9, 0.2]], 0.034);
  side.seam.line([[-0.42, 0.7], [-0.42, 1.9]], 0.034);
  side.seam.line([[0.24, 0.7], [0.24, 1.9]], 0.034);
  side.seam.line([[-0.42, 1.36], [0.24, 1.36]], 0.034);
  side.accent.fill([[-1.7, 0.72], [1.7, 0.72], [1.7, 0.84], [-1.7, 0.84]]);
  side.seam.line([[1.0, 0.7], [1.0, 1.5]], 0.034);
};

const orbit: Livery = ({ accent, seam, white }) => {
  // Petals around the bubble.
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) * Math.PI) / 6,
      at = (r: number, t: number): P => [Math.sin(a + t) * r, -Math.cos(a + t) * r * 1.1];
    if (i % 2 === 0) accent.fill([at(0.68, -0.14), at(1.32, -0.2), at(1.32, 0.2), at(0.68, 0.14)]);
    seam.line([at(0.62, 0.262), at(1.34, 0.262)], 0.026);
    white.dot(...at(1.02, 0.262), 0.045);
    seam.dot(...at(0.76, 0), 0.028);
  }
  for (const r of [0.86, 1.13]) {
    const ring: P[] = Array.from({ length: 49 }, (_, i) => {
      const a = (i * Math.PI) / 24;
      return [Math.sin(a) * r, -Math.cos(a) * r * 1.1];
    });
    seam.line(ring, 0.026);
  }
};

const viper: Livery = ({ accent, seam, white, both }, side) => {
  // Diamond scales down the spine, fading towards the tail.
  for (let i = 0; i < 9; i++) {
    const z = -1.45 + i * 0.27,
      w = 0.15 - Math.abs(i - 3) * 0.008;
    accent.fill([[0, z - 0.16], [w, z], [0, z + 0.16], [-w, z]]);
    both((s) => accent.fill(mirror([[w + 0.06, z - 0.03], [w + 0.15, z + 0.13], [w + 0.06, z + 0.29], [w - 0.03, z + 0.13]], s)));
  }
  both((s) => {
    seam.line(mirror([[0.42, -1.6], [0.5, -0.9], [0.52, 0.5], [0.6, 1.5]], s), 0.026, true);
    accent.fill(mirror([[0.86, -1.3], [1.4, -1.1], [1.4, -0.96], [0.86, -1.16]], s));
    accent.fill(mirror([[0.86, -1.02], [1.4, -0.82], [1.4, -0.68], [0.86, -0.88]], s));
    accent.fill(mirror([[0.84, 0.72], [1.4, 0.94], [1.4, 1.1], [0.84, 0.88]], s));
    accent.fill(mirror([[0.84, 1.04], [1.4, 1.26], [1.4, 1.42], [0.84, 1.2]], s));
    white.line(mirror([[0.62, -1.62], [0.72, -1.1]], s), 0.03);
    seam.line(mirror([[0.8, 0.42], [1.4, 0.42]], s), 0.026);
  });
  seam.line([[-0.5, -1.08], [0.5, -1.08]], 0.026);
  seam.line([[-0.52, 0.66], [0.52, 0.66]], 0.026);
  side.accent.fill([[-1.7, 0.2], [1.7, 0.2], [1.7, 0.32], [-1.7, 0.36]]);
  side.seam.line([[0.5, 0.2], [0.5, 1.2]], 0.026);
};

const volt: Livery = ({ accent, seam, both }, side) => {
  // A lightning bolt over the whole nose.
  accent.fill([[0.34, -1.55], [-0.12, -0.82], [0.1, -0.82], [-0.34, -0.1], [0.3, -0.98], [0.06, -0.98], [0.44, -1.55]]);
  both((s) => {
    seam.line(mirror([[0.42, -1.3], [0.46, 1.3]], s), 0.026);
    accent.fill(mirror([[0.86, -1.14], [1.42, -1.14], [1.42, -0.9], [0.86, -0.9]], s));
    accent.fill(mirror([[0.82, 0.86], [1.46, 0.86], [1.46, 1.12], [0.82, 1.12]], s));
    rivets(seam, [[0.38, -0.5], [0.38, 0.5], [0.38, 0.8]], s);
  });
  seam.line([[-0.5, -0.58], [0.5, -0.58]], 0.026);
  seam.line([[-0.6, 0.74], [0.6, 0.74]], 0.026);
  side.accent.fill([[-1.5, 0.52], [1.4, 0.52], [1.4, 0.6], [-1.5, 0.6]]);
  side.seam.line([[-0.58, 0.3], [-0.58, 1.2]], 0.026);
  side.seam.line([[0.74, 0.3], [0.74, 1.2]], 0.026);
};

const phantom: Livery = ({ accent, seam, both }) => {
  both((s) => {
    // Splinter camouflage.
    accent.fill(mirror([[0, -1.3], [0.4, -0.72], [0.1, -0.3], [0, -0.5]], s));
    accent.fill(mirror([[0.62, -0.5], [1.1, -0.1], [0.78, 0.3], [0.44, 0.0]], s));
    accent.fill(mirror([[0.5, 0.5], [0.92, 0.62], [1.2, 1.3], [0.6, 1.1]], s));
    seam.line(mirror([[0.22, -1.2], [0.34, -0.42], [0.42, 0.5], [0.6, 1.2], [0.68, 1.56]], s), 0.022);
    seam.line(mirror([[0.74, -1.1], [0.36, -0.42]], s), 0.022);
    seam.line(mirror([[1.0, -0.42], [0.44, 0.5]], s), 0.022);
    seam.line(mirror([[1.2, 0.5], [0.62, 1.2]], s), 0.022);
  });
};

const blaze: Livery = ({ accent, seam, white, both }, side) => {
  // Flames lick back from the grille over the hood.
  const tongue = (pen: Pen, s: number, o: number) =>
    pen.fill(mirror([
      [0, -1.7], [0.62 - o, -1.7], [0.6 - o, -1.25], [0.52 - o, -0.7], [0.45 - o, -0.3], [0.44 - o, -0.8], [0.36 - o, -1.0],
      [0.3 - o, -0.65], [0.24, 0.1 - o * 3], [0.2, -0.5], [0.14, -0.85], [0.09, -0.6], [0, -0.3 - o * 3],
    ], s));
  both((s) => {
    tongue(accent, s, 0);
    white.line(mirror([[0.5, -1.3], [0.42, -0.72]], s), 0.03, true);
    seam.line(mirror([[0.5, 0.5], [0.52, 1.5]], s), 0.026);
    // The same fire on the rear arches.
    accent.fill(mirror([[0.5, 0.1], [1.3, 0.1], [1.24, 0.4], [1.18, 0.85], [1.1, 0.45], [1.0, 0.36], [0.92, 1.0], [0.84, 0.45], [0.74, 0.36], [0.66, 0.7], [0.5, 0.3]], s));
  });
  seam.line([[-0.6, 0.02], [0.6, 0.02]], 0.026);
  seam.line([[-0.7, 0.86], [0.7, 0.86]], 0.026);
  side.accent.fill([[-1.5, 0.3], [-1.5, 1.0], [-1.2, 0.86], [-0.7, 0.92], [-1.0, 0.76], [-0.2, 0.7], [-0.8, 0.6], [0.0, 0.48], [-0.7, 0.42], [-0.5, 0.34]]);
  side.seam.line([[0.02, 0.3], [0.02, 1.2]], 0.026);
  side.seam.line([[0.86, 0.3], [0.86, 1.4]], 0.026);
};

export const LIVERIES: Livery[] = [nova, comet, titan, orbit, viper, volt, phantom, blaze];
