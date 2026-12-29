import type { ReactNode } from "react";
import type { Power } from "../sim/types.ts";
import type { Goal } from "../match/progress.ts";
import { trickWords, type Trick } from "../match/tricks.ts";

/** Sticker icons: one bold filled shape with a dark edge, readable at thumb size. 64 x 64 grid. */
const art = {
  play: <path d="M17 8 54 32 17 56z" />,
  pause: <path d="M14 9h13v46H14zM37 9h13v46H37z" />,
  again: (
    <>
      <path className="icon-line icon-thick" d="M49 19A22 22 0 1 0 54 38" />
      <path d="M59 5v24H35z" />
    </>
  ),
  home: <path d="M32 6 5 30l6 7 4-3v22h13V41h8v15h13V34l4 3 6-7z" />,
  close: (
    <path d="m14 7 18 18L50 7l7 7-18 18 18 18-7 7-18-18-18 18-7-7 18-18L7 14z" />
  ),
  question: (
    <>
      <path d="M31 6C19 6 13 13 12 22h12c1-4 3-6 7-6 4 0 7 2 7 6 0 6-12 7-12 19h12c0-8 13-9 13-20C51 12 43 6 31 6z" />
      <circle cx="32" cy="52" r="7" />
    </>
  ),
  bolt: <path d="M38 4 12 36h15l-5 24 29-34H35z" />,
  rocket: (
    <>
      <path d="M52 6c-14 0-24 7-31 18l-11 3-5 11 12 1 8 8 1 12 11-5 3-11C51 36 58 24 58 6z" />
      <circle className="icon-ink" cx="40" cy="24" r="6" />
      <path className="icon-hot" d="M15 44c-6 1-9 6-10 15 9-1 14-4 15-10z" />
    </>
  ),
  settings: (
    <>
      <path d="m27 5-2 8-5 2-7-4-7 8 5 7-2 5-8 2v9l8 2 2 5-5 7 7 7 7-4 5 2 2 8h10l2-8 5-2 7 4 7-7-5-7 2-5 8-2v-9l-8-2-2-5 5-7-7-8-7 4-5-2-2-8z" />
      <circle className="icon-ink" cx="32" cy="36" r="9" />
    </>
  ),
  sound: (
    <>
      <path d="M6 22h13L35 8v48L19 42H6z" />
      <path className="icon-line" d="M43 23q7 9 0 18m8-26q14 17 0 34" />
    </>
  ),
  mute: (
    <>
      <path d="M6 22h13L35 8v48L19 42H6z" />
      <path className="icon-line" d="m44 25 14 14m0-14L44 39" />
    </>
  ),
  music: <path d="M22 10 54 4v38a9 8 0 1 1-8-8V18l-16 3v28a9 8 0 1 1-8-8z" />,
  voice: (
    <>
      <path d="M8 10h48v33H33L19 56V43H8z" />
      <path
        className="icon-line icon-ink-line"
        d="M20 22v9m8-13v17m8-14v11m8-8v5"
      />
    </>
  ),
  camera: (
    <>
      <path d="M5 18h13l5-9h18l5 9h13v36H5z" />
      <circle className="icon-ink" cx="32" cy="35" r="11" />
      <circle cx="32" cy="35" r="5" />
    </>
  ),
  calm: <path d="M38 5A27 27 0 1 0 59 41 23 23 0 0 1 38 5z" />,
  trophy: (
    <path d="M16 6h32v5h10v8c0 9-6 14-14 15-2 4-5 6-8 7v6h9v9H19v-9h9v-6c-3-1-6-3-8-7C12 33 6 28 6 19v-8h10zm0 11h-4c0 5 2 8 5 9zm32 0-1 9c3-1 5-4 5-9z" />
  ),
  flame: (
    <>
      <path d="M34 3c2 13 18 19 18 37 0 12-9 21-20 21S12 52 12 40c0-9 5-14 9-20 2 6 4 8 7 9 2-9 1-17 6-26z" />
      <path
        className="icon-ink"
        d="M33 35c1 6 8 8 8 14 0 5-4 8-9 8s-9-3-9-8c0-5 4-6 5-9 2 2 4 0 5-5z"
      />
    </>
  ),
  heart: (
    <path d="M32 57C15 44 5 34 5 21 5 7 24 3 32 17 40 3 59 7 59 21c0 13-10 23-27 36z" />
  ),
  burst: (
    <path d="m32 2 7 15 14-9-3 16 13 3-11 10 8 14-16-1-2 14-11-10-11 9-1-15-16 1 8-13L1 25l14-2L12 7l14 9z" />
  ),
  tick: <path d="m24 55-19-18 9-9 10 9L50 9l9 9z" />,
  // Powers
  shield: (
    <>
      <path d="M32 4 56 13c1 23-6 38-24 47C14 51 7 36 8 13z" />
      <path className="icon-shine" d="M32 13v37C20 43 16 33 16 19z" />
    </>
  ),
  magnet: (
    <>
      <path d="M8 6h16v27a8 8 0 0 0 16 0V6h16v27a24 24 0 0 1-48 0z" />
      <path className="icon-ink" d="M10 9h12v9H10zm32 0h12v9H42z" />
    </>
  ),
  shockwave: (
    <>
      <circle cx="32" cy="32" r="10" />
      <path
        className="icon-line"
        d="M19 17a20 20 0 0 0 0 30M45 17a20 20 0 0 1 0 30M10 8a34 34 0 0 0 0 48M54 8a34 34 0 0 1 0 48"
      />
    </>
  ),
  freeze: (
    <path
      className="icon-line"
      d="M32 5v54M9 18l46 28M9 46l46-28M23 7l9 9 9-9M23 57l9-9 9 9M8 29l12-4-3-12M56 35l-12 4 3 12M8 35l12 4-3 12M56 29l-12-4 3-12"
    />
  ),
  repair: (
    <path d="M57 15 46 26l-8-1-1-8L48 6C38 2 27 8 26 19l1 6L6 46c-6 7 5 18 12 12l21-21 6 1c11-1 17-12 12-23z" />
  ),
  ghost: (
    <>
      <path d="M8 59V30C8 14 18 4 32 4s24 10 24 26v29l-8-6-8 7-8-7-8 7-8-7z" />
      <path className="icon-ink" d="M19 24h9v12h-9zm17 0h9v12h-9z" />
    </>
  ),
  // Arena traits
  slippery: (
    <path
      className="icon-line"
      d="M10 14q11-8 20 4t24 0M10 32q11-8 20 4t24 0M10 50q11-8 20 4t24 0"
    />
  ),
  crumbles: (
    <>
      <path d="M5 13h54v17l-8 6-6-7-9 8-8-7-9 8-7-8-7 5z" />
      <path d="m13 43 9-2 2 10-9 2zm24 3 10-2 3 11-11 1z" />
    </>
  ),
  hole: (
    <>
      <ellipse cx="32" cy="34" rx="28" ry="18" />
      <ellipse className="icon-ink" cx="32" cy="36" rx="16" ry="9" />
    </>
  ),
  // What a stage offers
  hill: <path d="M2 54C16 54 18 16 32 16s16 38 30 38z" />,
  jump: (
    <>
      <path d="M2 36h22v24H2z" />
      <path className="icon-line icon-thick" d="M10 24C18 2 46 4 48 34" />
      <path d="M33 32h30L48 54z" />
    </>
  ),
  cover: (
    <>
      <path d="M32 3 59 16v32L32 61 5 48V16z" />
      <path
        className="icon-line icon-ink-line"
        d="M7 18 32 30l25-12M32 30v28"
      />
      <path className="icon-shine" d="M32 5 56 16 32 28 8 16z" />
    </>
  ),
  pads: (
    <path d="m32 4 22 20v12L32 17 10 36V24zm0 24 22 20v12L32 41 10 60V48z" />
  ),
  bumpers: (
    <>
      <circle cx="32" cy="32" r="13" />
      <path
        className="icon-line"
        d="M32 3v8M32 53v8M3 32h8M53 32h8M12 12l5 5M47 47l5 5M52 12l-5 5M17 47l-5 5"
      />
    </>
  ),
  fast: <path d="M4 8h15l15 24-15 24H4l15-24zm26 0h15l15 24-15 24H30l15-24z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof art;
export function Icon({
  name,
  className = "",
}: {
  name: IconName | Power;
  className?: string;
}) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 64 64" aria-hidden="true">
      {art[name]}
    </svg>
  );
}

