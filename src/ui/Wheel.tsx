import { useRef, type PointerEvent } from "react";
import { pointOnSurface, type Turn } from "../playSurface.ts";
import { holdPointer, useFrame, useHud, useServices } from "./context.ts";
import { counted } from "./probe.ts";
import { Icon } from "./Icon.tsx";
import { Thumb } from "./Thumb.tsx";

/** Follows the thumb at display rate. Drag anywhere once it is held. */
export function Wheel() {
  counted("Wheel");
  const { match } = useServices(),
    controls = match.controls,
    frozen = useHud("frozen"),
    cue = useHud("cue");
  const disc = useRef<SVGSVGElement>(null),
    ice = useRef<HTMLElement>(null),
    shown = useRef(0),
    drag = useRef<{ box: DOMRect; turn: Turn; width: number } | null>(null);
  useFrame(() => {
    // Held: exactly under the thumb. Released: eases home with the car.
    const to = controls.steering ? controls.target : controls.input.steer;
    if (Math.abs(to - shown.current) > 0.002 && disc.current) {
      shown.current = to;
      disc.current.style.transform = `rotate(${to * 82}deg)`;
    }
    if (ice.current)
      ice.current.style.transform = `scaleX(${Math.min(1, match.round.current.cars[0].freeze / 2.5)})`;
  });
  const value = (e: PointerEvent) => {
    if (!drag.current) return 0;
    const { box, turn, width } = drag.current;
    const point = pointOnSurface({ x: e.clientX, y: e.clientY }, box, turn);
    return (point.x - width / 2) / (width * 0.33);
  };
  const release = (e: PointerEvent) => controls.wheelUp(e.pointerId);
  return (
    <div className={`wheel-wrap ${frozen ? "is-frozen" : ""}`}>
      <button
        className="wheel"
        aria-label="Steering wheel. Drag left or right. Keyboard A and D or arrow keys."
        onPointerDown={(e) => {
          if (controls.steering) return;
          const wheel = e.currentTarget;
          const turn = Number(
            wheel.closest<HTMLElement>(".app")?.dataset.playTurn || 0,
          ) as Turn;
          const box = wheel.getBoundingClientRect();
          drag.current = { box, turn, width: turn ? box.height : box.width };
          if (controls.wheelDown(e.pointerId, value(e))) holdPointer(e);
        }}
        onPointerMove={(e) => controls.wheelMove(e.pointerId, value(e))}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <svg ref={disc} viewBox="0 0 200 200" aria-hidden="true">
          <circle className="wheel-drop" cx="100" cy="106" r="80" />
          <circle className="wheel-well" cx="100" cy="100" r="70" />
          <path className="wheel-spokes" d="M26 82 100 104l74-22M100 104v72" />
          <circle className="wheel-edge" cx="100" cy="100" r="80" />
          <circle className="wheel-ring" cx="100" cy="100" r="80" />
          <path
            className="wheel-grip"
            d="M22 82a80 80 0 0 0 9 58M178 82a80 80 0 0 1-9 58"
          />
          <path className="wheel-gloss" d="M44 48a76 76 0 0 1 32-20" />
          <path className="wheel-notch" d="M84 20h32" />
          <circle className="wheel-hub" cx="100" cy="102" r="27" />
          <path className="wheel-emblem" d="m86 113 14-26 14 26-14-7z" />
        </svg>
      </button>
      {frozen && (
        <span className="wheel-ice" role="status" aria-label="Frozen">
          <Icon name="freeze" />
          <i>
            <b ref={ice} />
          </i>
        </span>
      )}
      {cue === "steer" && (
        <span className="cue-steer" aria-label="Drag the wheel">
          <Thumb />
        </span>
      )}
    </div>
  );
}
