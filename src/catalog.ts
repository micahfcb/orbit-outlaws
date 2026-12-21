import type { Arena } from "./game.ts";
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
  style: string;
  hole: boolean;
}[] = [
  {
    id: "lava",
    name: "Lava Loop",
    hint: "Volcanic ring",
    color: "#ff7547",
    style: "spires",
    hole: true,
  },
  {
    id: "ice",
    name: "Ice Rink",
    hint: "Low grip",
    color: "#64dfff",
    style: "crystals",
    hole: false,
  },
  {
    id: "crumble",
    name: "Crumble Zone",
    hint: "Floor falls away",
    color: "#ffda37",
    style: "tiles",
    hole: false,
  },
  {
    id: "solar",
    name: "Solar Flare",
    hint: "Wide molten opening",
    color: "#ffc44a",
    style: "rays",
    hole: true,
  },
  {
    id: "glacier",
    name: "Glacier Run",
    hint: "Sliding ring",
    color: "#69ffcf",
    style: "crystals",
    hole: true,
  },
  {
    id: "meteor",
    name: "Meteor Belt",
    hint: "Tight high-grip brawl",
    color: "#d89977",
    style: "rocks",
    hole: false,
  },
  {
    id: "reactor",
    name: "Reactor Ring",
    hint: "Tight energy pit",
    color: "#b5ff4f",
    style: "reactor",
    hole: true,
  },
  {
    id: "comet",
    name: "Comet Trail",
    hint: "Extra-fast wide lanes",
    color: "#ff7fda",
    style: "speed",
    hole: false,
  },
  {
    id: "eclipse",
    name: "Eclipse",
    hint: "Shrinking neon ring",
    color: "#b998ff",
    style: "eclipse",
    hole: true,
  },
  {
    id: "core",
    name: "Star Core",
    hint: "Fast white-hot pit",
    color: "#ff70a7",
    style: "core",
    hole: true,
  },
  {
    id: "frost",
    name: "Frostbite",
    hint: "Slippery & shrinking",
    color: "#cac0ff",
    style: "snow",
    hole: false,
  },
  {
    id: "void",
    name: "Void Collapse",
    hint: "Rapid floor collapse",
    color: "#ff4b66",
    style: "fracture",
    hole: false,
  },
];
export const arenaNames = Object.fromEntries(
  levels.map((l) => [l.id, l.name]),
) as Record<Arena, string>;
