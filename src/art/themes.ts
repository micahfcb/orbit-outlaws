import type { Arena } from "../game";
export type Theme = {
  floor: string;
  rim: number;
  rock: number;
  pit: number;
  bright: number;
  kind: "ice" | "volcanic" | "industrial" | "asteroid" | "arches";
  planet: number;
};
export const THEMES: Record<Arena, Theme> = {
  lava: {
    floor: "#34465e",
    rim: 0xff7034,
    rock: 0x332337,
    pit: 0xbb2710,
    bright: 0xffb52d,
    kind: "volcanic",
    planet: 0xb1a1ff,
  },
  ice: {
    floor: "#679dae",
    rim: 0x79e8ff,
    rock: 0x467fa8,
    pit: 0x246ac5,
    bright: 0xc5ffff,
    kind: "ice",
    planet: 0x8fceff,
  },
  crumble: {
    floor: "#454451",
    rim: 0xffd348,
    rock: 0x52444c,
    pit: 0x977617,
    bright: 0xffe599,
    kind: "industrial",
    planet: 0xdbbda0,
  },
  solar: {
    floor: "#75603f",
    rim: 0xffc83e,
    rock: 0x9d582f,
    pit: 0xfb8f19,
    bright: 0xfff6b9,
    kind: "volcanic",
    planet: 0xffbd6d,
  },
  glacier: {
    floor: "#7abbb4",
    rim: 0x8cffe0,
    rock: 0x448d99,
    pit: 0x178b8b,
    bright: 0xd5fff1,
    kind: "ice",
    planet: 0x80dfd0,
  },
  meteor: {
    floor: "#685044",
    rim: 0xf5a475,
    rock: 0x8d5844,
    pit: 0xae4c22,
    bright: 0xffdfb6,
    kind: "asteroid",
    planet: 0xe2a184,
  },
  reactor: {
    floor: "#293e39",
    rim: 0xa7ff49,
    rock: 0x3e5748,
    pit: 0x369b17,
    bright: 0xd7ff65,
    kind: "industrial",
    planet: 0xb1d57e,
  },
  comet: {
    floor: "#523b65",
    rim: 0xff7fe0,
    rock: 0x65487a,
    pit: 0x9f3eaa,
    bright: 0xffcbf7,
    kind: "arches",
    planet: 0xf39cde,
  },
  eclipse: {
    floor: "#302b4c",
    rim: 0xae79ff,
    rock: 0x39334d,
    pit: 0x23104b,
    bright: 0xb28cff,
    kind: "arches",
    planet: 0x8565cf,
  },
  core: {
    floor: "#63505e",
    rim: 0xff7bc4,
    rock: 0x6f385c,
    pit: 0xf83296,
    bright: 0xfff2fc,
    kind: "industrial",
    planet: 0xf5b1d7,
  },
  frost: {
    floor: "#8a8fb4",
    rim: 0xd2baff,
    rock: 0x687bba,
    pit: 0x554f96,
    bright: 0xece5ff,
    kind: "ice",
    planet: 0xb1a3ec,
  },
  void: {
    floor: "#442c3b",
    rim: 0xff4159,
    rock: 0x4c293e,
    pit: 0x940b2b,
    bright: 0xff6f83,
    kind: "industrial",
    planet: 0x9c537e,
  },
};
