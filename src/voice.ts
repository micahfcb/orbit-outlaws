import type { Power } from "./sim/types.ts";

export const powerNames: Record<Power, string> = {
  shield: "Shield",
  magnet: "Magnet",
  shockwave: "Shockwave",
  freeze: "Freeze",
  repair: "Repair",
  ghost: "Ghost",
};

/** Short spoken names through the device voice. Best effort: with no voice it stays silent. */
export class Voice {
  enabled = true;
  private primed = false;
  private last = "";
  private lastAt = 0;
  private get engine(): SpeechSynthesis | null {
    try {
      return globalThis.speechSynthesis ?? null;
    } catch {
      return null;
    }
  }
  /** iPads allow speech only after one call inside a touch. */
  unlock() {
    if (this.primed || !this.enabled) return;
    try {
      const engine = this.engine;
      if (!engine) return;
      this.primed = true;
      const hush = new SpeechSynthesisUtterance(" ");
      hush.volume = 0;
      engine.speak(hush);
    } catch {
      /* Speech is optional. */
    }
  }
  say(text: string) {
    if (!this.enabled) return;
    try {
      const engine = this.engine,
        now = Date.now();
      if (!engine || (text === this.last && now - this.lastAt < 700)) return;
      this.last = text;
      this.lastAt = now;
      // The newest word wins. Old words would arrive too late to help.
      if (engine.speaking || engine.pending) engine.cancel();
      const words = new SpeechSynthesisUtterance(text);
      words.lang = "en-US";
      words.rate = 1.08;
      words.pitch = 1.18;
      words.volume = 0.95;
      engine.speak(words);
    } catch {
      /* Speech is optional. */
    }
  }
  stop() {
    try {
      this.engine?.cancel();
    } catch {
      /* Speech is optional. */
    }
  }
}
