import type { Arena } from "./sim/types.ts";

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
/**
 * In the order a winner meets them, so ideas build up: speed pads, ice with blocks, craters,
 * bumpers, ledges and a falling floor, and so on to the stage that loses most of its floor.
 */
export const levels: {
  id: Arena;
  name: string;
  color: string;
  /** Sky and floor of the picture, dark to light. */
  sky: [string, string];
  floor: string;
  style: string;
  /** Shown as a small picture. The other pictures come from the stage itself. */
  slippery?: boolean;
}[] = [
  {
    id: "lava",
    name: "Lava Loop",
    color: "#ff7547",
    style: "spires",
    sky: ["#1a0b2a", "#7a2136"],
    floor: "#3a2b44",
  },
  {
    id: "ice",
    name: "Ice Rink",
    color: "#64dfff",
    style: "crystals",
    sky: ["#071a45", "#1f74a8"],
    floor: "#7fc4e0",
    slippery: true,
  },
  {
    id: "meteor",
    name: "Meteor Belt",
    color: "#d89977",
    style: "rocks",
    sky: ["#1c1226", "#6d3f34"],
    floor: "#7a5a4b",
  },
  {
    id: "comet",
    name: "Comet Trail",
    color: "#ff7fda",
    style: "speed",
    sky: ["#200b38", "#8f3585"],
    floor: "#6a4683",
  },
  {
    id: "crumble",
    name: "Crumble Zone",
    color: "#ffda37",
    style: "tiles",
    sky: ["#161428", "#5a4a2c"],
    floor: "#5b566b",
  },
  {
    id: "solar",
    name: "Solar Flare",
    color: "#ffc44a",
    style: "rays",
    sky: ["#2a1024", "#a5481d"],
    floor: "#8a6540",
  },
  {
    id: "reactor",
    name: "Reactor Ring",
    color: "#b5ff4f",
    style: "reactor",
    sky: ["#07181c", "#22573a"],
    floor: "#33504a",
  },
  {
    id: "core",
    name: "Star Core",
    color: "#ff70a7",
    style: "core",
    sky: ["#280a2c", "#ab2f70"],
    floor: "#7a5870",
  },
  {
    id: "glacier",
    name: "Glacier Run",
    color: "#69ffcf",
    style: "crystals",
    sky: ["#04222f", "#1b8279"],
    floor: "#86d3c6",
    slippery: true,
  },
  {
    id: "frost",
    name: "Frostbite",
    color: "#cac0ff",
    style: "snow",
    sky: ["#12123c", "#5c5bb0"],
    floor: "#a3a6d8",
    slippery: true,
  },
  {
    id: "eclipse",
    name: "Eclipse",
    color: "#b998ff",
    style: "eclipse",
    sky: ["#0a0720", "#43287f"],
    floor: "#3d3563",
  },
  {
    id: "void",
    name: "Void Collapse",
    color: "#ff4b66",
    style: "fracture",
    sky: ["#16060f", "#701a30"],
    floor: "#54303f",
  },
];
export const arenaNames = Object.fromEntries(
  levels.map((l) => [l.id, l.name]),
) as Record<Arena, string>;
export const levelOf = (arena: Arena) =>
  levels.find((l) => l.id === arena) ?? levels[0];
