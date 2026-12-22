import { useEffect, useState, type CSSProperties } from "react";
import { GOALS, STARS, type Ending } from "../match/progress.ts";
import { CarTop, CarIcon, GoalPicture, Icon, Star, wordsOf } from "./Icon.tsx";
import { levelOf } from "../catalog.ts";
import { ArenaArt } from "./ArenaArt.tsx";
import { useHud, usePref, useServices } from "./context.ts";
import { counted } from "./probe.ts";

const cheer: Record<Ending, string> = {
  win: "You win!",
  loss: "Good fight!",
  draw: "It's a tie!",
};

function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 26 }, (_, i) => (
        <i
          key={i}
          style={
            {
              left: `${(i * 37) % 100}%`,
              "--drift": `${((i * 53) % 24) - 12}vw`,
              "--spin": `${360 + ((i * 97) % 540)}deg`,
              animationDelay: `${-((i * 0.41) % 3.4)}s`,
              animationDuration: `${2.6 + ((i * 7) % 5) * 0.32}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** The closing shot. The 3D scene plays, one word lands on top. */
export function Outro() {
  counted("Outro");
  const { match } = useServices(),
    result = useHud("result");
  if (!result) return null;
  return (
    <main
      className={`outro screen outro-${result.ending}`}
      onPointerDown={match.skipOutro}
    >
      {result.ending === "win" && <Confetti />}
      <h1>{cheer[result.ending]}</h1>
    </main>
  );
}

const FIRST_STAR = 350,
  STAR_GAP = 430;
export function Result() {
  counted("Result");
  const { match, audio, voice } = useServices(),
    result = useHud("result"),
    [shown, setShown] = useState(0);
  useEffect(() => {
    if (!result) return;
    const timers = GOALS.map((goal, i) =>
      setTimeout(
        () => {
          audio.star(i, (result.stars & STARS[goal]) > 0);
          setShown(i + 1);
        },
        FIRST_STAR + i * STAR_GAP,
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [result, audio]);
  if (!result) return null;
  const { ending, stars, fresh, stats, streak, sharper, trick } = result,
    win = ending === "win",
    next = levelOf(result.next);
  // The star to try for next beckons. The rear bump comes first: it wins rounds.
  const hope = (["rear", "trick", "rolling", "win"] as const).find(
    (goal) => !(stars & STARS[goal]),
  );
  return (
    <main className={`overlay-screen result-screen screen result-${ending}`}>
      {ending === "win" && <Confetti />}
      <div className={`result-panel ${ending === "win" ? "win" : ""}`}>
        <h1>{cheer[ending]}</h1>
        <div className="goal-row">
          {GOALS.map((goal, i) => {
            const on = (stars & STARS[goal]) > 0;
            return (
              <button
                key={goal}
                className={`goal ${shown > i ? "shown" : ""} ${on ? "earned" : ""} ${fresh & STARS[goal] ? "fresh" : ""} ${shown === GOALS.length && goal === hope ? "next" : ""}`}
                aria-label={`${wordsOf(goal, trick).spoken}: ${on ? "star earned" : "not yet"}`}
                onClick={() => voice.say(wordsOf(goal, trick).spoken)}
              >
                <span className="goal-star">
                  <Star on={false} />
                  {on && <Star on className="goal-star-won" />}
                </span>
                <GoalPicture goal={goal} trick={trick} />
                <small>{wordsOf(goal, trick).short}</small>
              </button>
            );
          })}
        </div>
        <div className="chips result-icon">
          {stats.hits > 0 && (
            <span className="chip" aria-label={`${stats.hits} hits`}>
              <Icon name="burst" />
              <strong>{stats.hits}</strong>
            </span>
          )}
          {stats.knockouts > 0 && (
            <span
              className="chip"
              aria-label={`${stats.knockouts} rivals knocked out`}
            >
              <CarIcon className="team-them" />
              <Icon name="close" className="chip-cross" />
              <strong>{stats.knockouts}</strong>
            </span>
          )}
          {streak > 1 && (
            <span
              className="chip chip-streak"
              aria-label={`${streak} wins in a row`}
            >
              <Icon name="flame" />
              <strong>{streak}</strong>
            </span>
          )}
          {sharper && (
            <span
              className="chip chip-sharper"
              aria-label="Rivals are getting sharper"
            >
              <CarIcon className="team-them" />
              <Icon name="fast" />
            </span>
          )}
        </div>
        <div className="result-actions">
          {win && (
            <button
              className="btn-primary next-stage"
              aria-label={`Next arena: ${next.name}`}
              onClick={match.playNext}
            >
              <span className="next-art">
                <ArenaArt level={next} />
              </span>
              <span>Next</span>
              <Icon name="play" />
            </button>
          )}
          {win ? (
            <button
              className="secondary"
              aria-label="Again"
              onClick={match.play}
            >
              <Icon name="again" />
            </button>
          ) : (
            <button className="btn-primary" onClick={match.play}>
              <span>Again</span>
              <Icon name="again" />
            </button>
          )}
          {!win && (
            <button
              className="secondary next-stage"
              aria-label={`Next arena: ${next.name}`}
              onClick={match.playNext}
            >
              <span className="next-art">
                <ArenaArt level={next} />
              </span>
              <Icon name="play" />
            </button>
          )}
          <button
            className="secondary"
            onClick={match.garage}
            aria-label="Back to garage"
          >
            <Icon name="home" />
          </button>
        </div>
      </div>
    </main>
  );
}

export function Paused() {
  counted("Paused");
  const { match, prefs, audio } = useServices(),
    sound = usePref("sound"),
    music = usePref("music");
  const flip = (key: "sound" | "music", on: boolean) => {
    prefs.set({ [key]: !on });
    audio.click();
  };
  return (
    <main className="overlay-screen screen">
      <div className="pause-panel">
        <h1>Paused</h1>
        <button className="btn-primary" onClick={match.resume}>
          <span>Go on</span>
          <Icon name="play" />
        </button>
        <div className="pause-row">
          <button
            className="secondary"
            onClick={match.garage}
            aria-label="Back to garage"
          >
            <Icon name="home" />
          </button>
          <button
            className={`secondary ${sound ? "" : "off"}`}
            aria-pressed={sound}
            aria-label="Sound"
            onClick={() => flip("sound", sound)}
          >
            <Icon name={sound ? "sound" : "mute"} />
          </button>
          <button
            className={`secondary ${music ? "" : "off"}`}
            aria-pressed={music}
            aria-label="Music"
            onClick={() => flip("music", music)}
          >
            <Icon name="music" />
            {!music && <Icon name="close" className="off-mark" />}
          </button>
        </div>
      </div>
    </main>
  );
}

export function Trouble({ message }: { message: string }) {
  return (
    <div className="overlay-screen trouble">
      <div className="pause-panel">
        <h1>Engine offline</h1>
        <p role="alert">{message}</p>
        <button className="btn-primary" onClick={() => location.reload()}>
          <span>Try again</span>
          <Icon name="again" />
        </button>
      </div>
    </div>
  );
}

export function RotateScreen() {
  return (
    <div className="rotate-screen">
      <svg viewBox="0 0 240 220" aria-hidden="true">
        <path
          className="rotate-arrow"
          d="M44 66A92 92 0 0 1 150 22m-18-14 20 14-16 18"
        />
        <path
          className="rotate-arrow"
          d="M196 154A92 92 0 0 1 90 198m18 14-20-14 16-18"
        />
        <g className="rotate-device">
          <rect x="52" y="62" width="136" height="96" rx="14" />
          <CarTop className="team-us" x={96} y={110} turn={90} size={0.9} />
          <CarTop className="team-them" x={150} y={110} turn={90} size={0.9} />
        </g>
      </svg>
      <h2>Turn me sideways!</h2>
    </div>
  );
}
