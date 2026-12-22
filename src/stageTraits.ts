import type { Stage } from "./sim/stage.ts";

/** What makes a stage special, shown as small pictures. Always read from its data. */
export type StageTrait =
  | "crumbles"
  | "slippery"
  | "pads"
  | "bumpers"
  | "jump"
  | "cover"
  | "hill";
/** At most three, the rarest first. */
export function traitsOf(stage: Stage, slippery: boolean): StageTrait[] {
  const { grid: g, solids } = stage;
  let low = Infinity,
    high = -Infinity;
  for (let i = 0; i < g.height.length; i++) {
    if (g.edge[i] <= 0) continue;
    low = Math.min(low, g.height[i]);
    high = Math.max(high, g.height[i]);
  }
  const has: Record<StageTrait, boolean> = {
    crumbles: !!stage.collapse,
    slippery,
    pads: stage.pads.length > 0,
    bumpers: solids.some((s) => s.bouncy),
    jump: stage.ledges.length > 0,
    cover: solids.filter((s) => !s.bouncy).length > 1,
    hill: high - low > 1.5,
  };
  return (Object.keys(has) as StageTrait[]).filter((t) => has[t]).slice(0, 3);
}
