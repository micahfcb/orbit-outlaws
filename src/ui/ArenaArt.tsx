import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { USE_STAGES } from "../scene/contract.ts";
import { useStageCard } from "./stageCards.ts";
import type { levels } from "../catalog.ts";

type Level = (typeof levels)[number];
/** Skyline shapes, mirrored on both sides of the arena. */
const skyline: Record<string, ReactNode> = {
  spires: (
    <>
      <path d="M-4 92 14 26l13 30 10-18 20 54z" />
      <path className="art-vein" d="M14 40 9 66l12 8-4 14m18-34-5 14 8 8" />
    </>
  ),
  crystals: (
    <>
      <path d="M-4 92-2 50 10 22l13 26 1 14 11-18 11 20-4 28z" />
      <path
        className="art-shine"
        d="M10 24v62l-9 4 1-38zM35 46v42l-9 3 1-32z"
      />
    </>
  ),
  tiles: (
    <>
      <path d="M-4 92V36h20v14h14v18h20v24z" />
      <path className="art-vein" d="M-4 46h20M16 60h14M30 78h20" />
    </>
  ),
  rays: (
    <path d="M-6 92C6 78 2 44 20 28c-4 18 8 20 6 36 8-8 8-16 16-22-2 16 10 30 10 50z" />
  ),
  rocks: (
    <>
      <path d="m-4 58 12-16 20 2 8 18-12 16-22-2z" />
      <path d="m36 34 9-7 11 5 1 11-10 7-11-5z" />
      <path className="art-shade" d="m8 60 8-4 8 6-6 8zm36-24 6 2-2 5-5-1z" />
    </>
  ),
  reactor: (
    <>
      <path d="M0 92 6 34h20l6 58zm36 0V52h16v40z" />
      <path className="art-vein" d="M5 46h22M3 62h27M36 64h16" />
    </>
  ),
  speed: (
    <path
      className="art-lane"
      d="M-6 34 62 52M-6 50l60 14M-6 66l46 10M-6 18l74 22"
    />
  ),
  eclipse: (
    <>
      <path d="M-4 92V60Q14 6 40 60v32H30V64Q15 32 8 64v28z" />
      <path className="art-vein" d="M8 88V64q7-32 22 0v24" />
    </>
  ),
  core: (
    <>
      <path d="M-4 92 8 20l8 34 10-10 22 48z" />
      <path className="art-vein" d="M8 34v50M26 54v34" />
    </>
  ),
  snow: (
    <>
      <path d="M-4 92 14 34l14 26 8-12 18 44z" />
      <path
        className="art-shine"
        d="m14 34 9 17-8 4-8-2zm22 14 6 14-6 1-6-4z"
      />
    </>
  ),
  fracture: (
    <>
      <path d="m-4 92 4-44 14-12 6 20 14-16 4 26 14 26z" />
      <path className="art-vein" d="m4 88 8-24-6-10m22 34-4-20 8-8" />
    </>
  ),
};

/** The real shape of the stage in front of its own sky. It fades in once it is painted. */
function StagePicture({ level }: { level: Level }) {
  const card = useStageCard(level.id),
    el = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const to = el.current,
      from = card?.picture;
    if (!to || !from) return;
    to.width = from.width;
    to.height = from.height;
    to.getContext("2d")!.drawImage(from, 0, 0);
  }, [card]);
  return (
    <canvas
      ref={el}
      className={`stage-picture ${card ? "painted" : ""}`}
      aria-hidden="true"
    />
  );
}
export function ArenaArt({ level }: { level: Level }) {
  if (!USE_STAGES) return <Backdrop level={level} />;
  return (
    <>
      <Backdrop level={level} bare />
      <StagePicture level={level} />
    </>
  );
}

