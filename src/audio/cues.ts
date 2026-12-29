export const RATE = 24000;
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

type Wave = "sine" | "reed" | "bell" | "noise";
type Layer = [
  from: number,
  to: number,
  length: number,
  level: number,
  wave?: Wave,
  delay?: number,
  attack?: number,
];
type Patch = [peak: number, layers: Layer[], takes?: number];

const notes = (
  pitches: number[],
  space: number,
  length: number,
  wave: Wave = "bell",
  wait = 0,
): Layer[] =>
  pitches.map((pitch, i) => [
    hz(pitch),
    hz(pitch),
    length,
    0.64,
    wave,
    wait + i * space,
    0.007,
  ]);
const click: Layer = [3050, 1800, 0.023, 0.48, "noise"];
const chip: Layer = [1800, 1250, 0.052, 0.4, "noise"];
const shell: Layer = [1180, 780, 0.21, 0.47, "noise"];
const ready = (pitch: number): Patch => [
  0.25,
  [click, ...notes([pitch], 0, 0.25), [410, 310, 0.12, 0.35, "reed"]],
];
const fill = (pitch: number): Patch => [
  0.27,
  [chip, ...notes([pitch, pitch + 7], 0.058, 0.2)],
];
const star = (pitch: number): Patch => [
  0.43,
  [
    click,
    ...notes([pitch, pitch + 12], 0.025, 0.48),
    [840, 2800, 0.31, 0.27, "noise", 0.02, 0.025],
  ],
];