/** A toy car from above, nose up. Colour comes from CSS `color`. */
export function CarTop({ x = 0, y = 0, turn = 0, size = 1, className = "" }) {
  return (
    <g
      className={`car-top ${className}`}
      transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}
    >
      <path
        className="car-wheels"
        d="M-22-21h8v15h-8zM14-21h8v15h-8zM-23 9h9v17h-9zM14 9h9v17h-9z"
      />
      <path className="car-fire" d="M-12 28h9l-4 12zM3 28h9l-5 12z" />
      <path
        className="car-body"
        d="M-9-28H9q7 1 8 9l1 18-2 23q-1 7-8 7H-8q-7 0-8-7L-18-1l1-18q1-8 8-9z"
      />
      <path className="car-bumper" d="M-19-24Q0-40 19-24l-3 8Q0-27-16-16z" />
      <path className="car-glass" d="M-9-3Q0-13 9-3l1 13q-10 6-20 0z" />
      <path className="car-stripe" d="M-3 14h6v14h-6z" />
    </g>
  );
}
/** The same car as a small stand-alone picture. */
export function CarIcon({ className = "" }) {
  return (
    <svg
      className={`car-icon ${className}`}
      viewBox="-26 -38 52 80"
      aria-hidden="true"
    >
      <CarTop />
    </svg>
  );
}
/** A toy car from the side, for pictures of drops. */
export function SideCar({ x = 0, y = 0, turn = 0, rival = false }) {
  return (
    <g
      className={`side-car ${rival ? "team-them" : "team-us"}`}
      transform={`translate(${x} ${y}) rotate(${turn})`}
    >
      <path d="M-26 6q0-11 11-11h5q5-11 14-11 11 0 14 11l8 2q5 2 5 11v3h-57z" />
      <path className="side-glass" d="M-6-6q4-6 10-6 7 0 9 6z" />
      <circle cx="-14" cy="12" r="8" />
      <circle cx="17" cy="12" r="8" />
    </g>
  );
}

