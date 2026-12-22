import { arenaInfo } from "../game";
import type { Game } from "../sim/types";

// src/game.ts still declares its own copy of the types. Drop the cast once it re-exports sim/types.
/** Current floor radii of a round. */
export const radii = arenaInfo as unknown as (game: Game) => {
  outer: number;
  inner: number;
  warning: number;
};