/** A picture of the arena: its own sky, planet, skyline, floor and danger. */
function Backdrop({ level, bare = false }: { level: Level; bare?: boolean }) {
  const id = `art-${level.id}`,
    crumbles = level.traits.includes("crumbles"),
    slippery = level.traits.includes("slippery"),
    fast = level.traits.includes("fast");
  const skylineArt = skyline[level.style];
  return (
    <svg
      className={`arena-art ${bare ? "arena-bare" : ""}`}
      viewBox="0 0 220 132"
      preserveAspectRatio="xMidYMid slice"
      style={{ "--art": level.color, "--floor": level.floor } as CSSProperties}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-sky`} x2="0" y2="1">
          <stop stopColor={level.sky[0]} />
          <stop offset=".72" stopColor={level.sky[1]} />
        </linearGradient>
        <radialGradient id={`${id}-planet`} cx=".32" cy=".28">
          <stop stopColor="#fff" stopOpacity=".95" />
          <stop offset=".3" stopColor={level.color} />
          <stop offset="1" stopColor={level.sky[0]} />
        </radialGradient>
        <radialGradient id={`${id}-pit`}>
          <stop stopColor="#fff" />
          <stop offset=".45" stopColor={level.color} />
          <stop offset="1" stopColor={level.sky[0]} />
        </radialGradient>
        <linearGradient id={`${id}-floor`} x2="0" y2="1">
          <stop stopColor="#fff" stopOpacity=".32" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".04" />
          <stop offset="1" stopOpacity=".34" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id}-sky)`} d="M0 0h220v132H0z" />
      <path
        className="art-stars"
        d="M22 14h.1M52 30h.1M84 10h.1M64 48h.1M200 60h.1M186 12h.1M206 30h.1M116 18h.1M40 8h.1"
      />
      {level.style === "eclipse" ? (
        <>
          <circle cx="146" cy="32" r="25" fill={level.color} />
          <circle cx="146" cy="32" r="21" fill={level.sky[0]} />
        </>
      ) : level.style === "rays" || level.style === "core" ? (
        <>
          <circle cx="146" cy="34" r="34" fill={level.color} opacity=".25" />
          <circle cx="146" cy="34" r="22" fill={`url(#${id}-pit)`} />
        </>
      ) : (
        <>
          <circle cx="146" cy="32" r="21" fill={`url(#${id}-planet)`} />
          <ellipse
            className="art-ring"
            cx="146"
            cy="32"
            rx="36"
            ry="8"
            transform="rotate(-18 146 32)"
          />
        </>
      )}
      <g className="art-skyline">
        {skylineArt}
        <g transform="translate(220 0) scale(-1 1)">{skylineArt}</g>
      </g>
      {!bare && (
        <>
          <ellipse className="art-slab" cx="110" cy="99" rx="92" ry="27" />
          <ellipse className="art-floor" cx="110" cy="91" rx="92" ry="27" />
          <ellipse
            cx="110"
            cy="91"
            rx="92"
            ry="27"
            fill={`url(#${id}-floor)`}
          />
          {crumbles && (
            <ellipse className="art-crumble" cx="110" cy="91" rx="82" ry="23" />
          )}
          {fast && (
            <path
              className="art-lane"
              d="M30 86q80-24 160 0M44 100q66 20 132 0M66 82q44-11 88 0"
            />
          )}
          {slippery && (
            <path
              className="art-shine"
              d="M44 84q20-12 46-14l-22 12zm84 24q24-2 40-12l-12 14z"
            />
          )}
          <ellipse className="art-rim" cx="110" cy="91" rx="92" ry="27" />
          {level.hole && (
            <>
              <ellipse
                cx="110"
                cy="91"
                rx={level.id === "solar" ? 42 : 32}
                ry="10"
                fill={`url(#${id}-pit)`}
              />
              <ellipse
                className="art-lip"
                cx="110"
                cy="91"
                rx={level.id === "solar" ? 42 : 32}
                ry="10"
              />
            </>
          )}
          <Racer x={level.hole ? 52 : 82} color="#46faff" />
          <Racer x={level.hole ? 168 : 138} color="#ff466e" flip />
        </>
      )}
    </svg>
  );
}
function Racer({
  x,
  color,
  flip,
}: {
  x: number;
  color: string;
  flip?: boolean;
}) {
  return (
    <g transform={`translate(${x} 88) scale(${flip ? -1 : 1} 1)`}>
      <ellipse cx="0" cy="8" rx="17" ry="4" opacity=".4" />
      <path
        d="M-15 0q0-6 7-6h3q3-6 8-6 6 0 8 6l5 1q3 1 3 6v4h-34z"
        fill={color}
        stroke="#070921"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M-3-6q3-4 6-4 4 0 5 4z" fill="#070921" />
      <circle cx="-8" cy="5" r="4.5" fill="#070921" />
      <circle cx="10" cy="5" r="4.5" fill="#070921" />
      <circle cx="-8" cy="5" r="1.7" fill="#fff" />
      <circle cx="10" cy="5" r="1.7" fill="#fff" />
      <path d="m-16-2-10 2 10 3z" fill="#ffda37" />
    </g>
  );
}
