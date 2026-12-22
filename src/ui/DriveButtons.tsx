import { useRef, type PointerEvent } from "react";
import { CHARGE_SECONDS, FUEL_SECONDS } from "../sim/rules.ts";
import type { Power } from "../sim/types.ts";
import { powerNames } from "../voice.ts";
import {
  holdPointer,
  useFrame,
  useHud,
  usePref,
  useServices,
  useSignal,
} from "./context.ts";
import { CarTop, Icon } from "./Icon.tsx";
import { counted } from "./probe.ts";
import { Thumb } from "./Thumb.tsx";

const pop = (el: Element | null, from: number, ms: number) =>
  el?.animate(
    [
      { transform: `scale(${from})` },
      { transform: "scale(.96)", offset: 0.6 },
      { transform: "scale(1)" },
    ],
    { duration: ms, easing: "cubic-bezier(.2,.8,.3,1)" },
  );

/** Why the power waits: health is already full, or no rival stands in front. */
function NotNow({ power }: { power: Power | null }) {
  return power === "repair" ? (
    <svg viewBox="0 0 120 96">
      <Icon name="heart" />
      <path className="not-now-tick" d="m40 46 14 14 27-29" />
    </svg>
  ) : (
    <svg viewBox="0 0 120 96">
      <path className="not-now-view" d="M60 68 18 8h84z" />
      <path
        className="not-now-nobody"
        d="M49 14h22q4 0 4 4v20q0 4-4 4H49q-4 0-4-4V18q0-4 4-4z"
      />
      <CarTop className="team-us" x={60} y={72} size={0.62} />
    </svg>
  );
}

export function DriveButtons() {
  counted("DriveButtons");
  const { match, audio } = useServices(),
    controls = match.controls,
    power = useHud("power"),
    fuelled = useHud("fuelled"),
    wrecked = useHud("wrecked"),
    cue = useHud("cue"),
    calm = usePref("reduced"),
    driving = useHud("screen") === "playing";
  const fuel = useRef<HTMLElement>(null),
    turbo = useRef<HTMLButtonElement>(null),
    slot = useRef<HTMLButtonElement>(null),
    later = useRef<HTMLSpanElement>(null),
    flash = useRef<HTMLSpanElement>(null),
    well = useRef<HTMLElement>(null),
    row = useRef<HTMLDivElement>(null),
    fills = useRef<(HTMLElement | null)[]>([]);
  const canBoost = fuelled && !wrecked;
  useFrame(() => {
    const game = match.round.current,
      me = game.cars[0],
      charge = (game.time % CHARGE_SECONDS) / CHARGE_SECONDS;
    for (let i = 0; i < 3; i++) {
      const el = fills.current[i];
      if (el)
        el.style.transform = `scaleY(${Math.max(0, Math.min(1, charge * 3 - i)).toFixed(3)})`;
    }
    if (well.current)
      well.current.style.transform = `scaleY(${charge.toFixed(3)})`;
    if (fuel.current)
      fuel.current.style.transform = `scaleX(${(me.fuel / FUEL_SECONDS).toFixed(3)})`;
    turbo.current?.classList.toggle("boosting", me.boosting);
    row.current?.classList.toggle("nearly", charge > 0.8 && me.fuel <= 0);
  });
  useSignal((s) => {
    if (s.kind === "notNow") {
      later.current?.animate(
        [
          {
            transform: calm ? "none" : "translateX(24px) scale(.6)",
            opacity: 0,
          },
          { transform: "none", opacity: 1, offset: 0.12 },
          { transform: "none", opacity: 1, offset: 0.85 },
          { transform: "none", opacity: 0 },
        ],
        { duration: 1500, easing: "ease-out" },
      );
      if (!calm)
        slot.current?.animate(
          [0, -9, 8, -6, 4, 0].map((x) => ({
            transform: `translateX(${x}px) rotate(${x / 3}deg)`,
          })),
          { duration: 380 },
        );
    }
    if (calm) return;
    if (s.kind === "square")
      pop(row.current?.children[s.index] ?? null, 1.5, 320);
    if (s.kind === "charge") {
      pop(row.current, 1.35, 420);
      pop(turbo.current, 1.16, 460);
      pop(slot.current, 1.16, 460);
      flash.current?.animate(
        [
          { transform: "scale(.4)", opacity: 0.95 },
          { transform: "scale(2.1)", opacity: 0 },
        ],
        { duration: 620, easing: "ease-out" },
      );
    }
    if (s.kind === "power") pop(slot.current, 1.22, 260);
  });
  const release = (e: PointerEvent<HTMLButtonElement>) => {
    controls.turboUp(e.pointerId, performance.now(), e.type !== "pointerup");
    e.currentTarget.classList.remove("down");
  };
  return (
    <div className="drive-buttons">
      <span ref={flash} className="charge-flash" />
      <div
        ref={row}
        className={`charge-squares ${canBoost ? "topped" : ""}`}
        aria-hidden="true"
      >
        {[0, 1, 2].map((i) => (
          <span key={i}>
            <i ref={(el) => void (fills.current[i] = el)} />
          </span>
        ))}
      </div>
      <div className="power-place">
        <span ref={later} className="not-now" aria-hidden="true">
          <NotNow power={power} />
        </span>
        <button
          ref={slot}
          className={`power-button ${power ? `ready power-${power}` : "empty"}`}
          aria-label={power ? `Use ${powerNames[power]}` : "Power slot, empty"}
          disabled={!power || !driving}
          onPointerDown={(e) => {
            e.preventDefault();
            audio.unlock();
            match.usePower();
          }}
          onClick={(e) => {
            if (e.detail === 0) match.usePower();
          }}
        >
          {power ? (
            <>
              <Icon name={power} />
              <span className="button-word">{powerNames[power]}</span>
            </>
          ) : (
            <span className="empty-slot" />
          )}
          {cue === "power" && <Thumb className="cue-press" />}
        </button>
      </div>
      <button
        ref={turbo}
        className={`turbo-button ${canBoost ? "ready" : ""} ${wrecked ? "broken" : ""}`}
        aria-label="Turbo. Tap for a burst, hold for sustained thrust. Keyboard space."
        disabled={!canBoost || !driving}
        onPointerDown={(e) => {
          e.preventDefault();
          audio.unlock();
          if (!controls.turboDown(e.pointerId, performance.now())) return;
          e.currentTarget.classList.add("down");
          holdPointer(e);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onClick={(e) => {
          if (e.detail === 0) controls.tapTurbo();
        }}
      >
        {!canBoost && !wrecked && (
          <span className="turbo-well">
            <i ref={well} />
          </span>
        )}
        <Icon name="rocket" />
        <span className="button-word">Turbo</span>
        {wrecked && <Icon name="close" className="broken-mark" />}
        {canBoost && (
          <span className="fuel-track">
            <i ref={fuel} />
          </span>
        )}
        {cue === "turbo" && <Thumb className="cue-press" />}
      </button>
    </div>
  );
}
