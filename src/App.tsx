import { useEffect, useRef, useState } from "react";
import { AudioRig } from "./audio.ts";
import { createMatch } from "./match/match.ts";
import * as sim from "./game.ts";
import { browserPrefs, type Prefs } from "./prefs.ts";
import { createScene } from "./scene.ts";
import { USE_STAGES } from "./scene/contract.ts";
import { BattleHud } from "./ui/BattleHud.tsx";
import { Dialogs, type DialogName } from "./ui/Dialogs.tsx";
import { Garage } from "./ui/Garage.tsx";
import {
  Outro,
  Paused,
  Result,
  RotateScreen,
  Trouble,
} from "./ui/Overlays.tsx";
import { ServicesContext, useHud, type Services } from "./ui/context.ts";
import { renders } from "./ui/probe.ts";
import { Voice } from "./voice.ts";

const GAME_KEYS = new Set([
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
]);

function createServices(): Services {
  const prefs = browserPrefs(),
    audio = new AudioRig(),
    voice = new Voice();
  return {
    prefs,
    audio,
    voice,
    match: createMatch({
      sim,
      prefs,
      audio,
      voice,
      stageOf: (arena) => (USE_STAGES ? sim.getStage(arena) : null),
    }),
  };
}

export function App() {
  const [services] = useState(createServices);
  return (
    <ServicesContext value={services}>
      <Shell services={services} />
    </ServicesContext>
  );
}

function Shell({ services }: { services: Services }) {
  const { match, prefs, audio, voice } = services;
  const canvas = useRef<HTMLCanvasElement>(null);
  // Held in a hook, because the measuring probe looks for the live game in this component.
  useState(match.round);
  const [ready, setReady] = useState(false),
    [failure, setFailure] = useState(""),
    [dialog, setDialog] = useState<DialogName | null>(null);
  const screen = useHud("screen"),
    broken = useHud("error");

  // The 3D scene and the one frame loop.
  useEffect(() => {
    let scene: ReturnType<typeof createScene>;
    try {
      scene = createScene(canvas.current!);
    } catch (error) {
      console.error("Orbit Outlaws: 3D start failed", error);
      setFailure("Close other tabs, then try again.");
      return;
    }
    match.attach(scene);
    setReady(true);
    let raf = 0;
    const frame = (now: number) => {
      // Asked for first, so one bad frame can never stop the game.
      raf = requestAnimationFrame(frame);
      match.frame(now);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      match.attach(null);
      scene.dispose();
    };
  }, [match]);

  // Choices drive the sound, the voice and the garage preview.
  useEffect(() => {
    let last: Prefs | null = null,
      idle: ReturnType<typeof setTimeout> | undefined;
    const apply = () => {
      const p = prefs.get();
      audio.settings(p.sound, p.music);
      document.documentElement.classList.toggle("calm", p.reduced);
      voice.enabled = p.voice && p.sound;
      if (!voice.enabled) voice.stop();
      const newRound =
        !last ||
        last.arena !== p.arena ||
        last.teams !== p.teams ||
        last.walls !== p.walls ||
        last.vehicle !== p.vehicle;
      last = p;
      if (!newRound) return;
      match.refresh();
      clearTimeout(idle);
      idle = setTimeout(match.warmUp, 900);
    };
    apply();
    const stop = prefs.subscribe(apply);
    return () => {
      stop();
      clearTimeout(idle);
    };
  }, [match, prefs, audio, voice]);

  // Keyboard, focus, rotation and sound unlock.
  useEffect(() => {
    const unlock = () => {
      audio.unlock();
      voice.unlock();
    };
    const down = (e: KeyboardEvent) => {
      unlock();
      if (document.querySelector("dialog[open]")) return;
      const key = e.key.toLowerCase(),
        now = match.hud().screen;
      if (!GAME_KEYS.has(key)) return;
      if (now === "playing" || now === "countdown") e.preventDefault();
      match.controls.keyDown(key, performance.now());
      if (e.repeat) return;
      if (key === "escape" || key === "p")
        now === "paused" ? match.resume() : match.pause();
      if (key === "e") match.usePower();
      if (key === "c" && now !== "garage") match.changeCamera();
    };
    const up = (e: KeyboardEvent) =>
      match.controls.keyUp(e.key.toLowerCase(), performance.now());
    const visibility = () => {
      audio.setHidden(document.hidden);
      if (document.hidden) match.pause();
    };
    const portrait = matchMedia(
      "(orientation: portrait) and (max-width: 900px)",
    );
    const turned = () => {
      if (portrait.matches) match.pause();
    };
    document.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", match.pause);
    document.addEventListener("visibilitychange", visibility);
    portrait.addEventListener("change", turned);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", match.pause);
      document.removeEventListener("visibilitychange", visibility);
      portrait.removeEventListener("change", turned);
      audio.dispose();
    };
  }, [match, audio, voice]);

  // Keep the screen awake through a round, also after the browser drops the lock.
  const awake =
    screen === "playing" || screen === "countdown" || screen === "outro";
  useEffect(() => {
    if (!awake) return;
    let lock: WakeLockSentinel | undefined,
      over = false;
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock
        ?.request("screen")
        .then((v) => {
          if (over) void v.release();
          else lock = v;
        })
        .catch(() => {});
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, [awake]);

  // Hook for the measuring probe: dev builds, or ?probe on any build.
  useEffect(() => {
    if (
      !import.meta.env.DEV &&
      !new URLSearchParams(location.search).has("probe")
    )
      return;
    (window as unknown as Record<string, unknown>).__orbit = {
      game: () => match.round.current,
      screen: () => match.hud().screen,
      hud: () => match.hud(),
      play(choices?: Partial<Prefs>) {
        if (choices) prefs.set(choices);
        match.play();
      },
      prefs,
      match,
      renders,
      voices: () => audio.voices,
    };
  }, [match, prefs, audio]);

  const message = failure || broken;
  return (
    <>
      <canvas
        ref={canvas}
        className="world"
        aria-label="Orbit Outlaws 3D arena"
      />
      {screen === "garage" && (
        <Garage ready={ready && !message} onDialog={setDialog} />
      )}
      {(screen === "countdown" || screen === "playing") && <BattleHud />}
      {screen === "paused" && <Paused />}
      {screen === "outro" && <Outro />}
      {screen === "result" && <Result />}
      {!ready && !message && (
        <div className="loading" role="status" aria-label="Loading">
          <span className="loading-orbit" />
        </div>
      )}
      {message && <Trouble message={message} />}
      <Dialogs open={dialog} onClose={() => setDialog(null)} />
      <RotateScreen />
    </>
  );
}
