/** Builds stages away from the main thread, so the garage never stutters. */
import { getStage } from "../game.ts";
import type { Arena } from "../sim/types.ts";

const here = self as unknown as {
  onmessage: ((e: MessageEvent<Arena>) => void) | null;
  postMessage(data: unknown): void;
};
here.onmessage = (e) => here.postMessage(getStage(e.data));