export const patches = {
  click: [0.17, [click, [620, 930, 0.06, 0.9, "reed"]], 2],
  pause: [0.23, [chip, ...notes([79, 72], 0.055, 0.14)]],
  resume: [0.24, [chip, ...notes([72, 79], 0.055, 0.14)]],
  next: [0.39, [click, ...notes([72, 79, 84, 88], 0.064, 0.23)]],
  count3: ready(72),
  count2: ready(76),
  count1: ready(79),
  go: [
    0.51,
    [
      chip,
      ...notes([72, 79, 84], 0.041, 0.39, "reed"),
      [620, 1900, 0.28, 0.56, "noise", 0, 0.025],
    ],
  ],
  time: [
    0.39,
    [
      click,
      [900, 750, 0.125, 1, "reed"],
      [700, 565, 0.095, 0.7, "reed", 0.105],
    ],
  ],
  timeLow: [
    0.43,
    [click, [815, 670, 0.14, 1, "reed"], [670, 560, 0.12, 0.8, "reed", 0.07]],
  ],
  square1: fill(72),
  square2: fill(76),
  square3: fill(79),
  tick0: ready(67),
  tick1: ready(69),
  tick2: ready(72),
  tick3: ready(74),
  empty: [
    0.22,
    [
      [830, 490, 0.085, 0.52, "noise"],
      [360, 270, 0.11, 0.78, "reed"],
      [315, 230, 0.1, 0.63, "reed", 0.12],
    ],
  ],
  star0: star(76),
  star1: star(79),
  star2: star(81),
  star3: star(84),
  noStar: [
    0.18,
    [
      [610, 350, 0.1, 0.6, "noise"],
      [392, 330, 0.14, 0.8],
    ],
  ],
  win: [
    0.53,
    [
      chip,
      ...notes([72, 79, 81, 84, 88, 91], 0.18, 0.43, "reed"),
      ...notes([72, 76, 79], 0.015, 0.71, "reed", 0.9),
      [1050, 4100, 0.59, 0.32, "noise", 0.9],
    ],
  ],
  loss: [
    0.39,
    [
      ...notes([79, 77, 74], 0.21, 0.28),
      ...notes([72, 76], 0.11, 0.5, "sine", 0.7),
      [415, 375, 0.28, 0.13, "noise", 0.69, 0.06],
    ],
  ],
  draw: [0.38, [...notes([74, 74, 79, 76], 0.2, 0.35), chip]],
  floor: [
    0.65,
    [
      click,
      [1240, 820, 0.15, 1, "reed"],
      [1130, 750, 0.165, 0.9, "reed", 0.14],
      [920, 695, 0.18, 0.85, "reed", 0.275],
      [1500, 680, 0.42, 0.23, "noise"],
    ],
  ],
  rearDanger: [
    0.54,
    [
      [715, 1090, 0.13, 0.83, "reed", 0, 0.009],
      [835, 1360, 0.22, 1, "reed", 0.093, 0.013],
      [1_700, 2_650, 0.255, 0.3, "noise", 0.032, 0.018],
    ],
  ],
  collapse: [
    0.5,
    [
      [900, 440, 0.82, 0.95, "noise", 0, 0.014],
      [475, 250, 0.68, 0.58, "reed"],
      [1750, 650, 0.29, 0.65, "noise", 0.21],
      [1280, 620, 0.36, 0.7, "noise", 0.38],
    ],
    2,
  ],
  bump: [
    0.26,
    [click, [570, 290, 0.15, 0.87, "reed"], [1420, 600, 0.18, 0.48, "noise"]],
    3,
  ],
  block: [
    0.42,
    [
      click,
      [1120, 1520, 0.26, 0.85, "bell"],
      [1900, 1540, 0.32, 0.48, "noise"],
      [420, 290, 0.16, 0.35],
    ],
    2,
  ],
  side: [0.48, [click, [590, 315, 0.22, 0.85, "reed"], shell], 3],
  rear: [
    0.58,
    [
      click,
      [490, 295, 0.32, 0.91, "reed"],
      shell,
      [2400, 1340, 0.14, 0.4, "noise", 0.11],
    ],
    3,
  ],
  sideMine: [
    0.61,
    [
      click,
      [650, 348, 0.235, 0.95, "reed"],
      shell,
      ...notes([76, 81], 0.073, 0.23, "bell", 0.045),
    ],
    3,
  ],
  rearMine: [
    0.78,
    [
      [3600, 1550, 0.032, 0.88, "noise"],
      [610, 385, 0.34, 1.06, "reed"],
      [780, 410, 0.15, 0.26, "sine", 0.018],
      [1210, 730, 0.23, 0.61, "noise", 0.009],
      [2400, 1280, 0.16, 0.41, "noise", 0.06],
      ...notes([72, 79, 81, 88], 0.059, 0.36, "bell", 0.061),
      ...notes([84, 91], 0.031, 0.26, "sine", 0.236),
      [1450, 2180, 0.27, 0.23, "noise", 0.19, 0.017],
    ],
    3,
  ],
  hurt: [
    0.53,
    [
      click,
      [760, 360, 0.3, 0.85, "reed"],
      [980, 430, 0.25, 0.62, "noise"],
      [481, 344, 0.16, 0.4, "reed", 0.086],
    ],
    2,
  ],
  wreck: [
    0.56,
    [
      click,
      [540, 295, 0.41, 0.85, "reed"],
      [1950, 320, 0.63, 0.94, "noise"],
      [1800, 840, 0.12, 0.49, "noise", 0.22],
      [1570, 733, 0.19, 0.6, "noise", 0.35],
    ],
    2,
  ],
  fall: [
    0.49,
    [
      [1680, 320, 0.86, 0.75, "reed", 0, 0.038],
      [1710, 335, 0.88, 0.28, "sine", 0, 0.055],
      [960, 440, 0.6, 0.4, "noise", 0.08, 0.07],
      [705, 330, 0.22, 0.55, "noise", 0.75],
    ],
    2,
  ],
  knockout: [0.54, [chip, ...notes([72, 76, 79, 84], 0.09, 0.24, "bell", 0.2)]],
  spring: [
    0.31,
    [
      chip,
      [280, 532, 0.14, 1, "reed"],
      [425, 720, 0.17, 0.65, "sine", 0.09],
      [600, 910, 0.17, 0.43, "bell", 0.17],
    ],
    2,
  ],
  pad: [
    0.35,
    [
      chip,
      [390, 925, 0.35, 0.77, "reed"],
      [690, 3300, 0.39, 0.82, "noise", 0, 0.021],
    ],
  ],
  thud: [
    0.31,
    [
      [1100, 630, 0.15, 0.79, "noise"],
      [520, 220, 0.2, 0.85, "reed"],
    ],
    3,
  ],
  leap: [
    0.24,
    [
      [700, 2300, 0.42, 0.72, "noise", 0, 0.066],
      [330, 560, 0.36, 0.39, "reed", 0, 0.046],
    ],
  ],
  land: [
    0.4,
    [
      chip,
      [630, 320, 0.21, 0.92, "reed"],
      [1330, 630, 0.22, 0.68, "noise"],
      [515, 391, 0.125, 0.43, "reed", 0.1],
    ],
    3,
  ],
  jump: [0.33, [chip, ...notes([79, 86], 0.08, 0.24)]],
  smash: [0.44, [shell, ...notes([76, 81, 84, 88], 0.067, 0.26, "bell", 0.13)]],
  trick: [
    0.47,
    [
      click,
      ...notes([72, 76, 81, 84], 0.072, 0.21, "reed"),
      ...notes([88, 91], 0.044, 0.49, "bell", 0.31),
    ],
  ],
  turbo: [
    0.34,
    [
      [510, 3400, 0.44, 0.91, "noise", 0, 0.026],
      [410, 900, 0.39, 0.78, "reed", 0, 0.017],
      [720, 305, 0.17, 0.35, "bell", 0.16],
    ],
    2,
  ],
  charge: [
    0.49,
    [
      click,
      ...notes([72, 76, 79, 84, 88], 0.061, 0.25, "bell", 0.02),
      [600, 3750, 0.38, 0.48, "noise", 0, 0.027],
    ],
  ],
  chargeWreck: [
    0.34,
    [click, ...notes([72, 76], 0.07, 0.26), [700, 1600, 0.23, 0.61, "noise"]],
  ],
  shield: [
    0.41,
    [
      ...notes([67, 74, 79, 86], 0.047, 0.44, "sine"),
      [900, 3900, 0.49, 0.34, "noise", 0, 0.066],
    ],
  ],
  magnet: [
    0.41,
    [
      [460, 665, 0.16, 0.73, "reed"],
      [485, 720, 0.18, 0.8, "reed", 0.125],
      [530, 801, 0.22, 0.9, "reed", 0.28],
      [890, 1360, 0.4, 0.4, "noise"],
    ],
  ],
  shockwave: [
    0.53,
    [
      click,
      [800, 295, 0.4, 0.87, "reed"],
      [2100, 460, 0.54, 1, "noise", 0, 0.015],
    ],
  ],
  freeze: [
    0.42,
    [
      chip,
      ...notes([86, 91, 88, 95, 96], 0.042, 0.2, "bell"),
      [2350, 3850, 0.36, 0.53, "noise", 0, 0.03],
    ],
  ],
  repair: [
    0.39,
    [
      [2750, 1650, 0.05, 0.74, "noise"],
      [2600, 1100, 0.055, 0.72, "noise", 0.085],
      ...notes([72, 76, 79, 84], 0.078, 0.24, "bell", 0.17),
    ],
  ],
  ghost: [
    0.39,
    [
      [430, 860, 0.53, 0.65, "sine", 0, 0.074],
      [446, 840, 0.5, 0.43, "sine", 0, 0.078],
      [870, 380, 0.44, 0.5, "reed", 0.31, 0.046],
      [1500, 590, 0.75, 0.48, "noise", 0, 0.11],
    ],
  ],
  bass: [0.82, [[262, 262, 0.4, 1, "reed", 0, 0.011]]],
  lead: [0.76, [[523, 523, 0.58, 1, "bell", 0, 0.019]]],
  brass: [0.77, [[523, 523, 0.36, 1, "reed", 0, 0.027]]],
  pulse: [
    0.76,
    [
      [622, 523, 0.1, 0.7, "reed"],
      [523, 523, 0.28, 0.85, "bell"],
    ],
  ],
  padTone: [0.78, [[523, 523, 1.6, 1, "sine", 0, 0.17]]],
  kick: [
    0.8,
    [
      [510, 280, 0.15, 1, "reed"],
      [1550, 900, 0.047, 0.35, "noise"],
    ],
  ],
  rim: [
    0.77,
    [
      [1200, 620, 0.1, 0.86, "noise"],
      [1700, 1420, 0.082, 0.34, "sine"],
    ],
  ],
  hat: [0.73, [[3100, 1700, 0.065, 1, "noise"]]],
} satisfies Record<string, Patch>;

