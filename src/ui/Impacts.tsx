import { useRef } from "react";
import type { Signal } from "../match/match.ts";
import { usePref, useServices, useSignal } from "./context.ts";
import { CarTop, Icon, Star } from "./Icon.tsx";
import { counted } from "./probe.ts";

type Struck = Extract<Signal, { kind: "struck" }>["how"];
const WEDGE: Record<Struck, { size: number; ms: number }> = {
  rear: { size: 1.18, ms: 1150 },
  side: { size: 1, ms: 950 },
  block: { size: 1, ms: 800 },
  bump: { size: 1, ms: 420 },
};

/** Calm motion: appear, stay, leave. */
const fade = (transform: string): Keyframe[] => [
  { transform, opacity: 0 },
  { transform, opacity: 1, offset: 0.12 },
  { transform, opacity: 1, offset: 0.75 },
  { transform, opacity: 0 },
];
const CHEVRON = "M-82-152 0-98 82-152V-108L0-52-82-108Z";

/**
 * Pictures of contact, drawn around the child's car where they already look.
 * A wedge points at whoever hit them. A burst above the car shows what they hit.
 */
export function Impacts() {
  counted("Impacts");
  const { match } = useServices(),
    camera = usePref("camera"),
    calm = usePref("reduced");
  const wedges = useRef<(HTMLDivElement | null)[]>([]),
    next = useRef(0),
    landed = useRef<HTMLDivElement>(null),
    out = useRef<HTMLDivElement>(null);
  const burst = (el: HTMLElement | null, ms: number, size: number, delay = 0) =>
    el?.animate(
      calm
        ? fade(`scale(${size}) rotate(-5deg)`)
        : [
            { transform: "scale(.3) rotate(-14deg)", opacity: 0 },
            {
              transform: `scale(${size * 1.25}) rotate(-5deg)`,
              opacity: 1,
              offset: 0.16,
            },
            {
              transform: `scale(${size}) rotate(-5deg)`,
              opacity: 1,
              offset: 0.3,
            },
            {
              transform: `scale(${size}) rotate(-5deg)`,
              opacity: 1,
              offset: 0.76,
            },
            { transform: `scale(${size * 0.9}) translateY(-30px)`, opacity: 0 },
          ],
      { duration: ms, delay, easing: "ease-out", fill: "backwards" },
    );
  useSignal((s) => {
    if (s.kind === "struck") {
      if (match.round.current.cars[0].fallen) return;
      const el = wedges.current[next.current];
      next.current = (next.current + 1) % 3;
      if (!el) return;
      const { size, ms } = WEDGE[s.how],
        turn = `rotate(${s.angle}rad)`;
      el.dataset.how = s.how;
      el.animate(
        calm
          ? fade(`${turn} scale(${size})`)
          : [
              { transform: `${turn} scale(${size * 1.4})`, opacity: 0 },
              { transform: `${turn} scale(${size})`, opacity: 1, offset: 0.14 },
              {
                transform: `${turn} scale(${size * 1.05})`,
                opacity: 1,
                offset: 0.62,
              },
              { transform: `${turn} scale(${size})`, opacity: 0 },
            ],
        { duration: ms, easing: "ease-out" },
      );
    }
    if (s.kind === "struckRival" && landed.current) {
      landed.current.dataset.how = s.how;
      landed.current.dataset.star = String(s.firstRear);
      burst(
        landed.current,
        s.firstRear ? 1500 : 950,
        s.how === "rear" ? 1 : 0.72,
      );
    }
    if (s.kind === "knockout") burst(out.current, 1300, 1, 260);
  });
  return (
    <div className={`impacts impacts-${camera}`} aria-hidden="true">
      <div className="compass">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="wedge"
            ref={(el) => void (wedges.current[i] = el)}
          >
            <svg viewBox="-200 -200 400 400">
              <path
                className="wedge-back"
                d="M-62-196 0-152 62-196V-160L0-114-62-160Z"
              />
              <path className="wedge-edge" d={CHEVRON} />
              <path className="wedge-face" d={CHEVRON} />
            </svg>
          </div>
        ))}
      </div>
      <div className="landed" ref={landed}>
        <Icon name="burst" className="landed-burst" />
        <svg className="landed-rear" viewBox="0 0 150 84">
          <CarTop className="team-us" x={36} y={42} turn={90} />
          <CarTop className="team-them" x={112} y={42} turn={90} />
          <path
            className="landed-spark"
            d="m74 14 4 16 13-9-7 15 14 6-14 6 7 15-13-9-4 16-4-16-13 9 7-15-14-6 14-6-7-15 13 9z"
          />
        </svg>
        <svg className="landed-side" viewBox="0 0 150 100">
          <CarTop className="team-us" x={42} y={52} turn={90} />
          <CarTop className="team-them" x={108} y={50} />
          <path
            className="landed-spark"
            d="m82 26 4 14 12-8-6 13 12 6-12 5 6 13-12-8-4 14-4-14-12 8 6-13-12-5 12-6-6-13 12 8z"
          />
        </svg>
        <Star on className="landed-star" />
      </div>
      <div className="knocked" ref={out}>
        <Icon name="burst" className="landed-burst" />
        <svg viewBox="-40 -44 80 88">
          <CarTop className="team-them" turn={-24} />
          <path className="knocked-mark" d="m-26-26 52 52m0-52-52 52" />
        </svg>
      </div>
    </div>
  );
}