const STAR =
  "M32 5 40.5 22.5 59.5 25 45.5 38.5 49 57.5 32 48.3 15 57.5 18.5 38.5 4.5 25 23.5 22.5z";
export function Star({
  on,
  className = "",
}: {
  on: boolean;
  className?: string;
}) {
  return (
    <svg
      className={`star ${on ? "star-on" : "star-off"} ${className}`}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <path className="star-back" d={STAR} transform="translate(0 3)" />
      <path className="star-face" d={STAR} />
      <path className="star-glint" d="M24 27 31 13l1 8-3 6z" />
    </svg>
  );
}
const SPARK =
  "m0-24 4 13 12-8-6 13 13 6-13 6 6 13-12-8-4 13-4-13-12 8 6-13-13-6 13-6-6-13 12 8z";
const Spark = ({ x = 0, y = 0, size = 1 }) => (
  <path
    className="landed-spark"
    d={SPARK}
    transform={`translate(${x} ${y}) scale(${size})`}
  />
);

function PadStrip() {
  return (
    <g>
      <rect x="2" y="23" width="57" height="38" rx="3" fill="#10131f" />
      <path d="M3 24h56M3 60h56" stroke="#46faff" strokeWidth="2" />
      <path
        d="m5 29 8 13-8 13m12-26 8 13-8 13m12-26 8 13-8 13m12-26 8 13-8 13"
        fill="none"
        stroke="#8afcff"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </g>
  );
}

