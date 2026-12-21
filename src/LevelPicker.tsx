import type { CSSProperties } from "react";
import type { Arena } from "./game.ts";
import { levels } from "./catalog.ts";
export function LevelPicker({
  selected,
  onSelect,
}: {
  selected: Arena;
  onSelect: (arena: Arena) => void;
}) {
  return (
    <div className="level-picker">
      <p className="level-intro">
        12 worlds. Every car. No unlocks.
        <span>Wreck It guards every edge.</span>
      </p>
      <div className="level-grid">
        {levels.map((level, index) => (
          <button
            className={`level-tile ${selected === level.id ? "selected" : ""}`}
            key={level.id}
            onClick={() => onSelect(level.id)}
            aria-pressed={selected === level.id}
            style={{ "--level-color": level.color } as CSSProperties}
          >
            <svg viewBox="0 0 180 84" aria-hidden="true">
              <path
                className="level-stars"
                d="M15 17h2m26-9h2m112 10h2M21 46h1m111-34h2M165 40h2"
              />
              <g className="level-scenery">
                {level.style === "spires" && (
                  <path d="m6 65 15-43 12 43m91 0 17-51 18 51m-54 0 10-27 11 27" />
                )}
                {level.style === "crystals" && (
                  <path d="m12 61-4-25 13-18 12 18-5 25m103 0-5-34 14-18 15 20-6 32m-27-3-5-17 9-15 9 15" />
                )}
                {level.style === "tiles" && (
                  <path d="m9 55 18-15 22 7-14 17zm111-18 22-8 22 19-17 15zM45 22l22-8 16 13-21 10z" />
                )}
                {level.style === "rays" && (
                  <>
                    <circle cx="90" cy="32" r="20" />
                    <path d="M90 3v8m0 42v10M59 32H47m86 0h-12M68 10l7 7m31 30 7 7M67 54l8-8m31-29 8-8" />
                  </>
                )}
                {level.style === "rocks" && (
                  <path d="m10 35 16-13 16 9-4 19-19 4zm125-18 20-7 12 16-12 17-22-5zM72 10l11-6 10 8-7 10-12-2z" />
                )}
                {level.style === "reactor" && (
                  <>
                    <path d="M14 62V24h18v38m116 0V24h18v38M10 19h26m108 0h26" />
                    <path d="m80 14 14-11-4 14h12L84 37l5-20z" />
                  </>
                )}
                {level.style === "speed" && (
                  <path d="m14 17 69 16M5 29l67 16m32-34 54 13m-37 9 54 13M37 10l16 4" />
                )}
                {level.style === "eclipse" && (
                  <>
                    <circle cx="90" cy="27" r="23" />
                    <circle className="eclipse-disc" cx="98" cy="20" r="22" />
                  </>
                )}
                {level.style === "core" && (
                  <path d="m90 2 8 19 23-9-14 18 24 9-26 3 8 18-23-12-22 12 7-18-25-3 24-9-14-18 22 9z" />
                )}
                {level.style === "snow" && (
                  <path d="M30 7v36M14 16l32 18M14 34l32-18M147 12v32m-14-24 28 16m-28 0 28-16M65 8l12 9-10 11m45-22-9 14 10 9" />
                )}
                {level.style === "fracture" && (
                  <path d="m12 14 19 9-8 20 24 5-7 20m121-56-19 16 10 15-28 3-10 23M85 4l13 15-16 14 9 13-11 25" />
                )}
              </g>
              <ellipse
                className="level-floor"
                cx="90"
                cy="60"
                rx="62"
                ry="17"
              />
              {level.hole ? (
                <ellipse
                  className="level-hole"
                  cx="90"
                  cy="59"
                  rx={level.id === "solar" ? 31 : 21}
                  ry="8"
                />
              ) : (
                <path
                  className="level-road"
                  d="m43 59 95 3M60 49l-5 20m39-24-1 30m35-25 7 19"
                />
              )}
              <path className="level-car" d="m109 53 14-1 5 7-3 5h-17l-2-5z" />
            </svg>
            <span>
              <strong>{level.name}</strong>
              <small>{level.hint}</small>
            </span>
            <b className="level-number">{String(index + 1).padStart(2, "0")}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
