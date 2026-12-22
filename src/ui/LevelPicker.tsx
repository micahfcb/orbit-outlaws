import type { CSSProperties } from "react";
import type { Arena } from "../sim/types.ts";
import { levels } from "../catalog.ts";
import { GOALS, STARS } from "../match/progress.ts";
import { ArenaArt } from "./ArenaArt.tsx";
import { Icon, Star } from "./Icon.tsx";
import { usePref } from "./context.ts";

const traitWords = {
  slippery: "slippery",
  crumbles: "the floor falls away",
  fast: "extra fast",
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
      {levels.map((level) => {
        const bits = stars[level.id] ?? 0;
        return (
          <button
            className={`level-tile ${selected === level.id ? "selected" : ""}`}
            key={level.id}
            onClick={() => onSelect(level.id)}
            aria-pressed={selected === level.id}
            aria-label={[
              level.name,
              ...level.traits.map((t) => traitWords[t]),
            ].join(", ")}
            style={{ "--level-color": level.color } as CSSProperties}
          >
            <ArenaArt level={level} />
            <span className="level-traits">
              {level.traits.map((t) => (
                <Icon key={t} name={t} />
              ))}
            </span>
            {selected === level.id && (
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
      })}
    </div>
  );
}
