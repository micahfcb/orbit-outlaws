import type { Arena } from "../game";
export type Theme = {
  floor: string;
  rim: number;
  rock: number;
  bright: number;
  kind: "ice" | "volcanic" | "industrial" | "asteroid" | "arches";
};
export const THEMES: Record<Arena, Theme> = {
  lava: {
    floor: "#34465e",
    rim: 0xff7034,
    rock: 0x332337,
    bright: 0xffb52d,
    kind: "volcanic",
  },
  ice: {
    floor: "#679dae",
    rim: 0x79e8ff,
    rock: 0x467fa8,
    bright: 0xc5ffff,
    kind: "ice",
  },
  crumble: {
    floor: "#454451",
    rim: 0xffd348,
    rock: 0x52444c,
    bright: 0xffe599,
    kind: "industrial",
  },
  solar: {
    floor: "#75603f",
    rim: 0xffc83e,
    rock: 0x9d582f,
    bright: 0xfff6b9,
    kind: "volcanic",
  },
  glacier: {
    floor: "#7abbb4",
    rim: 0x8cffe0,
    rock: 0x448d99,
    bright: 0xd5fff1,
    kind: "ice",
  },
  meteor: {
    floor: "#685044",
    rim: 0xf5a475,
    rock: 0x8d5844,
    bright: 0xffdfb6,
    kind: "asteroid",
  },
  reactor: {
    floor: "#293e39",
    rim: 0xa7ff49,
    rock: 0x3e5748,
    bright: 0xd7ff65,
    kind: "industrial",
  },
  comet: {
    floor: "#523b65",
    rim: 0xff7fe0,
    rock: 0x65487a,
    bright: 0xffcbf7,
    kind: "arches",
  },
  eclipse: {
    floor: "#302b4c",
    rim: 0xae79ff,
    rock: 0x39334d,
    bright: 0xb28cff,
    kind: "arches",
  },
  core: {
    floor: "#63505e",
    rim: 0xff7bc4,
    rock: 0x6f385c,
    bright: 0xfff2fc,
    kind: "industrial",
  },
  frost: {
    floor: "#8a8fb4",
    rim: 0xd2baff,
    rock: 0x687bba,
    bright: 0xece5ff,
    kind: "ice",
  },
  void: {
    floor: "#442c3b",
    rim: 0xff4159,
    rock: 0x4c293e,
    bright: 0xff6f83,
    kind: "industrial",
  },
};
