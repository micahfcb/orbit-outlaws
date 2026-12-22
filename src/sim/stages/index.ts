/** The twelve stages. Each is built once, when it is first asked for. */
import type { Stage } from "../stage.ts";
import type { Arena } from "../types.ts";
import { build, type Built } from "./build.ts";
import { comet } from "./comet.ts";
import { core } from "./core.ts";
import { crumble } from "./crumble.ts";
import { eclipse } from "./eclipse.ts";
import { frost } from "./frost.ts";
import { glacier } from "./glacier.ts";
import { ice } from "./ice.ts";
import { lava } from "./lava.ts";
import type { Layout, Start } from "./layout.ts";
import { meteor } from "./meteor.ts";
import { reactor } from "./reactor.ts";
import { solar } from "./solar.ts";
import { voidStage } from "./void.ts";

const layouts: Record<Arena, Layout> = {
  lava,
  ice,
  crumble,
  solar,
  glacier,
  meteor,
  reactor,
  comet,
  eclipse,
  core,
  frost,
  void: voidStage,
};
const cache = new Map<Arena, Built>();
const byStage = new WeakMap<Stage, Built>();

export function builtOf(arena: Arena): Built {
  let built = cache.get(arena);
  if (!built) {
    built = build(layouts[arena]);
    cache.set(arena, built);
    byStage.set(built.stage, built);
  }
  return built;
}
/** The stage of an arena. Treat it as read-only: everybody shares it. */
export const getStage = (arena: Arena): Stage => builtOf(arena).stage;
/** Eight start places. The first four are one team, the last four the other. */
export const startsOf = (arena: Arena): readonly Start[] =>
  layouts[arena].starts;
export const builtFrom = (stage: Stage): Built =>
  byStage.get(stage) ?? builtOf(stage.arena);
