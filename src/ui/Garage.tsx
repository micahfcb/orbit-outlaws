import { vehicles, levelOf } from "../catalog.ts";
import { countStars, GOALS, STARS } from "../match/progress.ts";
import { totalStars, type Prefs } from "../prefs.ts";
import { ArenaArt } from "./ArenaArt.tsx";
import { CarTop, Icon, Star } from "./Icon.tsx";
import { Logo } from "./Logo.tsx";
import { usePref, useServices } from "./context.ts";
import { counted } from "./probe.ts";
import type { DialogName } from "./Dialogs.tsx";

const row = (n: number, team: string, x: number, step: number) =>
  Array.from({ length: n }, (_, i) => (
    <CarTop
      key={i}
      className={team}
      x={x + (i % 2) * step}
      y={13 + Math.floor(i / 2) * 24}
      turn={team === "team-us" ? 90 : -90}
      size={0.33}
    />
  ));

export function Garage({
  ready,
  onDialog,
}: {
  ready: boolean;
  onDialog: (name: DialogName) => void;
}) {
  counted("Garage");
  const { prefs, audio, voice, match } = useServices();
  const arena = usePref("arena"),
    teams = usePref("teams"),
    walls = usePref("walls"),
    vehicle = usePref("vehicle"),
    wins = usePref("wins"),
    streak = usePref("best"),
    stars = usePref("stars");
  const level = levelOf(arena),
    here = countStars(stars[arena] ?? 0);
  const choose = (patch: Partial<Prefs>, say?: string) => {
    audio.unlock();
    voice.unlock();
    audio.click();
    prefs.set(patch);
    if (say) voice.say(say);
  };
  const turnCar = (by: number) => {
    const next = (vehicle + by + 8) % 8;
    choose({ vehicle: next }, vehicles[next].name);
  };
  const open = (name: DialogName) => {
    audio.unlock();
    audio.click();
    onDialog(name);
  };
  return (
    <main className="garage screen">
      <header className="masthead">
        <span className="league">
          <span className="league-mark">
            M<span />
          </span>
          MOON LEAGUE
        </span>
        <span className="tally">
          <span aria-label={`${totalStars(prefs.get())} of 48 stars`}>
            <Star on />
            <strong>{totalStars(prefs.get())}</strong>
          </span>
          <span aria-label={`${wins} wins, best streak ${streak}`}>
            <Icon name="trophy" />
            <strong>{wins}</strong>
          </span>
        </span>
        <button
          className="icon-btn"
          aria-label="How to play"
          onClick={() => open("help")}
        >
          <Icon name="question" />
        </button>
        <button
          className="icon-btn"
          aria-label="Settings"
          onClick={() => open("settings")}
        >
          <Icon name="settings" />
        </button>
      </header>
      <div className="hero-copy">
        <Logo />
        <p className="tagline">
          Bump hard. <strong>Stay in orbit.</strong>
        </p>
      </div>
      <div className="car-chooser">
        <button
          className="car-arrow"
          aria-label="Previous car"
          onClick={() => turnCar(-1)}
        >
          <Icon name="play" />
        </button>
        <button
          className="car-arrow"
          aria-label="Next car"
          onClick={() => turnCar(1)}
        >
          <Icon name="play" />
        </button>
        <p className="car-name" aria-live="polite">
          <strong key={vehicle}>{vehicles[vehicle].name}</strong>
          <span aria-hidden="true">
            {vehicles.map((v, i) => (
              <i key={v.name} className={i === vehicle ? "on" : ""} />
            ))}
          </span>
        </p>
      </div>
      <footer className="launch-console">
        <div className="race-options">
          <button
            className="option option-arena"
            onClick={() => open("levels")}
            aria-label={`Arena: ${level.name}. Choose another`}
          >
            <ArenaArt level={level} />
            <span className="option-foot">
              <strong>{level.name}</strong>
              <span className="level-stars" aria-label={`${here} of 4 stars`}>
                {GOALS.map((goal) => (
                  <Star
                    key={goal}
                    on={((stars[arena] ?? 0) & STARS[goal]) > 0}
                  />
                ))}
              </span>
            </span>
          </button>
          <button
            className="option option-pair"
            onClick={() =>
              choose(
                { teams: !teams },
                teams ? "Everyone for themselves" : "Four against four",
              )
            }
            aria-label={`Lineup: ${teams ? "4 against 4" : "free for all"}. Switch`}
          >
            <span className={teams ? "on" : ""}>
              <svg viewBox="0 0 100 50" aria-hidden="true">
                {row(4, "team-us", 16, 21)}
                {row(4, "team-them", 63, 21)}
              </svg>
            </span>
            <span className={teams ? "" : "on"}>
              <svg viewBox="0 0 100 50" aria-hidden="true">
                <CarTop className="team-us" x={50} y={25} size={0.46} />
                {[0, 1, 2, 3, 4, 5, 6].map((i) => {
                  const a = (i / 7) * Math.PI * 2 + 0.45;
                  return (
                    <CarTop
                      key={i}
                      className="team-them"
                      x={50 + Math.sin(a) * 36}
                      y={25 - Math.cos(a) * 17}
                      turn={(a * 180) / Math.PI + 180}
                      size={0.27}
                    />
                  );
                })}
              </svg>
            </span>
          </button>
          <button
            className="option option-pair rules-option"
            onClick={() =>
              choose({ walls: !walls }, walls ? "Double Danger" : "Wreck It")
            }
            aria-label={`Rules: ${walls ? "Wreck It, with walls" : "Double Danger, open edges"}. Switch`}
          >
            <span className={walls ? "" : "on"}>
              <svg viewBox="0 0 100 50" aria-hidden="true">
                <path className="rule-floor" d="M2 20h58l-8 22H2z" />
                <path className="rule-edge" d="M60 20 52 42" />
                <CarTop
                  className="team-us"
                  x={28}
                  y={26}
                  turn={90}
                  size={0.42}
                />
                <CarTop
                  className="team-them"
                  x={80}
                  y={30}
                  turn={140}
                  size={0.42}
                />
                <path className="rule-fall" d="M70 6v10M80 2v10M90 6v10" />
              </svg>
            </span>
            <span className={walls ? "on" : ""}>
              <svg viewBox="0 0 100 50" aria-hidden="true">
                <path className="rule-floor" d="M8 8h84v34H8z" />
                <path className="rule-wall" d="M8 8h84v34H8z" />
                <CarTop
                  className="team-us"
                  x={32}
                  y={25}
                  turn={90}
                  size={0.42}
                />
                <CarTop
                  className="team-them"
                  x={66}
                  y={25}
                  turn={0}
                  size={0.42}
                />
              </svg>
            </span>
          </button>
        </div>
        <button
          id="play"
          className="btn-primary play-button"
          onClick={match.play}
          disabled={!ready}
        >
          <span>PLAY</span>
          <Icon name="play" />
        </button>
      </footer>
    </main>
  );
}
