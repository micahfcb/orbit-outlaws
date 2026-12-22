import type { Arena } from "./sim/types.ts";

/** What makes an arena special, shown as small pictures. */
export type Trait = "slippery" | "crumbles" | "fast";
export const vehicles = [
  { name: "Nova", hint: "Twin rocket original" },
  { name: "Comet", hint: "Sleek fins · cosmic style" },
  { name: "Titan", hint: "Armored truck · big attitude" },
  { name: "Orbit", hint: "Round saucer · all space" },
  { name: "Viper", hint: "Low wedge · sharp looks" },
  { name: "Volt", hint: "Electric buggy · pure spark" },
  { name: "Phantom", hint: "Stealth racer · midnight cool" },
  { name: "Blaze", hint: "Hot rod · full fire" },
];
export const levels: {
  id: Arena;
  name: string;
  hint: string;
  color: string;
  /** Sky and floor of the picture, dark to light. */
  sky: [string, string];
  floor: string;
  style: string;
  hole: boolean;
  traits: Trait[];
}[] = [
  {
    id: "lava",
    name: "Lava Loop",
    hint: "Volcanic ring",
    color: "#ff7547",
    style: "spires",
    hole: true,
    sky: ["#1a0b2a", "#7a2136"],
    floor: "#3a2b44",
    traits: [],
  },
  {
    id: "ice",
    name: "Ice Rink",
    hint: "Low grip",
    color: "#64dfff",
    style: "crystals",
    hole: false,
    sky: ["#071a45", "#1f74a8"],
    floor: "#7fc4e0",
    traits: ["slippery"],
  },
  {
    id: "crumble",
    name: "Crumble Zone",
    hint: "Floor falls away",
    color: "#ffda37",
    style: "tiles",
    hole: false,
    sky: ["#161428", "#5a4a2c"],
    floor: "#5b566b",
    traits: ["crumbles"],
  },
  {
    id: "solar",
    name: "Solar Flare",
    hint: "Wide molten opening",
    color: "#ffc44a",
    style: "rays",
    hole: true,
    sky: ["#2a1024", "#a5481d"],
    floor: "#8a6540",
    traits: [],
  },
  {
    id: "glacier",
    name: "Glacier Run",
    hint: "Sliding ring",
    color: "#69ffcf",
    style: "crystals",
    hole: true,
    sky: ["#04222f", "#1b8279"],
    floor: "#86d3c6",
    traits: ["slippery"],
  },
  {
    id: "meteor",
    name: "Meteor Belt",
    hint: "Tight high-grip brawl",
    color: "#d89977",
    style: "rocks",
    hole: false,
    sky: ["#1c1226", "#6d3f34"],
    floor: "#7a5a4b",
    traits: [],
  },
  {
    id: "reactor",
    name: "Reactor Ring",
    hint: "Tight energy pit",
    color: "#b5ff4f",
    style: "reactor",
    hole: true,
    sky: ["#07181c", "#22573a"],
    floor: "#33504a",
    traits: [],
  },
  {
    id: "comet",
    name: "Comet Trail",
    hint: "Extra-fast wide lanes",
    color: "#ff7fda",
    style: "speed",
    hole: false,
    sky: ["#200b38", "#8f3585"],
    floor: "#6a4683",
    traits: ["fast"],
  },
  {
    id: "eclipse",
    name: "Eclipse",
    hint: "Shrinking neon ring",
    color: "#b998ff",
    style: "eclipse",
    hole: true,
    sky: ["#0a0720", "#43287f"],
    floor: "#3d3563",
    traits: ["crumbles"],
  },
  {
    id: "core",
    name: "Star Core",
    hint: "Fast white-hot pit",
    color: "#ff70a7",
    style: "core",
    hole: true,
    sky: ["#280a2c", "#ab2f70"],
    floor: "#7a5870",
    traits: ["fast"],
  },
  {
    id: "frost",
    name: "Frostbite",
    hint: "Slippery & shrinking",
    color: "#cac0ff",
    style: "snow",
    hole: false,
    sky: ["#12123c", "#5c5bb0"],
    floor: "#a3a6d8",
    traits: ["slippery", "crumbles"],
  },
  {
    id: "void",
    name: "Void Collapse",
    hint: "Rapid floor collapse",
    color: "#ff4b66",
    style: "fracture",
    hole: false,
    sky: ["#16060f", "#701a30"],
    floor: "#54303f",
    traits: ["crumbles"],
  },
];
export const arenaNames = Object.fromEntries(
  levels.map((l) => [l.id, l.name]),
) as Record<Arena, string>;
export const levelOf = (arena: Arena) =>
  levels.find((l) => l.id === arena) ?? levels[0];
