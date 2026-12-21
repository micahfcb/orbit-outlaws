import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createGame, step } from "./game.ts";
import type { Arena, Game, Input, Power } from "./game.ts";
import { createScene } from "./scene.ts";
import { AudioRig } from "./audio.ts";
import { Radar } from "./Radar.tsx";
import { hitPanel, watchedCar } from "./radar.ts";
import { buildId } from "./shell.js";
import { createStore } from "./store.js";
import { levels, vehicles, arenaNames } from "./catalog.ts";
import { LevelPicker } from "./LevelPicker.tsx";

type Screen = "garage" | "countdown" | "playing" | "paused" | "result";
type Prefs = {
  arena: Arena;
  teams: boolean;
  walls: boolean;
  camera: "chase" | "cockpit";
  sound: boolean;
  music: boolean;
  vehicle: number;
  reduced: boolean;
  wins: number;
  streak: number;
  best: number;
};
const defaults: Prefs = {
  arena: "lava",
  teams: true,
  walls: false,
  camera: "chase",
  sound: true,
  music: true,
  vehicle: 0,
  reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  wins: 0,
  streak: 0,
  best: 0,
};
const store = createStore(defaults, {
  validate: (s: Prefs) => ({
    ...defaults,
    ...s,
    arena: levels.some((l) => l.id === s.arena) ? s.arena : "lava",
    vehicle:
      Number.isInteger(s.vehicle) && s.vehicle >= 0 && s.vehicle < 8
        ? s.vehicle
        : 0,
    music: typeof s.music === "boolean" ? s.music : true,
    camera: s.camera === "cockpit" ? "cockpit" : "chase",
    wins: Math.max(0, Number(s.wins) || 0),
    streak: Math.max(0, Number(s.streak) || 0),
    best: Math.max(0, Number(s.best) || 0),
  }),
});
const powerNames: Record<Power, string> = {
  shield: "Shield",
  magnet: "Magnet",
  shockwave: "Shockwave",
  freeze: "Freeze",
  repair: "Repair",
  ghost: "Ghost",
};

