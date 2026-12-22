/** Shared simulation types. Units: metres and seconds. Heading 0 faces -Z, positive turns right. */
export type Arena =
  | "lava"
  | "ice"
  | "crumble"
  | "solar"
  | "glacier"
  | "meteor"
  | "reactor"
  | "comet"
  | "eclipse"
  | "core"
  | "frost"
  | "void";
export type Power =
  | "shield"
  | "magnet"
  | "shockwave"
  | "freeze"
  | "repair"
  | "ghost";
export type Config = {
  arena: Arena;
  teams: boolean;
  walls: boolean;
  vehicle?: number;
  /** Rival skill from 0 (gentle) to 1 (sharp). Default 0.5. The UI adapts it between rounds. */
  challenge?: number;
  /** Fixes every random choice of the round. Default: random. */
  seed?: number;
};
export type Car = {
  id: number;
  team: number;
  x: number;
  z: number;
  /** Height of the wheels: the floor under the car, or higher while it is in the air. */
  y: number;
  /** In the air after a drop or a crest. */
  air: boolean;
  a: number;
  vx: number;
  vz: number;
  hp: number;
  fallen: boolean;
  fuel: number;
  boosting: boolean;
  power: Power | null;
  shield: number;
  ghost: number;
  freeze: number;
  /** Seconds of magnet pull remaining. */
  magnet: number;
  hit: number;
};
export type Panel = "side" | "rear";
export type GameEvent = {
  /**
   * hit: damage dealt. bump: contact without damage. block: a shield absorbed a ram.
   * wreck, fall, power, charge: as named. id is the affected car (for bump, the lower id).
   * land: touches down after a jump or a drop. thud: runs into a solid, a barrier or the
   * wall below a ledge. bounce: thrown back by a springy bumper. pad: drives on a speed pad.
   */
  kind:
    | "hit"
    | "bump"
    | "block"
    | "wreck"
    | "fall"
    | "power"
    | "charge"
    | "land"
    | "thud"
    | "bounce"
    | "pad";
  id: number;
  /** Contact point for hit, bump and block. Car position otherwise. */
  x: number;
  z: number;
  /** Height of the car, or of the contact point. The simulation always fills it in. */
  y?: number;
  power?: Power;
  damage?: number;
  /** The rammed panel of the victim. */
  panel?: Panel;
  /** Attacker, the other car of a bump, or the rival whose shove led to a fall. */
  sourceId?: number;
  /** Extra force of a ram that came down a hill or out of a drop: 0 = none, 1 = the most. */
  dive?: number;
  /**
   * Closing speed in m/s for hit, bump and block. Speed into the obstacle for thud and
   * bounce. Speed downwards for land. Speed along the pad on entry for pad.
   */
  speed?: number;
};
export type Game = {
  config: Config;
  cars: Car[];
  time: number;
  /** Winning team, -1 for a draw, null while the round runs. */
  winner: number | null;
  /** Events of the latest step only. */
  events: GameEvent[];
};
export type Input = {
  steer: number;
  turbo: boolean;
  tap: boolean;
  power: boolean;
};
