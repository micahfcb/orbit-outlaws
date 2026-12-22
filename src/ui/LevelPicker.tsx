import type { CSSProperties } from "react";
import type { Arena } from "../sim/types.ts";
import { levels } from "../catalog.ts";
import type { StageTrait } from "../stageTraits.ts";
import { useStageCard } from "./stageCards.ts";
import { GOALS, STARS } from "../match/progress.ts";
import { ArenaArt } from "./ArenaArt.tsx";
import { Icon, Star } from "./Icon.tsx";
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
export function LevelPicker({
  onSelect,
}: {
  onSelect: (arena: Arena) => void;
}) {
  const selected = usePref("arena"),
    stars = usePref("stars");
  return (
    <div className="level-grid">
      {levels.map((level) => (
        <Tile
          key={level.id}
          level={level}
          selected={selected === level.id}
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
  onSelect,
}: {
  level: Level;
  selected: boolean;
  bits: number;
  onSelect: (arena: Arena) => void;
}) {
  const traits = useStageCard(level.id)?.traits ?? none;
  return (
    <button
      className={`level-tile ${selected ? "selected" : ""}`}
      onClick={() => onSelect(level.id)}
      aria-pressed={selected}
      aria-label={[level.name, ...traits.map((t) => traitWords[t])].join(", ")}
      style={{ "--level-color": level.color } as CSSProperties}
    >
      <ArenaArt level={level} />
      <span className="level-traits">
        {traits.map((t) => (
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