export type Cue = keyof typeof patches;

/** Bake a seeded take into a mono buffer. The audio thread only plays finished takes. */
export function bake(
  ctx: Pick<BaseAudioContext, "createBuffer">,
  cue: Cue,
  take: number,
): AudioBuffer {
  const [peak, layers] = patches[cue] as Patch;
  const rate = RATE;
  const end = Math.max(
    ...layers.map(([, , length, , , start = 0]) => start + length),
  );
  const buffer = ctx.createBuffer(1, Math.ceil(end * rate) + 1, rate);
  const out = buffer.getChannelData(0);
  let seed = 5833 + take * 911;
  const detune = [1, 0.933, 1.073][take] ?? 1;
  for (const [
    from,
    to,
    length,
    level,
    wave = "sine",
    delay = 0,
    attack = 0.005,
  ] of layers) {
    const start = Math.round(delay * rate);
    const samples = Math.floor(length * rate);
    const attackSamples = attack * rate;
    const decay = Math.exp(-4.8 / (samples - attackSamples));
    const glide = (to / from) ** (1 / (samples * 0.78));
    let f = from * detune,
      phase = 0,
      envelope = 1,
      y1 = 0,
      y2 = 0,
      coeff = 0;
    for (let i = 0; i < samples; i++) {
      let value: number;
      if (wave === "noise") {
        // Slightly damped band-pass resonator. Update its tuning once per 16 samples.
        if (!(i & 15)) coeff = 1.68 * Math.cos((2 * Math.PI * f) / rate);
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        value = (seed / 2147483648) * 0.26 + coeff * y1 - 0.7056 * y2;
        y2 = y1;
        y1 = value;
        value -= y2;
      } else {
        const sine = Math.sin(phase);
        value =
          wave === "sine"
            ? sine
            : wave === "bell"
              ? sine * 0.75 +
                Math.sin(phase * 2) * 0.2 +
                Math.sin(phase * 3.01) * 0.12
              : sine * 0.65 +
                Math.sin(phase * 2) * 0.28 +
                Math.sin(phase * 3) * 0.16 +
                Math.sin(phase * 4) * 0.08;
        phase += (2 * Math.PI * f) / rate;
      }
      if (i < samples * 0.78) f *= glide;
      const gain = i < attackSamples ? i / attackSamples : envelope;
      if (i >= attackSamples) envelope *= decay;
      out[start + i] +=
        value * gain * level * Math.min(1, (samples - i) / (0.015 * rate));
    }
  }
  let max = 0;
  for (const sample of out) max = Math.max(max, Math.abs(sample));
  const scale = peak / max;
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  return buffer;
}
