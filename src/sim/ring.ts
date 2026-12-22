/** The size of the old round floors. Kept until graphics and radar read the stages. */
import { clamp } from "./maths.ts";
import { LEVELS, WARNING_SECONDS } from "./rules.ts";
import type { Arena, Game } from "./types.ts";

/** @deprecated Use getStage, edgeAt and floorState. */
export function arenaInfo(game: Game) {
  const { outer, inner, collapse } = LEVELS[game.config.arena];
  if (!collapse || game.config.walls) return { outer, inner, warning: 0 };
  const lost = clamp(
    Math.floor((game.time - collapse.start) / collapse.interval) + 1,
    0,
    collapse.count,
  );
  const now = outer - lost * collapse.size;
  const next = collapse.start + lost * collapse.interval;
  const warned = lost < collapse.count && game.time >= next - WARNING_SECONDS;
  return { outer: now, inner, warning: warned ? now - collapse.size : 0 };
}

/** @deprecated Use getStage(arena).collapse. */
export function collapseInfo(arena: Arena) {
  const { collapse } = LEVELS[arena];
  return collapse && { ...collapse, warning: WARNING_SECONDS };
}