export function Icon({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) {
  const paths: Record<string, React.ReactNode> = {
    play: <path d="m10 6 18 10-18 10z" fill="currentColor" stroke="none" />,
    bolt: (
      <path
        d="M19 2 6 18h9l-2 12 14-18h-9z"
        fill="currentColor"
        stroke="none"
      />
    ),
    settings: (
      <>
        <path
          d="m13 3-1 5-4 2-5-1-2 5 4 3v4l-3 4 4 4 5-2 4 2 1 4h6l1-5 4-2 4 1 2-6-4-3v-4l2-3-4-5-5 2-3-2-1-4z"
          transform="translate(0 -1) scale(.94)"
        />
        <circle cx="16" cy="16" r="5" />
      </>
    ),
    sound: (
      <>
        <path d="M4 12h6l8-7v22l-8-7H4z" />
        <path d="M23 10q6 6 0 12m3-16q10 10 0 20" />
      </>
    ),
    mute: (
      <>
        <path d="M4 12h6l8-7v22l-8-7H4z" />
        <path d="m23 12 7 8m0-8-7 8" />
      </>
    ),
    pause: <path d="M10 7v18M22 7v18" strokeWidth="6" />,
    camera: (
      <>
        <path d="M3 10h7l3-5h8l3 5h5v17H3z" />
        <circle cx="16" cy="18" r="5" />
      </>
    ),
    close: <path d="m7 7 18 18M7 25 25 7" />,
    trophy: (
      <>
        <path d="M9 4h14v9q0 9-7 9t-7-9zM9 7H3v5q0 6 8 6M23 7h6v5q0 6-8 6M16 22v6m-7 1h14" />
      </>
    ),
    shield: <path d="m16 3 12 5-2 12-10 9L6 20 4 8zM10 15l4 4 8-8" />,
    magnet: (
      <>
        <path d="M6 5v13a10 10 0 0 0 20 0V5h-7v13a3 3 0 0 1-6 0V5zM6 11h7m6 0h7" />
      </>
    ),
    shockwave: (
      <>
        <path d="m17 7-7 11h6l-1 8 9-13h-7z" />
        <path d="M5 8q-6 8 0 16M27 8q6 8 0 16" />
      </>
    ),
    freeze: (
      <>
        <path d="M16 2v28M4 9l24 14M4 23 28 9M11 5l5 5 5-5M11 27l5-5 5 5M4 14l7-1-2-7M23 26l-2-7 7-1M4 18l7 1-2 7M23 6l-2 7 7 1" />
      </>
    ),
    repair: <path d="M11 3h10v8h8v10h-8v8H11v-8H3V11h8z" />,
    ghost: (
      <>
        <path d="M5 28V14a11 11 0 0 1 22 0v14l-6-4-5 4-5-4z" />
        <path d="M12 12v5m8-5v5" strokeWidth="3" />
      </>
    ),
    aim: (
      <>
        <circle cx="16" cy="16" r="9" />
        <path d="M16 1v9m0 12v9M1 16h9m12 0h9" />
      </>
    ),
  };
  return (
    <svg
      className={`icon ${className}`}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.bolt}
    </svg>
  );
}
function Logo() {
  return (
    <div className="wordmark" role="img" aria-label="Orbit Outlaws">
      <span className="orbit-word">
        ORBIT
        <svg viewBox="0 0 420 105" aria-hidden="true">
          <ellipse
            cx="111"
            cy="49"
            rx="110"
            ry="24"
            transform="rotate(-22 111 49)"
          />
        </svg>
      </span>
      <span className="outlaws-word">OUTLAWS</span>
      <span className="logo-streak" />
    </div>
  );
}
export function App() {
  const [prefs, setPrefs] = useState<Prefs>(() => store.load());
  const pref = useRef(prefs);
  pref.current = prefs;
  const [screen, setScreen] = useState<Screen>("garage"),
    screenRef = useRef<Screen>("garage");
  const [dialog, setDialog] = useState<"settings" | "help" | "levels" | null>(
      null,
    ),
    modal = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [count, setCount] = useState(3);
  const [, redraw] = useState(0);
  const [turboPressed, setTurboPressed] = useState(false),
    [powerPressed, setPowerPressed] = useState(false);
  const powerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [initialGame] = useState(() => createGame(prefs));
  const [audioRig] = useState(() => new AudioRig());
  const canvas = useRef<HTMLCanvasElement>(null),
    game = useRef<Game>(initialGame),
    audio = useRef(audioRig);
  const personalHits = useRef(0);
  const [hitFeedback, setHitFeedback] = useState<{
    label: string;
    damage: number;
    target: number;
    until: number;
  } | null>(null);
  const [incomingHit, setIncomingHit] = useState<{
    panel: string;
    damage: number;
    angle: number;
    until: number;
  } | null>(null);
  const feedbackClock = useRef(0);
  const input = useRef<Input>({
    steer: 0,
    turbo: false,
    tap: false,
    power: false,
  });
  const keys = useRef(new Set<string>()),
    wheelPointer = useRef<number | null>(null),
    turboPointer = useRef<number | null>(null),
    turboStart = useRef(0),
    steer = useRef(0);
  const countdown = useRef(3),
    [notice, setNotice] = useState(""),
    noticeUntil = useRef(0);
  const switchScreen = (s: Screen) => {
    screenRef.current = s;
    setScreen(s);
  };
  const save = (next: Partial<Prefs>) => {
    audio.current.unlock();
    audio.current.click();
    setPrefs((old) => {
      const value = { ...old, ...next };
      store.save(value);
      return value;
    });
  };
  const clearControls = () => {
    setTurboPressed(false);
    setPowerPressed(false);
    keys.current.clear();
    steer.current = 0;
    wheelPointer.current = null;
    turboPointer.current = null;
    input.current = { steer: 0, turbo: false, tap: false, power: false };
  };
  const pause = () => {
    if (screenRef.current === "playing" || screenRef.current === "countdown") {
      clearControls();
      switchScreen("paused");
    }
  };
  const play = () => {
    audio.current.unlock();
    audio.current.click();
    game.current = createGame(pref.current);
    personalHits.current = 0;
    setHitFeedback(null);
    setIncomingHit(null);
    feedbackClock.current = 0;
    clearControls();
    countdown.current = 3;
    setCount(3);
    setNotice("");
    audio.current.countdown(false);
    switchScreen("countdown");
  };
  const garage = () => {
    clearControls();
    game.current = createGame(pref.current);
    switchScreen("garage");
  };
  const usePower = () => {
    if (screenRef.current !== "playing" || !game.current.cars[0].power) return;
    audio.current.unlock();
    input.current.power = true;
    setPowerPressed(true);
    clearTimeout(powerTimer.current);
    powerTimer.current = setTimeout(() => setPowerPressed(false), 220);
  };
  const changeCamera = () =>
    save({ camera: pref.current.camera === "chase" ? "cockpit" : "chase" });
  useEffect(() => {
    audio.current.enabled = prefs.sound;
    audio.current.musicEnabled = prefs.music;
    audio.current.syncMusic();
  }, [prefs.sound, prefs.music]);
  useEffect(() => {
    audio.current.musicPaused = screen === "paused";
    audio.current.syncMusic();
  }, [screen]);
  useEffect(() => {
    const unlock = () => audio.current.unlock();
    const visibility = () => {
      audio.current.hidden = document.hidden;
      audio.current.syncMusic();
    };
    document.addEventListener("pointerdown", unlock, { passive: true });
    document.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", visibility);
      audio.current.dispose();
    };
  }, []);
  useEffect(() => {
    if (screen === "garage") game.current = createGame(prefs);
  }, [prefs.arena, prefs.teams, prefs.walls, prefs.vehicle]);
  useEffect(() => {
    if (dialog) modal.current?.showModal();
    else modal.current?.close();
  }, [dialog]);
  useEffect(() => {
    if (!canvas.current) return;
    let scene: ReturnType<typeof createScene>;
    try {
      scene = createScene(canvas.current);
      setReady(true);
    } catch {
      setError(
        "Your browser could not start the 3D engine. Close other tabs, then try again.",
      );
      return;
    }
    let raf = 0,
      last = performance.now(),
      accumulator = 0,
      uiTime = 0,
      lastCount = 3;
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const s = screenRef.current,
        g = game.current,
        frameEvents = [] as Game["events"];
      const active = s === "playing";
      if (active) feedbackClock.current += dt;
      const target =
        keys.current.has("arrowright") || keys.current.has("d")
          ? 1
          : keys.current.has("arrowleft") || keys.current.has("a")
            ? -1
            : steer.current;
      input.current.steer +=
        (target - input.current.steer) *
        Math.min(
          1,
          dt * (wheelPointer.current === null && target === 0 ? 9 : 20),
        );
      input.current.turbo =
        keys.current.has(" ") ||
        keys.current.has("shift") ||
        (turboPointer.current !== null && now - turboStart.current > 160);
      if (s === "countdown") {
        countdown.current -= dt;
        const next = Math.ceil(countdown.current);
        if (next !== lastCount && next > 0) {
          lastCount = next;
          setCount(next);
          audio.current.countdown(false);
        }
        if (countdown.current <= 0) {
          audio.current.countdown(true);
          switchScreen("playing");
          setNotice("GO!");
          noticeUntil.current = now + 900;
          lastCount = 3;
        }
      }
      if (active) {
        accumulator += dt;
        while (accumulator >= 1 / 60) {
          step(g, input.current);
          input.current.tap = false;
          input.current.power = false;
          accumulator -= 1 / 60;
          frameEvents.push(...g.events);
          if (g.winner !== null) {
            const win = g.winner === g.cars[0].team,
              p = pref.current;
            const streak = win ? p.streak + 1 : 0,
              next = {
                ...p,
                wins: p.wins + Number(win),
                streak,
                best: Math.max(p.best, streak),
              };
            store.save(next);
            setPrefs(next);
            audio.current.result(win);
            clearControls();
            switchScreen("result");
            accumulator = 0;
            break;
          }
        }
      } else accumulator = 0;
      for (const e of frameEvents) {
        if (e.kind === "hit" && e.damage && e.damage > 0) {
          if (e.sourceId === 0) {
            personalHits.current++;
            setHitFeedback({
              label: `${hitPanel(e.damage)} HIT!`,
              damage: e.damage,
              target: e.id,
              until: feedbackClock.current + 1.5,
            });
          }
          if (e.id === 0) {
            const source =
              e.sourceId === undefined ? undefined : g.cars[e.sourceId];
            setIncomingHit({
              panel: hitPanel(e.damage),
              damage: e.damage,
              angle: source
                ? Math.atan2(
                    source.x - g.cars[0].x,
                    -(source.z - g.cars[0].z),
                  ) - g.cars[0].a
                : 0,
              until: feedbackClock.current + 1.6,
            });
          }
        }
        if (
          e.id === 0 &&
          ["charge", "wreck", "fall", "power"].includes(e.kind)
        ) {
          setNotice(
            e.kind === "charge"
              ? g.cars[0].hp > 0
                ? "TURBO + POWER READY"
                : "UTILITY POWER READY"
              : e.kind === "wreck"
                ? "WRECKED • KEEP HELPING!"
                : e.kind === "fall"
                  ? "OUT OF ORBIT • SPECTATING"
                  : `${e.power ? powerNames[e.power].toUpperCase() : "POWER"} ACTIVE`,
          );
          noticeUntil.current = now + 2300;
        }
      }
      if (noticeUntil.current && now > noticeUntil.current) {
        setNotice("");
        noticeUntil.current = 0;
      }
      audio.current.events(frameEvents);
      audio.current.update(g.cars[0], active, input.current.steer);
      const focus = watchedCar(g).id;
      scene.render(
        g,
        s === "garage" ? "menu" : pref.current.camera,
        focus,
        frameEvents,
        s === "paused" || s === "result" ? 0 : dt,
        pref.current.reduced,
      );
      uiTime += dt;
      if ((active || s === "countdown") && uiTime > 0.065) {
        redraw((n) => n + 1);
        uiTime = 0;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onBlur = () => pause();
    const onVisibility = () => {
      if (document.hidden) pause();
    };
    const portrait = matchMedia(
      "(orientation: portrait) and (max-width: 900px)",
    );
    const onOrientation = () => {
      if (portrait.matches) pause();
    };
    const down = (e: KeyboardEvent) => {
      if (modal.current?.open) return;
      const k = e.key.toLowerCase();
      if (
        [
          "arrowleft",
          "arrowright",
          " ",
          "shift",
          "a",
          "d",
          "e",
          "c",
          "escape",
          "p",
        ].includes(k)
      ) {
        if (
          screenRef.current === "playing" ||
          screenRef.current === "countdown"
        )
          e.preventDefault();
        if (!e.repeat && (k === "escape" || k === "p")) {
          if (screenRef.current === "paused")
            switchScreen(countdown.current > 0 ? "countdown" : "playing");
          else pause();
        }
        if (!e.repeat && k === "e") usePower();
        if (!e.repeat && k === "c" && screenRef.current !== "garage")
          changeCamera();
        keys.current.add(k);
        if ((k === " " || k === "shift") && screenRef.current === "playing")
          setTurboPressed(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase());
      if (
        !keys.current.has(" ") &&
        !keys.current.has("shift") &&
        turboPointer.current === null
      )
        setTurboPressed(false);
    };
    portrait.addEventListener("change", onOrientation);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(powerTimer.current);
      portrait.removeEventListener("change", onOrientation);
      scene.dispose();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  useEffect(() => {
    let lock: WakeLockSentinel | undefined,
      canceled = false;
    if (screen === "playing" || screen === "countdown")
      void navigator.wakeLock
        ?.request("screen")
        .then((v) => {
          if (canceled) void v.release();
          else lock = v;
        })
        .catch(() => {});
    return () => {
      canceled = true;
      void lock?.release();
    };
  }, [screen]);
  const wheelMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (wheelPointer.current === e.pointerId) {
      const r = e.currentTarget.getBoundingClientRect();
      steer.current = Math.max(
        -1,
        Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width * 0.35)),
      );
    }
  };
  const wheelRelease = (e: ReactPointerEvent) => {
    if (wheelPointer.current === e.pointerId) {
      wheelPointer.current = null;
      steer.current = 0;
    }
  };
  const turboRelease = (e: ReactPointerEvent) => {
    if (turboPointer.current === e.pointerId) {
      if (
        e.type === "pointerup" &&
        performance.now() - turboStart.current < 160
      )
        input.current.tap = true;
      turboPointer.current = null;
      input.current.turbo = false;
      setTurboPressed(false);
    }
  };
  const g = game.current,
    car = g.cars[0],
    playing = screen === "playing" || screen === "countdown",
    blue = g.cars.filter((c) => c.team === 0 && c.hp > 0 && !c.fallen).length,
    red = g.cars.filter((c) => c.team !== 0 && c.hp > 0 && !c.fallen).length;
  const won = g.winner === car.team,
    charge = (g.time % 14) / 14;
  return (
    <>
      <canvas
        ref={canvas}
        className="world"
        aria-label="Orbit Outlaws 3D vehicle combat arena"
      />
      {screen === "garage" && (
        <main className="garage screen">
          <header className="masthead">
            <span className="league">
              <span className="league-mark">
                M<span />
              </span>
              MOON LEAGUE<span className="season">ORBITAL BUMPER SERIES</span>
            </span>
            <button
              className="icon-btn"
              aria-label="Settings"
              onClick={() => setDialog("settings")}
            >
              <Icon name="settings" />
            </button>
          </header>
          <div className="hero-copy">
            <p className="hero-tag">
              <span /> EIGHT CARS. ONE LAST STANDING.
            </p>
            <Logo />
            <p className="tagline">
              Bump hard.
              <br />
              <strong>Stay in orbit.</strong>
            </p>
          </div>
          <div className="car-label car-chooser">
            <button
              className="car-arrow"
              aria-label="Previous car"
              onClick={() => save({ vehicle: (prefs.vehicle + 7) % 8 })}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m15 5-7 7 7 7" />
              </svg>
            </button>
            <button
              className="car-name"
              aria-label="Next car"
              onClick={() => save({ vehicle: (prefs.vehicle + 1) % 8 })}
            >
              <span>
                {vehicles[prefs.vehicle].name.toUpperCase()}{" "}
                <small>{String(prefs.vehicle + 1).padStart(2, "0")} / 08</small>
              </span>
              <p>{vehicles[prefs.vehicle].hint.toUpperCase()}</p>
              <em>ALL CARS · EQUAL PERFORMANCE</em>
            </button>
            <button
              className="car-arrow"
              aria-label="Next car"
              onClick={() => save({ vehicle: (prefs.vehicle + 1) % 8 })}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m9 5 7 7-7 7" />
              </svg>
            </button>
          </div>
          <div className="victory-count">
            <Icon name="trophy" />
            <strong>{prefs.wins}</strong>
            <span>
              VICTORIES<small>BEST STREAK {prefs.best}</small>
            </span>
          </div>
          <footer className="launch-console actionbar">
            <div className="race-options">
              <button
                className={`option arena-${prefs.arena}`}
                onClick={() => setDialog("levels")}
              >
                <span className="arena-glyph" />
                <span>
                  <small>ARENA</small>
                  <strong>{arenaNames[prefs.arena]}</strong>
                </span>
                <b>⌄</b>
              </button>
              <button
                className="option"
                onClick={() => save({ teams: !prefs.teams })}
              >
                <span className="team-glyph">
                  <i />
                  <i />
                  <i />
                </span>
                <span>
                  <small>LINEUP</small>
                  <strong>{prefs.teams ? "4 vs 4" : "Free-for-all"}</strong>
                </span>
                <b>⌄</b>
              </button>
              <button
                className="option rules-option"
                onClick={() => save({ walls: !prefs.walls })}
              >
                <Icon name={prefs.walls ? "shield" : "aim"} />
                <span>
                  <small>RULES</small>
                  <strong>{prefs.walls ? "Wreck It" : "Double Danger"}</strong>
                </span>
                <b>⌄</b>
              </button>
            </div>
            <button
              id="play"
              className="btn-primary play-button"
              onClick={play}
              disabled={!ready || !!error}
            >
              <span>PLAY</span>
              <Icon name="play" />
            </button>
            <button className="how-button" onClick={() => setDialog("help")}>
              HOW TO PLAY <span>?</span>
            </button>
          </footer>
        </main>
      )}
      {playing && (
        <main className="battle screen">
          <header className="battle-top">
            <div className="health">
              <span>
                {vehicles[prefs.vehicle].name.toUpperCase()}{" "}
                <b>{`${car.hp}%`}</b>
              </span>
              <div className="health-track">
                <i style={{ width: `${car.hp}%` }} />
              </div>
            </div>
            <div className="score-bug">
              <span className="blue-score">
                {blue}
                <small>{prefs.teams ? "YOUR CREW" : "YOU"}</small>
              </span>
              <b>VS</b>
              <span className="red-score">
                {red}
                <small>{prefs.teams ? "RIVAL CREW" : "RIVALS"}</small>
              </span>
            </div>
            <div className="battle-actions">
              <button
                className="icon-btn"
                aria-label={`Switch to ${prefs.camera === "chase" ? "driver seat" : "chase"} view`}
                onClick={changeCamera}
              >
                <Icon name="camera" />
              </button>
              <button className="icon-btn" aria-label="Pause" onClick={pause}>
                <Icon name="pause" />
              </button>
            </div>
          </header>
          <div className="charge-display">
            <div className="charge-squares">
              {[0, 1, 2].map((i) => (
                <span key={i}>
                  <i
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, charge * 3 - i))})`,
                    }}
                  />
                </span>
              ))}
            </div>
            <small>NEXT CHARGE {Math.ceil(14 - (g.time % 14))}s</small>
          </div>
          <Radar
            game={g}
            hitTarget={
              hitFeedback && feedbackClock.current < hitFeedback.until
                ? hitFeedback.target
                : null
            }
          />
          {!car.fallen && (car.hp <= 0 || car.freeze > 0) && (
            <div
              className={`driver-status ${car.freeze > 0 ? "frozen" : "wrecked"}`}
              role="status"
            >
              <strong>
                {car.freeze > 0
                  ? `FROZEN · ${car.freeze.toFixed(1)}s`
                  : "ENGINE WRECKED"}
              </strong>
              <span>
                {car.freeze > 0
                  ? "Steering returns when the ice breaks"
                  : "Keep steering. Bump to help your crew."}
              </span>
            </div>
          )}
          {hitFeedback && feedbackClock.current < hitFeedback.until && (
            <div className="combat-feedback" role="status">
              <span>{hitFeedback.label}</span>
              <strong>{hitFeedback.damage}</strong>
              <small>
                YOUR HIT · RIVAL{" "}
                {String(hitFeedback.target + 1).padStart(2, "0")}
              </small>
            </div>
          )}
          {incomingHit &&
            feedbackClock.current < incomingHit.until &&
            !car.fallen && (
              <div className="incoming-feedback">
                <svg
                  viewBox="0 0 32 32"
                  aria-hidden="true"
                  style={{ transform: `rotate(${incomingHit.angle}rad)` }}
                >
                  <path d="m16 3 8 13h-5v13h-6V16H8z" />
                </svg>
                <span>
                  {incomingHit.panel} DAMAGE{" "}
                  <strong>−{incomingHit.damage}</strong>
                </span>
              </div>
            )}
          {screen === "countdown" && (
            <div className="countdown" aria-live="assertive">
              <strong key={count}>{count}</strong>
              <span>RAM SIDES · 25 / REAR · 40</span>
            </div>
          )}
          {notice &&
            car.hp > 0 &&
            !car.fallen &&
            car.freeze <= 0 &&
            !(hitFeedback && feedbackClock.current < hitFeedback.until) &&
            !(car.hp <= 0 && notice.startsWith("WRECKED")) &&
            !(car.fallen && notice.includes("SPECTATING")) && (
              <div
                className={`match-notice ${notice === "GO!" ? "go" : ""}`}
                role="status"
              >
                {notice}
              </div>
            )}
          {car.fallen ? (
            <div className="spectator">
              <div className="spectator-copy">
                <strong>OUT OF ORBIT · SPECTATING</strong>
                <span>
                  Following driver{" "}
                  {String(watchedCar(g).id + 1).padStart(2, "0")} · Keep
                  watching, or restart everyone.
                </span>
              </div>
              <button className="spectator-restart" onClick={play}>
                New round
                <Icon name="play" />
              </button>
            </div>
          ) : (
            <>
              <div className="wheel-wrap">
                <button
                  className="wheel"
                  aria-label="Steering wheel. Drag left or right. Keyboard A and D or arrow keys."
                  onPointerDown={(e) => {
                    if (wheelPointer.current !== null) return;
                    wheelPointer.current = e.pointerId;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    wheelMove(e);
                  }}
                  onPointerMove={wheelMove}
                  onPointerUp={wheelRelease}
                  onPointerCancel={wheelRelease}
                  onLostPointerCapture={wheelRelease}
                >
                  <svg
                    viewBox="0 0 160 160"
                    style={{
                      transform: `rotate(${input.current.steer * 65}deg)`,
                    }}
                  >
                    <circle className="wheel-ring" cx="80" cy="80" r="64" />
                    <path
                      className="wheel-spokes"
                      d="m22 54 58 26 58-26M80 80v62"
                    />
                    <path className="wheel-notch" d="M65 16h30" />
                    <circle className="wheel-center" cx="80" cy="80" r="23" />
                    <path
                      className="wheel-emblem"
                      d="m69 88 11-19 11 19-11-5z"
                    />
                  </svg>
                </button>
                <span>
                  STEER <small>A / D</small>
                </span>
              </div>
              <div className="drive-buttons">
                <button
                  className={`power-button ${car.power ? "ready" : ""} ${powerPressed ? "power-pressed" : ""}`}
                  aria-label={car.power ? `Use ${car.power}` : "Power charging"}
                  disabled={!car.power || screen === "countdown"}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    usePower();
                  }}
                  onClick={(e) => {
                    if (e.detail === 0) usePower();
                  }}
                >
                  <Icon name={car.power || "shield"} />
                  <span>
                    {car.power ? powerNames[car.power] : "Charging"}
                    <small>POWER · E</small>
                  </span>
                </button>
                <button
                  className={`turbo-button ${car.boosting ? "boosting" : ""} ${turboPressed ? "turbo-pressed" : ""}`}
                  aria-label="Turbo. Tap for a burst, hold for sustained thrust. Keyboard space."
                  disabled={
                    car.hp <= 0 || car.fuel <= 0 || screen === "countdown"
                  }
                  onPointerDown={(e) => {
                    if (turboPointer.current !== null) return;
                    e.preventDefault();
                    audio.current.unlock();
                    setTurboPressed(true);
                    turboPointer.current = e.pointerId;
                    turboStart.current = performance.now();
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerUp={turboRelease}
                  onPointerCancel={turboRelease}
                  onLostPointerCapture={turboRelease}
                  onClick={(e) => {
                    if (e.detail === 0) input.current.tap = true;
                  }}
                >
                  <Icon name="bolt" />
                  <span>
                    TURBO
                    <small>
                      {car.hp <= 0 ? (
                        "NO TURBO"
                      ) : car.fuel > 0 ? (
                        <>
                          {car.fuel.toFixed(1)}s · HOLD
                          <span className="keyboard-hint"> SPACE</span>
                        </>
                      ) : (
                        "CHARGING"
                      )}
                    </small>
                  </span>
                  <span className="fuel-track">
                    <i style={{ width: `${car.fuel * 5}%` }} />
                  </span>
                </button>
              </div>
            </>
          )}
          {!car.fallen && (
            <div className="battle-caption">
              {arenaNames[prefs.arena]} <span>/</span>{" "}
              {prefs.walls ? "WRECK IT" : "DOUBLE DANGER"}
            </div>
          )}
        </main>
      )}
      {screen === "paused" && (
        <main className="overlay-screen screen">
          <div className="result-panel">
            <span className="panel-kicker">TAKE A BREATHER</span>
            <h1>PAUSED</h1>
            <p>Your orbit can wait.</p>
            <button
              className="btn-primary"
              onClick={() => {
                clearControls();
                audio.current.unlock();
                switchScreen(countdown.current > 0 ? "countdown" : "playing");
              }}
            >
              RESUME <Icon name="play" />
            </button>
            <button className="secondary" onClick={garage}>
              Back to garage
            </button>
            <button
              className="text-button"
              onClick={() => save({ sound: !prefs.sound })}
            >
              <Icon name={prefs.sound ? "sound" : "mute"} /> Sound{" "}
              {prefs.sound ? "on" : "off"}
            </button>
          </div>
        </main>
      )}
      {screen === "result" && (
        <main className="overlay-screen screen">
          <div className={`result-panel ${won ? "win" : ""}`}>
            <span className="panel-kicker">
              {prefs.teams
                ? "MOON LEAGUE • CREW BATTLE"
                : "MOON LEAGUE • FREE-FOR-ALL"}
            </span>
            <Icon name={won ? "trophy" : "aim"} className="result-icon" />
            <h1>
              {g.winner === -1 ? "DRAW!" : won ? "VICTORY!" : "WIPED OUT!"}
            </h1>
            <p>
              {g.winner === -1
                ? "Nobody kept an engine running."
                : won
                  ? "Last crew running. Orbit belongs to you."
                  : "New round. Fresh engine. Settle the score."}
            </p>
            <div className="round-stats">
              <span>
                <strong>{Math.floor(g.time)}s</strong>ROUND TIME
              </span>
              <span>
                <strong>{personalHits.current}</strong>
                YOUR HITS
              </span>
              <span>
                <strong>{prefs.streak}</strong>WIN STREAK
              </span>
            </div>
            <button className="btn-primary" onClick={play}>
              REMATCH <Icon name="play" />
            </button>
            <button className="secondary" onClick={garage}>
              Back to garage
            </button>
          </div>
        </main>
      )}
      {!ready && !error && (
        <div className="loading">
          <span className="loading-orbit" />
          FIRING UP THE TURBINES…
        </div>
      )}
      {error && (
        <div className="overlay-screen">
          <div className="result-panel">
            <h1>ENGINE OFFLINE</h1>
            <p role="alert">{error}</p>
            <button className="btn-primary" onClick={() => location.reload()}>
              Try again
            </button>
          </div>
        </div>
      )}
      <dialog
        ref={modal}
        className={dialog === "levels" ? "levels-dialog" : ""}
        onCancel={() => setDialog(null)}
        onClose={() => setDialog(null)}
      >
        <header>
          <h2>
            {dialog === "levels"
              ? "CHOOSE YOUR ORBIT"
              : dialog === "help"
                ? "DRIVER BRIEFING"
                : "PIT SETTINGS"}
          </h2>
          <button
            className="icon-btn"
            aria-label="Close"
            onClick={() => setDialog(null)}
          >
            <Icon name="close" />
          </button>
        </header>
        {dialog === "levels" ? (
          <LevelPicker
            selected={prefs.arena}
            onSelect={(arena) => {
              save({ arena });
              setDialog(null);
            }}
          />
        ) : dialog === "help" ? (
          <div className="briefing">
            <p className="briefing-lead">
              Keep the last working car on your side.
            </p>
            <div className="briefing-row">
              <span className="briefing-num">01</span>
              <p>
                <strong>Drive. Bump. Survive.</strong>You move forward
                automatically. Drag the wheel or use A / D. Ram your armored
                front into a rival’s side for 25 damage or rear for 40. Head-on
                hits and grazes deal no damage.
              </p>
            </div>
            <div className="briefing-row">
              <Icon name="bolt" />
              <p>
                <strong>Free fuel. Every 14 seconds.</strong>Three squares
                charge on a timer. Get 20 seconds of turbo and one power. Tap
                turbo to burst. Hold to keep boosting.
              </p>
            </div>
            <div className="briefing-row">
              <Icon name="shield" />
              <p>
                <strong>Make your power count.</strong>Shield, magnet,
                shockwave, freeze, repair or ghost. Use E or the power button.
                Unused powers stay yours.
              </p>
            </div>
            <div className="briefing-row">
              <Icon name="aim" />
              <p>
                <strong>Wrecked? Keep helping.</strong>Zero health means a
                slower car with normal steering. No turbo or repair. Falling
                ends your round. Teammates never take friendly damage.
              </p>
            </div>
            <p className="key-guide">
              SPACE Turbo <span>·</span> E Power <span>·</span> C Camera{" "}
              <span>·</span> ESC Pause
            </p>
          </div>
        ) : (
          <div className="settings">
            <button
              className="setting-row"
              onClick={() => save({ sound: !prefs.sound })}
            >
              <Icon name={prefs.sound ? "sound" : "mute"} />
              <span>
                All sound<small>Music, engines & arcade effects</small>
              </span>
              <b>{prefs.sound ? "ON" : "OFF"}</b>
            </button>
            <button
              className="setting-row"
              onClick={() => save({ music: !prefs.music })}
            >
              <Icon name="sound" />
              <span>
                Music<small>Original synthwave · 112 BPM</small>
              </span>
              <b>{prefs.music ? "ON" : "OFF"}</b>
            </button>
            <button
              className="setting-row"
              onClick={() => save({ reduced: !prefs.reduced })}
            >
              <span>
                Reduced motion<small>Calmer camera & effects</small>
              </span>
              <b>{prefs.reduced ? "ON" : "OFF"}</b>
            </button>
            <button className="setting-row" onClick={changeCamera}>
              <Icon name="camera" />
              <span>
                Driving view<small>Also switch during a round</small>
              </span>
              <b>{prefs.camera === "chase" ? "CHASE" : "DRIVER"}</b>
            </button>
            <p className="storage-note">
              Choices and victories are saved on this device.
              <br />
              No account. No upgrades. Just bumping.
            </p>
            <p className="build-label" data-build-label>
              Build {buildId()}
            </p>
          </div>
        )}
      </dialog>
      <div className="rotate-screen">
        <svg viewBox="0 0 240 180" aria-hidden="true">
          <rect x="46" y="44" width="148" height="88" rx="16" />
          <path d="M34 80q-25-46 30-58m-2-9 7 10-12 5M204 96q25 46-30 58m2 9-7-10 12-5" />
          <circle cx="62" cy="88" r="4" />
          <path
            className="rotate-car"
            d="m100 70 39-5 13 24-7 17h-44L88 93zM110 69l-4 17 28-3-6-16M99 105v8m43-8v8"
          />
        </svg>
        <h2>WIDE OPEN SPACE.</h2>
        <p>
          Turn your device sideways
          <br />
          to get behind the wheel.
        </p>
        <span>ORBIT OUTLAWS</span>
      </div>
    </>
  );
}
