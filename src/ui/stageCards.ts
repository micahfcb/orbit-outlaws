import { useSyncExternalStore } from "react";
import { levelOf, levels } from "../catalog.ts";
import { getStage } from "../game.ts";
import type { Stage } from "../sim/stage.ts";
import type { Arena } from "../sim/types.ts";
import { traitsOf, type StageTrait } from "../stageTraits.ts";
import { paintCard } from "./stagePaint.ts";

export type StageCard = { picture: HTMLCanvasElement; traits: StageTrait[] };
const cards = new Map<Arena, StageCard>(),
  listeners = new Set<() => void>();
let started = false;

function finish(stage: Stage) {
  const level = levelOf(stage.arena);
  cards.set(stage.arena, {
    picture: paintCard(stage, level),
    traits: traitsOf(stage, level.traits.includes("slippery")),
  });
  for (const listener of [...listeners]) listener();
}
/** Paints all twelve cards one after another, the chosen arena first. */
function start(first: Arena) {
  if (started) return;
  started = true;
  const queue = [
    first,
    ...levels.map((l) => l.id).filter((id) => id !== first),
  ];
  const here = () => {
    const next = queue.find((id) => !cards.has(id));
    if (!next) return;
    finish(getStage(next));
    setTimeout(here, 120);
  };
  try {
    const worker = new Worker(new URL("./stage.worker.ts", import.meta.url), {
      type: "module",
    });
    let at = 0;
    worker.onmessage = (e: MessageEvent<Stage>) => {
      finish(e.data);
      if (++at < queue.length) worker.postMessage(queue[at]);
      else worker.terminate();
    };
    worker.onerror = () => {
      worker.terminate();
      here();
    };
    worker.postMessage(queue[0]);
  } catch {
    here();
  }
}
/** The card of an arena, or null while it is still being painted. */
export function useStageCard(arena: Arena): StageCard | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      start(arena);
      return () => void listeners.delete(listener);
    },
    () => cards.get(arena) ?? null,
  );
}
