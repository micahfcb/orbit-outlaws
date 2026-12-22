import { useEffect, useRef, useState } from "react";
import type { Power } from "../sim/types.ts";
import { GHOST_SECONDS, MAGNET, SHIELD_SECONDS } from "../sim/rules.ts";
import { GoalPicture, CarIcon, CarTop, Icon } from "./Icon.tsx";
import { DriveButtons } from "./DriveButtons.tsx";
import { Impacts, SideCar } from "./Impacts.tsx";
import { Radar, radarMap } from "./Radar.tsx";
import { floorState } from "../game.ts";
import { USE_STAGES } from "../scene/contract.ts";
import { Wheel } from "./Wheel.tsx";
import {
  useFrame,
  useHud,
  usePref,
  useServices,
  useSignal,
} from "./context.ts";
import { counted } from "./probe.ts";

const POWER_SECONDS = {
  shield: SHIELD_SECONDS,
  ghost: GHOST_SECONDS,
  magnet: MAGNET.seconds,
};

function Health() {
  counted("Health");
  const bar = useRef<HTMLElement>(null),
    lag = useRef<HTMLElement>(null),
    box = useRef<HTMLDivElement>(null),
    shown = useRef(-1),
    calm = usePref("reduced"),
    wrecked = useHud("wrecked");
  useFrame((match) => {
    const hp = match.round.current.cars[0].hp;
    if (hp === shown.current) return;
    const drop = hp < shown.current;
    shown.current = hp;
    const x = `scaleX(${hp / 100})`;
    if (bar.current) bar.current.style.transform = x;
    if (lag.current) lag.current.style.transform = x;
    if (box.current)
      box.current.dataset.level = hp > 60 ? "good" : hp > 30 ? "mid" : "low";
    if (drop && !calm)
      box.current?.animate(
        [
          { transform: "translateX(-9px)" },
          { transform: "translateX(8px)" },
          { transform: "translateX(-4px)" },
          { transform: "none" },
        ],
        { duration: 260 },
      );
  });
  return (
    <div
      className={`health ${wrecked ? "is-wrecked" : ""}`}
      ref={box}
      role="img"
      aria-label="Car health"
    >
      <CarIcon className="team-us" />
      <Icon name={wrecked ? "close" : "heart"} />
      <span className="health-track">
        <b ref={lag} />
        <i ref={bar} />
      </span>
    </div>
  );
}

/** One little car per driver. A knocked-out car turns dark and gets a cross. */
export function Crew() {
  counted("Crew");
  const crew = useHud("crew"),
    teams = usePref("teams"),
    split = teams ? 4 : 1;
  const side = (from: number, to: number, team: string) => (
    <span className={`crew-side ${team}`}>
      {[...crew.slice(from, to)].map((state, i) => (
        <span
          key={i}
          className={`crew-car crew-${state === "o" ? "in" : state === "x" ? "wreck" : "out"}`}
        >
          <CarIcon />
          {state !== "o" && <Icon name="close" />}
        </span>
      ))}
    </span>
  );
  const working = (from: number, to: number) =>
    [...crew.slice(from, to)].filter((s) => s === "o").length;
  return (
    <div
      className={`crew ${teams ? "" : "crew-solo"}`}
      role="img"
      aria-label={`${working(0, split)} of your side working, ${working(split, 8)} rivals working`}
    >
      {side(0, split, "team-us")}
      <Icon name="bolt" className="crew-versus" />
      {side(split, 8, "team-them")}
    </div>
  );
}

/** Own running powers, with the time left as a shrinking bar. */
function ActivePowers() {
  counted("ActivePowers");
  const active = useHud("active"),
    names = active ? (active.split(" ") as Power[]) : [],
    bars = useRef<Partial<Record<Power, HTMLElement | null>>>({});
  useFrame((match) => {
    const me = match.round.current.cars[0];
    for (const name of ["shield", "ghost", "magnet"] as const) {
      const el = bars.current[name];
      if (el)
        el.style.transform = `scaleX(${Math.min(1, me[name] / POWER_SECONDS[name])})`;
    }
  });
  return (
    <div className="active-powers">
      {names.map((name) => (
        <span key={name} className={`active-power power-${name}`}>
          <Icon name={name} />
          <i>
            <b ref={(el) => void (bars.current[name] = el)} />
          </i>
        </span>
      ))}
    </div>
  );
}

