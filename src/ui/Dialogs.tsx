import { useEffect, useRef, type ReactNode } from "react";
import type { Prefs } from "../prefs.ts";
import { arenaNames } from "../catalog.ts";
import { GOALS } from "../match/progress.ts";
import { trickOf } from "../match/tricks.ts";
import { buildId } from "../shell.js";
import {
  CarTop,
  GoalPicture,
  Icon,
  Star,
  wordsOf,
  type IconName,
} from "./Icon.tsx";
import { LevelPicker } from "./LevelPicker.tsx";
import { usePref, useServices } from "./context.ts";

export type DialogName = "settings" | "help" | "levels";
const titles: Record<DialogName, string> = {
  levels: "Pick an arena",
  help: "How to play",
  settings: "Settings",
};

function Toggle({
  name,
  label,
  icon,
  offIcon = icon,
}: {
  name: "sound" | "music" | "voice" | "reduced";
  label: string;
  icon: IconName;
  offIcon?: IconName;
}) {
  const { prefs, audio, voice } = useServices(),
    on = usePref(name);
  return (
    <button
      className="setting"
      role="switch"
      aria-checked={on}
      onClick={() => {
        prefs.set({ [name]: !on } as Partial<Prefs>);
        audio.unlock();
        audio.click();
        if (name === "voice" && !on) voice.say("Hello, driver");
      }}
    >
      <Icon name={on ? icon : offIcon} />
      <strong>{label}</strong>
      <span className="switch">
        <i />
      </span>
    </button>
  );
}
function Settings() {
  const { match, audio } = useServices(),
    camera = usePref("camera");
  return (
    <div className="settings">
      <Toggle name="sound" label="Sound" icon="sound" offIcon="mute" />
      <Toggle name="music" label="Music" icon="music" />
      <Toggle name="voice" label="Spoken names" icon="voice" />
      <Toggle name="reduced" label="Calm motion" icon="calm" />
      <button
        className="setting setting-view"
        onClick={() => {
          audio.unlock();
          audio.click();
          match.changeCamera();
        }}
        aria-label={`Driving view: ${camera === "chase" ? "behind the car" : "driver's seat"}. Switch`}
      >
        <Icon name="camera" />
        <strong>View</strong>
        <span className={camera === "chase" ? "on" : ""}>
          <svg viewBox="0 0 64 44" aria-hidden="true">
            <path className="rule-floor" d="m20 8-18 36h60L44 8z" />
            <CarTop className="team-us" x={32} y={28} size={0.38} />
          </svg>
        </span>
        <span className={camera === "cockpit" ? "on" : ""}>
          <svg viewBox="0 0 64 44" aria-hidden="true">
            <path className="rule-floor" d="m26 6-24 26h60L38 6z" />
            <path className="view-dash" d="M0 44q32-22 64 0z" />
            <circle className="view-wheel" cx="32" cy="42" r="11" />
          </svg>
        </span>
      </button>
      <p className="build-label" data-build-label>
        Build {buildId()}
      </p>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      {children}
      <strong>{title}</strong>
    </li>
  );
}
function Help() {
  const { voice } = useServices(),
    trick = trickOf(usePref("arena"), usePref("walls"));
  return (
    <div className="help">
      <ol className="help-cards">
        <Card title="Steer with the wheel">
          <svg viewBox="0 0 200 110" aria-hidden="true">
            <circle className="help-wheel" cx="100" cy="56" r="36" />
            <path className="help-wheel" d="m68 46 32 12 32-12M100 58v32" />
            <path
              className="help-arrow"
              d="M44 56H12m14-14L12 56l14 14M156 56h32m-14-14 14 14-14 14"
            />
          </svg>
        </Card>
        <Card title="Hit the back. Big bump!">
          <svg viewBox="0 0 200 110" aria-hidden="true">
            <CarTop className="team-us" x={48} y={55} turn={90} />
            <CarTop className="team-them" x={148} y={55} turn={90} />
            <g className="help-burst" transform="translate(66 23)">
              <path d="m32 2 7 15 14-9-3 16 13 3-11 10 8 14-16-1-2 14-11-10-11 9-1-15-16 1 8-13L1 25l14-2L12 7l14 9z" />
            </g>
          </svg>
        </Card>
        <Card title="3 squares: turbo and a power">
          <svg viewBox="0 0 200 110" aria-hidden="true">
            <path
              className="help-square"
              d="M12 38h30v34H12zm36 0h30v34H48zm36 0h30v34H84z"
            />
            <path className="help-arrow" d="M124 55h16m-8-9 10 9-10 9" />
            <g className="help-rocket" transform="translate(150 8) scale(.72)">
              <path d="M52 6c-14 0-24 7-31 18l-11 3-5 11 12 1 8 8 1 12 11-5 3-11C51 36 58 24 58 6z" />
            </g>
            <g className="help-shield" transform="translate(150 58) scale(.72)">
              <path d="M32 4 56 13c1 23-6 38-24 47C14 51 7 36 8 13z" />
            </g>
          </svg>
        </Card>
        <Card title="Stay on the floor">
          <svg viewBox="0 0 200 110" aria-hidden="true">
            <path className="rule-floor" d="M6 34h112l-16 52H6z" />
            <path className="rule-edge" d="M118 34 102 86" />
            <CarTop className="team-us" x={52} y={58} turn={90} size={0.9} />
            <CarTop
              className="team-them"
              x={158}
              y={70}
              turn={140}
              size={0.8}
            />
            <path className="rule-fall" d="M142 14v18M160 6v20M178 14v18" />
          </svg>
        </Card>
      </ol>
      <div className="help-goals">
        {GOALS.map((goal) => (
          <button
            key={goal}
            onClick={() => voice.say(wordsOf(goal, trick).spoken)}
            aria-label={wordsOf(goal, trick).spoken}
          >
            <Star on />
            <GoalPicture goal={goal} trick={trick} />
            <small>{wordsOf(goal, trick).short}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Dialogs({
  open,
  onClose,
}: {
  open: DialogName | null;
  onClose: () => void;
}) {
  const { prefs, audio, voice } = useServices(),
    modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) modal.current?.showModal();
    else modal.current?.close();
  }, [open]);
  const close = () => {
    modal.current?.close();
    onClose();
  };
  return (
    <dialog
      ref={modal}
      className="play-dialog"
      aria-labelledby="play-dialog-title"
      onClose={() => {
        if (!modal.current?.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {open && (
        <div className={`dialog-panel dialog-${open}`}>
          <div className="dialog-body">
            <header>
              <h2 id="play-dialog-title">{titles[open]}</h2>
              <button className="icon-btn" aria-label="Close" onClick={close}>
                <Icon name="close" />
              </button>
            </header>
            {open === "levels" && (
              <LevelPicker
                onSelect={(arena) => {
                  audio.click();
                  prefs.set({ arena });
                  voice.say(arenaNames[arena]);
                  close();
                }}
              />
            )}
            {open === "help" && <Help />}
            {open === "settings" && <Settings />}
          </div>
        </div>
      )}
    </dialog>
  );
}