/** One picture per trick. Blue does it, red gets it. */
const trickArt: Record<Trick, ReactNode> = {
  // Down from a height, onto a rival.
  dive: (
    <>
      <path className="trick-ground" d="M2 34h41v44H2z" />
      <path d="M30 34h13" stroke="#fff" strokeWidth="3" />
      <path className="trick-way" d="M20 22Q46-8 68 20" />
      <SideCar x={66} y={26} turn={28} />
      <SideCar x={90} y={64} rival />
      <Spark x={86} y={42} size={0.7} />
    </>
  ),
  // Over the arrows on the floor, into a rival.
  pad: (
    <>
      <PadStrip />
      <CarTop className="team-us" x={64} y={42} turn={90} size={0.79} />
      <CarTop className="team-them" x={101} y={42} size={0.72} />
      <Spark x={82} y={42} size={0.75} />
    </>
  ),
  // Off the springy post, into a rival.
  bounce: (
    <>
      <circle
        cx="24"
        cy="24"
        r="16"
        fill="#f94b99"
        stroke="#181022"
        strokeWidth="3"
      />
      <circle
        cx="24"
        cy="24"
        r="11"
        fill="#622eb0"
        stroke="#ffe04a"
        strokeWidth="2"
      />
      <circle cx="24" cy="24" r="5" fill="#fff3ad" />
      <path
        className="trick-ring"
        d="M2 24a22 22 0 0 0 22 22M24 2A22 22 0 0 1 46 24"
      />
      <path className="trick-way" d="M14 78 32 48 54 54" />
      <CarTop className="team-us" x={64} y={56} turn={100} size={0.8} />
      <CarTop className="team-them" x={104} y={50} size={0.7} />
      <Spark x={87} y={54} size={0.7} />
    </>
  ),
  // The rival ends up on a block.
  crash: (
    <>
      <path className="trick-block" d="m80 28 15-13 22 10v41l-16 11-21-10z" />
      <path className="trick-edge" d="m80 28 21 10 16-13m-16 13v38" />
      <CarTop className="team-us" x={22} y={46} turn={90} size={0.75} />
      <path className="trick-way" d="M44 26h14M42 66h16" />
      <CarTop className="team-them" x={66} y={44} turn={64} size={0.8} />
      <Spark x={85} y={34} size={0.8} />
    </>
  ),
  // Away from the red floor while it drops.
  flee: (
    <>
      <path className="trick-floor" d="M66 58h52v16H66z" />
      <g className="trick-drop">
        <path
          className="trick-red"
          d="m4 58 26-2-3 9 5 8-28 5zm34-2h22l-4 9 4 9-20 3 3-10z"
        />
      </g>
      <path className="trick-way" d="M8 34h26M2 20h22" />
      <SideCar x={76} y={36} turn={-6} />
    </>
  ),
};
export function TrickPicture({ trick }: { trick: Trick }) {
  return (
    <svg
      className={`goal-picture trick-${trick}`}
      viewBox="0 0 120 84"
      aria-hidden="true"
    >
      {trickArt[trick]}
    </svg>
  );
}
/** Three goals keep their picture everywhere. The fourth shows the trick of the stage. */
export function GoalPicture({ goal, trick }: { goal: Goal; trick: Trick }) {
  if (goal === "trick") return <TrickPicture trick={trick} />;
  return (
    <svg
      className={`goal-picture goal-${goal}`}
      viewBox="0 0 120 84"
      aria-hidden="true"
    >
      {goal === "win" && (
        <g transform="translate(24 4) scale(1.15)" className="goal-cup">
          {art.trophy}
        </g>
      )}
      {goal === "rear" && (
        <>
          <g className="goal-pop" transform="translate(37 17) scale(.8)">
            {art.burst}
          </g>
          <CarTop className="team-us" x={24} y={42} turn={90} size={0.85} />
          <CarTop className="team-them" x={91} y={42} turn={90} size={0.85} />
        </>
      )}
      {goal === "rolling" && (
        <>
          <path className="goal-road" d="M2 14h30M8 42h20M2 70h30" />
          <CarTop className="team-us" x={70} y={42} turn={90} size={1.05} />
          <g className="goal-heart" transform="translate(55 28) scale(.45)">
            {art.heart}
          </g>
        </>
      )}
    </svg>
  );
}
const goalWords = {
  win: { short: "Win", spoken: "Win the round" },
  rear: { short: "Back bump", spoken: "Bump a rival from behind" },
  rolling: { short: "Still rolling", spoken: "Still rolling at the end" },
};
export const wordsOf = (goal: Goal, trick: Trick) =>
  goal === "trick" ? trickWords[trick] : goalWords[goal];
