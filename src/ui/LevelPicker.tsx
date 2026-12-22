import type { CSSProperties } from "react";
import type { Arena } from "../sim/types.ts";
import { levels } from "../catalog.ts";
import type { StageTrait } from "../stageTraits.ts";
import { useStageCard } from "./stageCards.ts";
import { countStars, GOALS, STARS } from "../match/progress.ts";
import { trickOf, trickWords, type Trick } from "../match/tricks.ts";
import { ArenaArt } from "./ArenaArt.tsx";
import { Icon, Star, TrickPicture } from "./Icon.tsx";
import { usePref } from "./context.ts";

const traitWords: Record<StageTrait, string> = {
  pads: "speed pads",
  bumpers: "bouncy bumpers",
  jump: "ledges to jump from",
  cover: "things to hide behind",
  hill: "hills",
  slippery: "slippery",
  crumbles: "the floor falls away",
};
/** Signs that the picture of the trick already tells. */
const told: Record<Trick, StageTrait[]> = {
  dive: ["jump", "hill"],
  pad: ["pads"],
  bounce: ["bumpers"],
  crash: ["cover"],
  flee: ["crumbles"],
};
export function LevelPicker({
  onSelect,
}: {
  onSelect: (arena: Arena) => void;
}) {
  const selected = usePref("arena"),
    stars = usePref("stars"),
    walls = usePref("walls");
  return (
    <div className="level-grid">
      {levels.map((level) => (
        <Tile
          key={level.id}
          level={level}
          selected={selected === level.id}
          trick={trickOf(level.id, walls)}
          bits={stars[level.id] ?? 0}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
function Tile({
  level,
  selected,
  bits,
  trick,
  onSelect,
}: {
  level: Level;
  selected: boolean;
  bits: number;
  trick: Trick;
  onSelect: (arena: Arena) => void;
}) {
  const traits = useStageCard(level.id)?.traits ?? none,
    signs = traits.filter((t) => !told[trick].includes(t)).slice(0, 2);
  return (
    <button
      className={`level-tile ${selected ? "selected" : ""}`}
      onClick={() => onSelect(level.id)}
      aria-pressed={selected}
      aria-label={[
        level.name,
        ...traits.map((t) => traitWords[t]),
        `trick: ${trickWords[trick].spoken}`,
        `${countStars(bits)} of ${GOALS.length} stars`,
      ].join(", ")}
      style={{ "--level-color": level.color } as CSSProperties}
    >
      <ArenaArt level={level} />
      <span className="level-traits">
        <span className={`level-trick ${bits & STARS.trick ? "earned" : ""}`}>
          <TrickPicture trick={trick} />
        </span>
        {signs.map((t) => (
          <Icon key={t} name={t} />
        ))}
      </span>
      {selected && (
        <span className="level-here">
          <Icon name="tick" />
        </span>
      )}
      <span className="level-foot">
        <strong>{level.name}</strong>
        <span className="level-stars">
          {GOALS.map((goal) => (
            <Star key={goal} on={(bits & STARS[goal]) > 0} />
          ))}
        </span>
      </span>
    </button>
  );
}
type Level = (typeof levels)[number];
const none: StageTrait[] = [];
