import { levels } from "../catalog.ts";
import type { Arena, Game, GameEvent } from "../sim/types.ts";

/** Three goals that never change, and the stage's own trick. Saved as one bit each. */
export const STARS = { win: 1, rear: 2, rolling: 4, trick: 8 } as const;
export type Goal = keyof typeof STARS;
export const GOALS: Goal[] = ["win", "rear", "rolling", "trick"];
export const ALL_STARS = 15;
export const countStars = (bits: number) =>
  GOALS.reduce((n, goal) => n + Number((bits & STARS[goal]) > 0), 0);

export type Ending = "win" | "loss" | "draw";
export type RoundStats = {
  /** Damaging rams by the child. */
  hits: number;
  rears: number;
  /** Rivals the child wrecked or pushed out. */
  knockouts: number;
  /** True when the child caused the newest knockout. */
  lastKnockoutMine: boolean;
  /** The trick of the stage worked. */
  trick: boolean;
};
export const freshStats = (): RoundStats => ({
  hits: 0,
  rears: 0,
  knockouts: 0,
  lastKnockoutMine: false,
  trick: false,
});

/** Feed the events of one step. */
export function observe(stats: RoundStats, events: readonly GameEvent[]) {
  for (const e of events) {
    if (e.kind === "hit" && (e.damage ?? 0) > 0 && e.sourceId === 0) {
      stats.hits++;
      if (e.panel === "rear") stats.rears++;
    }
    if (e.kind === "wreck" || e.kind === "fall") {
      const mine =
        e.id !== 0 &&
        (e.sourceId === 0 ||
          (e.kind === "wreck" &&
            events.some(
              (h) => h.kind === "hit" && h.id === e.id && h.sourceId === 0,
            )));
      stats.lastKnockoutMine = mine;
      if (mine) stats.knockouts++;
    }
  }
}

export function endingOf(game: Game): Ending {
  if (game.winner === null || game.winner === -1) return "draw";
  return game.winner === game.cars[0].team ? "win" : "loss";
}

/** Stars that a round keeps even when the child leaves it early: they were cheered when they happened. */
export const earnedStars = (stats: RoundStats) =>
  (stats.rears > 0 ? STARS.rear : 0) | (stats.trick ? STARS.trick : 0);

export function starsFor(game: Game, stats: RoundStats) {
  const me = game.cars[0];
  return (
    earnedStars(stats) |
    (endingOf(game) === "win" ? STARS.win : 0) |
    (me.hp > 0 && !me.fallen ? STARS.rolling : 0)
  );
}

/**
 * Where a winner goes next: onward through the catalog, first to a stage without any star,
 * then to one that still has a star to give, then simply to the one after.
 */
export function nextArena(
  from: Arena,
  stars: Partial<Record<Arena, number>>,
): Arena {
  const at = levels.findIndex((l) => l.id === from),
    onward = [...levels.slice(at + 1), ...levels.slice(0, at)].map((l) => l.id);
  return (
    onward.find((id) => !stars[id]) ??
    onward.find((id) => stars[id] !== ALL_STARS) ??
    onward[0]
  );
}

export type Pace = { challenge: number; losses: number };
/** How the child's car ended the round. */
export type Exit = "rolling" | "wrecked" | "fallen";
export const FIRST_CHALLENGE = 0.15;
/** From this many wins in a row, the rivals catch up faster. */
const STRONG_STREAK = 3;
/**
 * Rivals follow the child gently. Only a win with the car still working lifts the pace.
 * A fall lowers it a little even in a win: team-mates can win while the child still needs
 * the edge guide, which fades as the pace grows. A loss lowers it, a second one faster.
 * A child who keeps winning is ahead of the pace, so it rises in larger steps.
 */
export function nextPace(
  pace: Pace,
  ending: Ending,
  me: Exit = "rolling",
  /** Wins in a row, with this one. */
  streak = 1,
): Pace {
  if (ending === "loss") {
    const losses = pace.losses + 1;
    return {
      losses,
      challenge: bound(pace.challenge - (losses >= 2 ? 0.16 : 0.1)),
    };
  }
  if (ending === "win")
    return {
      losses: 0,
      challenge: bound(
        pace.challenge +
          (me === "rolling"
            ? streak >= STRONG_STREAK
              ? 0.09
              : 0.05
            : me === "fallen"
              ? -0.04
              : 0),
      ),
    };
  return pace;
}
/** Picture cue: true when a rise crosses a quarter. */
export const sharperRivals = (from: number, to: number) =>
  to > from && Math.floor(to * 4 + 1e-6) > Math.floor(from * 4 + 1e-6);

function bound(n: number) {
  return Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;
}