function Hints() {
  counted("Hints");
  const cue = useHud("cue"),
    crumbling = useHud("crumbling"),
    card = useRef<HTMLDivElement>(null);
  // A reward uses the same place. It goes first, and the hint comes back after it.
  useSignal((s) => {
    if (s.kind === "knockout" || s.kind === "struckRival")
      card.current?.animate([{ opacity: 0 }, { opacity: 0 }], 1600);
  });
  if (crumbling)
    return (
      <div
        className="hint hint-crumble"
        role="status"
        aria-label="The floor is falling. Drive to the blue part."
      >
        {USE_STAGES ? (
          <FallingPart />
        ) : (
          <svg viewBox="0 0 200 110" aria-hidden="true">
            <ellipse
              className="crumble-gone"
              cx="100"
              cy="58"
              rx="94"
              ry="42"
            />
            <ellipse
              className="crumble-safe"
              cx="100"
              cy="58"
              rx="58"
              ry="25"
            />
            <path
              className="crumble-go"
              d="m22 50 24 8-24 8zm156 0-24 8 24 8zM92 12h16l-8 14zm0 92h16l-8-14z"
            />
            <CarTop className="team-us" x={100} y={58} size={0.62} />
          </svg>
        )}
      </div>
    );
  if (cue === "jump" || cue === "cover") return <StageHint cue={cue} />;
  if (cue !== "rear") return null;
  return (
    <div
      ref={card}
      className="hint hint-rear"
      role="status"
      aria-label="Bump a rival from behind"
    >
      <svg viewBox="0 0 240 100" aria-hidden="true">
        <g className="hint-rival">
          <CarTop className="team-them" x={186} y={50} turn={90} size={1.05} />
          {/* The same bullseye every rival wears on its rear. */}
          <circle className="hint-target" cx="147" cy="50" r="24" />
          <circle className="hint-target in" cx="147" cy="50" r="15" />
          <circle className="hint-target" cx="147" cy="50" r="7" />
        </g>
        <g className="hint-ram">
          <CarTop className="team-us" x={52} y={50} turn={90} size={1.05} />
        </g>
        <path
          className="hint-spark"
          d="m118 8 7 24 20-14-10 23 23 9-23 9 10 23-20-14-7 24-7-24-20 14 10-23-23-9 23-9-10-23 20 14z"
        />
      </svg>
    </div>
  );
}

/** The whole stage, with the part that falls next glowing red. */
function FallingPart() {
  const { match } = useServices(),
    base = useRef<HTMLCanvasElement>(null),
    red = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const game = match.round.current,
      m = radarMap(game, floorState(game).fallen);
    for (const [el, image] of [
      [base.current, m.map],
      [red.current, m.shaking],
    ] as const) {
      if (!el || !image) continue;
      el.width = image.width;
      el.height = image.height;
      el.getContext("2d")!.drawImage(image, 0, 0);
    }
  }, [match]);
  return (
    <span className="falling-part">
      <canvas ref={base} />
      <canvas ref={red} />
    </span>
  );
}
/** Two one-time pictures about the stage: fly off a ledge, hide behind a block. */
function StageHint({ cue }: { cue: "jump" | "cover" }) {
  return (
    <div
      className="hint hint-stage"
      role="status"
      aria-label={
        cue === "jump" ? "You can jump here" : "You can hide behind this"
      }
    >
      {cue === "jump" ? (
        <svg viewBox="0 0 240 100" aria-hidden="true">
          <path className="leap-step" d="M8 52h96v40H8z" />
          <path className="leap-step low" d="M104 84h128v8H104z" />
          <path className="leap-arc" d="M96 34c34-26 74-14 92 34" />
          <g className="hint-leap">
            <SideCar x={40} y={32} />
          </g>
        </svg>
      ) : (
        <svg viewBox="0 0 240 100" aria-hidden="true">
          <path className="cover-ray" d="M216 50H140" />
          <path className="cover-block" d="M108 14h30v72h-30z" />
          <path className="cover-top" d="M108 14h30v12h-30z" />
          <CarTop className="team-us" x={62} y={50} turn={90} size={0.95} />
          <CarTop className="team-them" x={204} y={50} turn={-90} size={0.95} />
        </svg>
      )}
    </div>
  );
}

function Countdown() {
  counted("Countdown");
  const count = useHud("count"),
    known = usePref("learned");
  return (
    <div className="countdown" aria-live="assertive">
      <strong key={count}>{count}</strong>
      {!known.includes("rear") && (
        <span className="countdown-goal">
          <GoalPicture goal="rear" />
        </span>
      )}
    </div>
  );
}

/** Out or wrecked: a fresh round is always one big press away. */
function PlayAgain() {
  counted("PlayAgain");
  const { match } = useServices(),
    fallen = useHud("fallen"),
    watching = useHud("watching"),
    fast = useHud("fast"),
    // Ignores a press that was already on its way when the button appeared.
    [born] = useState(() => performance.now());
  return (
    <div className={`again ${fallen ? "" : "again-small"}`}>
      {watching && (
        <span className="watching" aria-label="Watching a friend">
          <CarIcon className="team-us" />
          <Icon name={fast ? "fast" : "camera"} />
        </span>
      )}
      <button
        className="btn-primary again-button"
        aria-label="Play again"
        onClick={() => {
          if (performance.now() - born > 450) match.play();
        }}
      >
        <Icon name="again" />
        <span>Again</span>
      </button>
    </div>
  );
}

export function BattleHud() {
  counted("BattleHud");
  const { match } = useServices(),
    screen = useHud("screen"),
    fallen = useHud("fallen"),
    wrecked = useHud("wrecked"),
    go = useHud("go"),
    camera = usePref("camera");
  return (
    <main className={`battle screen ${fallen ? "is-out" : ""}`}>
      <Health />
      <Crew />
      <div className="battle-actions">
        <button
          className="icon-btn"
          aria-label={`Switch to ${camera === "chase" ? "driver seat" : "chase"} view`}
          onClick={match.changeCamera}
        >
          <Icon name="camera" />
        </button>
        <button className="icon-btn" aria-label="Pause" onClick={match.pause}>
          <Icon name="pause" />
        </button>
      </div>
      <Radar />
      <Hints />
      <Impacts />
      {screen === "countdown" && <Countdown />}
      {go && <strong className="go">GO!</strong>}
      {!fallen && (
        <>
          <ActivePowers />
          <Wheel />
          <DriveButtons />
        </>
      )}
      {(fallen || wrecked) && <PlayAgain key={String(fallen)} />}
    </main>
  );
}
