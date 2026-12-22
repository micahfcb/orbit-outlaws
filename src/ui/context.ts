import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type PointerEvent,
} from "react";
import type { Prefs, PrefsStore } from "../prefs.ts";
import type { AudioRig } from "../audio.ts";
import type { Hud, Match, Signal } from "../match/match.ts";
import type { Voice } from "../voice.ts";

export type Services = {
  match: Match;
  prefs: PrefsStore;
  audio: AudioRig;
  voice: Voice;
};
export const ServicesContext = createContext<Services | null>(null);
export const useServices = () => useContext(ServicesContext)!;

/** Re-renders only when this one HUD field changes. */
export function useHud<K extends keyof Hud>(key: K): Hud[K] {
  const { match } = useServices();
  return useSyncExternalStore(match.subscribe, () => match.hud()[key]);
}
/** Re-renders only when this one choice changes. */
export function usePref<K extends keyof Prefs>(key: K): Prefs[K] {
  const { prefs } = useServices();
  return useSyncExternalStore(prefs.subscribe, () => prefs.get()[key]);
}
/** Runs after each display frame. Write to refs here, never to React state. */
export function useFrame(run: (match: Match) => void) {
  const { match } = useServices(),
    latest = useRef(run);
  latest.current = run;
  useEffect(() => match.onFrame(() => latest.current(match)), [match]);
}
export function useSignal(run: (signal: Signal) => void) {
  const { match } = useServices(),
    latest = useRef(run);
  latest.current = run;
  useEffect(() => match.onSignal((s) => latest.current(s)), [match]);
}
/** Keeps a thumb attached to its control. A touch that already ended cannot be held, and that is fine. */
export function holdPointer(e: PointerEvent) {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    /* The browser already released it. */
  }
}
