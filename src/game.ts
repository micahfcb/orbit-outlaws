/** The authoritative 60 Hz Orbit Outlaws simulation. Units: metres and seconds. */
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
};
export type Car = {
  id: number;
  team: number;
  x: number;
  z: number;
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
  hit: number;
};
export type GameEvent = {
  kind: "hit" | "wreck" | "fall" | "power" | "charge";
  id: number;
  x: number;
  z: number;
  power?: Power;
  damage?: number;
  sourceId?: number;
};
export type Game = {
  config: Config;
  cars: Car[];
  time: number;
  winner: number | null;
  events: GameEvent[];
};
export type Input = {
  steer: number;
  turbo: boolean;
  tap: boolean;
  power: boolean;
};

type Level = {
  outer: number;
  inner: number;
  grip: number;
  speed: number;
  collapse?: { start: number; interval: number; size: number; count: number };
};
const LEVELS: Record<Arena, Level> = {
  lava: { outer: 38, inner: 11, grip: 3.5, speed: 1 },
  ice: { outer: 38, inner: 0, grip: 1.35, speed: 1 },
  crumble: {
    outer: 38,
    inner: 0,
    grip: 3.5,
    speed: 1,
    collapse: { start: 27, interval: 18, size: 4, count: 4 },
  },
  solar: { outer: 42, inner: 16, grip: 3.5, speed: 1 },
  glacier: { outer: 42, inner: 10, grip: 1.35, speed: 1 },
  meteor: { outer: 30, inner: 0, grip: 4.8, speed: 1 },
  reactor: { outer: 33, inner: 12, grip: 3.8, speed: 1 },
  comet: { outer: 46, inner: 0, grip: 3.8, speed: 1.15 },
  eclipse: {
    outer: 44,
    inner: 10,
    grip: 3.5,
    speed: 1,
    collapse: { start: 36, interval: 20, size: 3, count: 4 },
  },
  core: { outer: 46, inner: 15, grip: 3.8, speed: 1.1 },
  frost: {
    outer: 40,
    inner: 0,
    grip: 1.2,
    speed: 1,
    collapse: { start: 32, interval: 20, size: 3, count: 4 },
  },
  void: {
    outer: 36,
    inner: 0,
    grip: 3.5,
    speed: 1,
    collapse: { start: 24, interval: 14, size: 3, count: 4 },
  },
};

const DT = 1 / 60;
const RADIUS = 1.5;
const POWERS: Power[] = [
  "shield",
  "magnet",
  "shockwave",
  "freeze",
  "repair",
  "ghost",
];
type State = {
  contacts: Set<string>;
  bursts: number[];
  magnets: number[];
  seed: number;
  recover: number[];
  kickX: number[];
  kickZ: number[];
  pace: number[];
};
const states = new WeakMap<Game, State>();
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
function random(s: State) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
  return s.seed / 4294967296;
}
function state(game: Game): State {
  let s = states.get(game);
  if (!s) {
    s = {
      contacts: new Set(),
      bursts: Array(8).fill(0),
      magnets: Array(8).fill(0),
      seed: 173,
      recover: Array(8).fill(0),
      kickX: Array(8).fill(0),
      kickZ: Array(8).fill(0),
      pace: Array(8).fill(1),
    };
    states.set(game, s);
  }
  return s;
}
function event(
  g: Game,
  c: Car,
  kind: GameEvent["kind"],
  extra: Partial<GameEvent> = {},
) {
  g.events.push({ kind, id: c.id, x: c.x, z: c.z, ...extra });
}

export function createGame(config: Config): Game {
  const level = LEVELS[config.arena];
  const spawn = clamp(level.outer * 0.685, level.inner + 8, level.outer - 8);
  const cars: Car[] = Array.from({ length: 8 }, (_, id) => {
    const theta = (id * Math.PI) / 4;
    // Parallel tangent starts leave clear space to learn before the first meeting.
    return {
      id,
      team: config.teams ? (id < 4 ? 0 : 1) : id,
      x: Math.sin(theta) * spawn,
      z: Math.cos(theta) * spawn,
      a: Math.PI / 2 - theta,
      vx: 0,
      vz: 0,
      hp: 100,
      fallen: false,
      fuel: 0,
      boosting: false,
      power: null,
      shield: 0,
      ghost: 0,
      freeze: 0,
      hit: 0,
    };
  });
  const g: Game = {
    config: { ...config },
    cars,
    time: 0,
    winner: null,
    events: [],
  };
  state(g).seed = Math.floor(Math.random() * 4294967296);
  return g;
}

export function arenaInfo(game: Game): {
  outer: number;
  inner: number;
  warning: number;
} {
  const level = LEVELS[game.config.arena];
  const collapse = level.collapse;
  if (!collapse || game.config.walls)
    return { outer: level.outer, inner: level.inner, warning: 0 };
  const losses = clamp(
    Math.floor((game.time - collapse.start) / collapse.interval) + 1,
    0,
    collapse.count,
  );
  const outer = level.outer - losses * collapse.size;
  const next = collapse.start + losses * collapse.interval;
  return {
    outer,
    inner: level.inner,
    warning:
      losses < collapse.count && game.time >= next - 3
        ? outer - collapse.size
        : 0,
  };
}

function activate(g: Game, c: Car, s: State) {
  const p = c.power;
  if (!p || c.fallen || (c.hp <= 0 && p === "repair")) return;
  c.power = null;
  event(g, c, "power", { power: p });
  if (p === "shield") c.shield = 5;
  if (p === "ghost") c.ghost = 5;
  if (p === "magnet") s.magnets[c.id] = 5;
  if (p === "repair") c.hp = Math.min(100, c.hp + 35);
  const enemies = g.cars.filter(
    (e) => !e.fallen && e.team !== c.team && e.ghost <= 0,
  );
  if (p === "shockwave")
    for (const e of enemies) {
      const dx = e.x - c.x,
        dz = e.z - c.z,
        d = Math.hypot(dx, dz);
      if (d < 16 && d > 0.01) {
        const force = 23 * (1 - d / 24);
        e.vx += (dx / d) * force;
        e.vz += (dz / d) * force;
        e.hit = 0.3;
      }
    }
  if (p === "freeze") {
    const target = enemies
      .filter((e) => {
        const dx = e.x - c.x,
          dz = e.z - c.z,
          d = Math.hypot(dx, dz);
        return (
          d < 28 &&
          (dx * Math.sin(c.a) - dz * Math.cos(c.a)) / Math.max(0.01, d) > 0.25
        );
      })
      .sort(
        (a, b) =>
          Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z),
      )[0];
    if (target) target.freeze = 2.6;
  }
}

function bot(g: Game, c: Car): Input {
  const info = arenaInfo(g),
    r = Math.hypot(c.x, c.z);
  const rivals = g.cars.filter(
    (e) =>
      e.id !== c.id &&
      !e.fallen &&
      e.hp > 0 &&
      e.team !== c.team &&
      e.ghost <= 0,
  );
  const role = c.id % 4;
  const aggression = g.time > 45 ? 1 : 0.8;
  const memory = state(g);
  memory.pace[c.id] = 1;
  const workingBots = g.cars.filter((e) => e.id !== 0 && !e.fallen && e.hp > 0);
  const duel = g.time > 55 && new Set(workingBots.map((e) => e.team)).size > 1;
  // A hurt driver kites cautiously while rivals commit to chasing the exposed rear.
  const leader =
    duel ||
    (g.time > 55 &&
      workingBots.length === 1 &&
      !g.cars[0]!.fallen &&
      g.cars[0]!.hp > 0 &&
      Math.hypot(g.cars[0]!.vx, g.cars[0]!.vz) > 3)
      ? workingBots.sort((a, b) => a.hp - b.hp || a.id - b.id)[0]
      : undefined;
  const preferred = g.config.teams
    ? (c.id + 4) % 8
    : (c.id + 3 + (c.id % 2) * 2) % 8;
  const target = rivals.sort((a, b) => {
    const score = (e: Car) =>
      Math.hypot(e.x - c.x, e.z - c.z) * 0.45 +
      e.hp * (role === 2 ? -0.09 : 0.035) +
      (e.id === preferred ? -8 : 0) +
      (leader && leader.team !== c.team && e.id === leader.id ? -100 : 0);
    return score(a) - score(b);
  })[0];
  const targetDistance = target
    ? Math.hypot(target.x - c.x, target.z - c.z)
    : 100;
  const targetAngle = target
    ? Math.abs(angle(Math.atan2(target.x - c.x, -(target.z - c.z)) - c.a))
    : 0;
  let tx: number, tz: number;
  if (g.time < 8 + role * 0.65) {
    const t = Math.atan2(c.x, c.z) + 0.65;
    const lane = clamp(info.outer * 0.66, info.inner + 7, info.outer - 7);
    tx = Math.sin(t) * lane;
    tz = Math.cos(t) * lane;
  } else if (g.time < 45 && (targetDistance > 18 || targetAngle > 1.2)) {
    const direction = role % 2 ? -1 : 1;
    const t = Math.atan2(c.x, c.z) + direction * 0.6;
    const lane = clamp(
      info.outer * 0.605 + role * 2.5,
      info.inner + 7,
      info.outer - 7,
    );
    tx = Math.sin(t) * lane;
    tz = Math.cos(t) * lane;
  } else if (target) {
    const lead = clamp(
      Math.hypot(target.x - c.x, target.z - c.z) / 15,
      0.2,
      1.6,
    );
    tx = target.x + target.vx * lead;
    tz = target.z + target.vz * lead;
    if (g.time > 12 + role * 2) {
      // Cut across a circling rival's path instead of following forever on ice.
      const turn =
        (target.x * target.vz - target.z * target.vx) /
        Math.max(100, target.x * target.x + target.z * target.z);
      const prediction = clamp(
        Math.hypot(target.x - c.x, target.z - c.z) / 12 + 0.4 + role * 0.3,
        0.7,
        2.8,
      );
      const turnAngle = turn * prediction;
      tx = target.x * Math.cos(turnAngle) - target.z * Math.sin(turnAngle);
      tz = target.x * Math.sin(turnAngle) + target.z * Math.cos(turnAngle);
    }
    // Alternate direct pressure and rear-quarter flanks, rather than mirror a rival forever.
    const fx = Math.sin(target.a),
      fz = -Math.cos(target.a);
    const approach =
      ((c.x - target.x) * fx + (c.z - target.z) * fz) /
      Math.max(1, targetDistance);
    const tactic = Math.floor((g.time + c.id * 1.7) / 6) % 3;
    if (targetDistance < 28 && tactic !== 0 && approach > 0.2) {
      const flank = (c.id % 2 ? 1 : -1) * (tactic === 1 ? 9 : -7);
      tx = target.x - fx * 4 - fz * flank;
      tz = target.z - fz * 4 + fx * flank;
    } else if (targetDistance < 18) {
      tx = target.x + target.vx * 0.25;
      tz = target.z + target.vz * 0.25;
    }
    const tr = Math.hypot(tx, tz);
    if (tr > info.outer - 5) {
      tx *= (info.outer - 5) / tr;
      tz *= (info.outer - 5) / tr;
    }
    // Aim around the lava hole rather than straight across it.
    const dx = tx - c.x,
      dz = tz - c.z,
      length = dx * dx + dz * dz;
    const t = clamp(-(c.x * dx + c.z * dz) / Math.max(1, length), 0, 1);
    if (info.inner && Math.hypot(c.x + dx * t, c.z + dz * t) < info.inner + 6) {
      // Change flanking routes occasionally so equal-speed rivals cannot orbit forever.
      const direction =
        g.time > 45
          ? (Math.floor(g.time / (9 + role)) + c.id) % 2
            ? -1
            : 1
          : role % 2
            ? -1
            : 1;
      const theta = Math.atan2(c.x, c.z) + direction * 0.65;
      const lane = Math.min(info.inner + 10, info.outer - 7);
      tx = Math.sin(theta) * lane;
      tz = Math.cos(theta) * lane;
    }
  } else {
    tx = -c.z * 0.7;
    tz = c.x * 0.7;
  }
  if (r > info.outer - 5 || (info.warning && r > info.warning - 3)) {
    const direction =
      g.time > 45 ? ((Math.floor(g.time / (7 + role)) + c.id) % 2 ? -1 : 1) : 1;
    const t = Math.atan2(c.x, c.z) + direction * 0.6;
    const lane = (info.inner + (info.warning || info.outer)) * 0.5;
    tx = Math.sin(t) * lane;
    tz = Math.cos(t) * lane;
  }
  if (r < info.inner + 6 && info.inner) {
    tx = c.x * 2 + c.z * 0.4;
    tz = c.z * 2 - c.x * 0.4;
  }
  // Peel off after a bumper hit, then approach again instead of milling in a pile.
  if (memory.recover[c.id]! > g.time) {
    const side = c.id % 2 ? 1 : -1;
    tx = c.x + Math.sin(c.a + side * 1.1) * 12;
    tz = c.z - Math.cos(c.a + side * 1.1) * 12;
    const safe = Math.hypot(tx, tz);
    if (safe > info.outer - 6) {
      tx *= (info.outer - 6) / safe;
      tz *= (info.outer - 6) / safe;
    }
    if (info.inner && safe < info.inner + 5) {
      tx = c.x * 1.6;
      tz = c.z * 1.6;
    }
  }
  if (leader?.id === c.id) {
    const theta = Math.atan2(c.x, c.z) + 0.55;
    const lane = info.inner + (info.outer - info.inner) * 0.55;
    tx = Math.sin(theta) * lane;
    tz = Math.cos(theta) * lane;
    memory.pace[c.id] = 0.6 - 0.2 * clamp((g.time - 75) / 40, 0, 1);
  } else if (
    target &&
    g.time > 55 &&
    (leader?.id === target.id || Math.hypot(target.vx, target.vz) < 3)
  ) {
    tx = target.x + target.vx * 0.12;
    tz = target.z + target.vz * 0.12;
    // A chase around a hole follows the annulus, never cuts through its floor opening.
    const dx = tx - c.x,
      dz = tz - c.z,
      length = dx * dx + dz * dz;
    const t = clamp(-(c.x * dx + c.z * dz) / Math.max(1, length), 0, 1);
    if (info.inner && Math.hypot(c.x + dx * t, c.z + dz * t) < info.inner + 4) {
      const cross = c.z * target.x - c.x * target.z;
      const theta = Math.atan2(c.x, c.z) + (cross >= 0 ? 0.55 : -0.55);
      const lane = info.inner + (info.outer - info.inner) * 0.55;
      tx = Math.sin(theta) * lane;
      tz = Math.cos(theta) * lane;
    }
  }
  const error = angle(Math.atan2(tx - c.x, -(tz - c.z)) - c.a);
  const distance = target ? Math.hypot(target.x - c.x, target.z - c.z) : 100;
  const use =
    c.power === "repair"
      ? c.hp < 80
      : c.power === "shield"
        ? distance < 11
        : c.power === "freeze"
          ? Math.abs(error) < 0.45 && distance < 25
          : c.power === "ghost"
            ? c.hp < 45 || r > info.outer - 4
            : distance < 15;
  return {
    steer: clamp(error * 1.7, -1, 1) * (leader ? 1 : 0.68 + (c.id % 5) * 0.08),
    turbo:
      !!target &&
      leader?.id !== c.id &&
      Math.abs(error) < (g.time > 45 ? 0.5 : 0.22) &&
      distance > 3.5 &&
      distance < 30 &&
      r < info.outer - (g.time > 45 ? 5 : 8) &&
      aggression > 0.7,
    tap: false,
    power: use,
  };
}

function damage(g: Game, victim: Car, source: Car, sourceHp: number) {
  if (victim.hp <= 0 || victim.shield > 0 || victim.team === source.team)
    return;
  const dx = source.x - victim.x,
    dz = source.z - victim.z,
    d = Math.max(0.001, Math.hypot(dx, dz));
  const nose = (dx * Math.sin(victim.a) - dz * Math.cos(victim.a)) / d;
  const ram = (-dx * Math.sin(source.a) + dz * Math.cos(source.a)) / d;
  // Both armored noses are safe. Only a nose striking exposed side/rear damages.
  if (ram < 0.5 || nose >= 0.5) return;
  const amount = (nose <= -0.5 ? 40 : 25) * (sourceHp <= 0 ? 0.5 : 1);
  victim.hp = Math.max(0, victim.hp - amount);
  victim.hit = 0.3;
  event(g, victim, "hit", { damage: amount, sourceId: source.id });
  if (victim.hp === 0) {
    victim.fuel = 0;
    victim.boosting = false;
    if (victim.power === "repair") victim.power = null;
    event(g, victim, "wreck");
  }
}

export function step(game: Game, input: Input): void {
  game.events.length = 0;
  if (game.winner !== null) return;
  const s = state(game),
    oldTime = game.time;
  game.time += DT;
  const info = arenaInfo(game);
  const charge =
    Math.floor((game.time + 1e-7) / 14) > Math.floor((oldTime + 1e-7) / 14);
  for (const c of game.cars) {
    if (c.fallen) continue;
    for (const key of ["shield", "ghost", "freeze", "hit"] as const)
      c[key] = Math.max(0, c[key] - DT);
    s.magnets[c.id] = Math.max(0, s.magnets[c.id] - DT);
    s.bursts[c.id] = Math.max(0, s.bursts[c.id] - DT);
    if (charge) {
      if (c.hp > 0) c.fuel = 20;
      if (!c.power) {
        const choices =
          c.hp > 0 ? POWERS : POWERS.filter((p) => p !== "repair");
        c.power = choices[Math.floor(random(s) * choices.length)]!;
      }
      event(game, c, "charge");
    }
    const drive = c.id === 0 ? input : bot(game, c);
    if (drive.power) activate(game, c, s);
    if (c.hp <= 0) {
      c.fuel = 0;
      if (c.power === "repair") c.power = null;
    }
    if (drive.tap && c.hp > 0) s.bursts[c.id] = Math.min(1, c.fuel);
    c.boosting =
      c.hp > 0 &&
      c.freeze <= 0 &&
      c.fuel > 0 &&
      (drive.turbo || s.bursts[c.id] > 0);
    if (c.boosting) c.fuel = Math.max(0, c.fuel - DT);
    let steer = clamp(Number.isFinite(drive.steer) ? drive.steer : 0, -1, 1);
    // Launch guidance fades smoothly after the first charge; a light edge nudge remains.
    // This applies to every driver and never overrides deliberate steering.
    const r = Math.hypot(c.x, c.z);
    const radial =
      r > 0.01 ? (Math.sin(c.a) * c.x - Math.cos(c.a) * c.z) / r : 0;
    if (!game.config.walls && Math.abs(steer) < 0.15 && c.freeze <= 0) {
      let target: number | null = null;
      if (r > info.outer - 7) {
        const side = Math.sin(c.a) * c.z + Math.cos(c.a) * c.x >= 0 ? 1 : -1;
        const pull = clamp((r - (info.outer - 8)) * 0.14, 0.15, 1.1);
        target = Math.atan2(c.z * side - c.x * pull, c.x * side + c.z * pull);
      }
      if (info.inner && r < info.inner + 8 && radial < -0.05)
        target = Math.atan2(c.x - c.z, -c.z - c.x);
      if (target !== null) {
        const assistance = 0.1 + 0.55 * clamp((26 - game.time) / 12, 0, 1);
        steer += clamp(angle(target - c.a), -assistance, assistance);
      }
    }
    if (c.freeze <= 0)
      c.a = angle(c.a + steer * (c.boosting ? 1.6 : 2.05) * DT);
    const level = LEVELS[game.config.arena];
    const speed =
      c.freeze > 0
        ? 0
        : c.hp <= 0
          ? 1.65
          : (c.boosting
              ? 21
              : 12 +
                (c.id
                  ? Math.sin(c.id * 7.1) * 1.3 +
                    Math.sin(game.time * 0.73 + c.id * 1.8) * 1.8
                  : 0)) *
            level.speed *
            s.pace[c.id]!;
    const grip = level.grip;
    const blend = 1 - Math.exp(-grip * DT);
    const kx = s.kickX[c.id]!,
      kz = s.kickZ[c.id]!;
    const decay = Math.exp(-1.7 * DT);
    c.vx += (Math.sin(c.a) * speed - (c.vx - kx)) * blend + kx * (decay - 1);
    c.vz += (-Math.cos(c.a) * speed - (c.vz - kz)) * blend + kz * (decay - 1);
    s.kickX[c.id] = kx * decay;
    s.kickZ[c.id] = kz * decay;
    if (c.freeze > 0) {
      c.vx *= 0.86;
      c.vz *= 0.86;
    }
    c.x += c.vx * DT;
    c.z += c.vz * DT;
  }
  for (const c of game.cars)
    if (!c.fallen && s.magnets[c.id]! > 0)
      for (const e of game.cars) {
        const dx = c.x - e.x,
          dz = c.z - e.z,
          d = Math.hypot(dx, dz);
        if (!e.fallen && e.team !== c.team && e.ghost <= 0 && d < 19 && d > 2) {
          e.vx += (dx / d) * 11 * DT;
          e.vz += (dz / d) * 11 * DT;
        }
      }
  for (let i = 0; i < game.cars.length; i++)
    for (let j = i + 1; j < game.cars.length; j++) {
      const a = game.cars[i]!,
        b = game.cars[j]!,
        key = `${i}:${j}`;
      const dx = b.x - a.x,
        dz = b.z - a.z,
        dist = Math.hypot(dx, dz);
      if (
        a.fallen ||
        b.fallen ||
        a.ghost > 0 ||
        b.ghost > 0 ||
        dist > RADIUS * 2 + 0.4
      ) {
        s.contacts.delete(key);
        continue;
      }
      if (dist >= RADIUS * 2) continue;
      if (!s.contacts.has(key)) {
        // Snapshot sources so each ram uses its condition at the start of contact.
        const ahp = a.hp,
          bhp = b.hp;
        damage(game, a, b, bhp);
        damage(game, b, a, ahp);
        s.recover[a.id] = game.time + 1.1 + (a.id % 3) * 0.2;
        s.recover[b.id] = game.time + 1.1 + (b.id % 3) * 0.2;
        s.contacts.add(key);
      }
      const nx = dist > 0.001 ? dx / dist : 1,
        nz = dist > 0.001 ? dz / dist : 0;
      const aFront = Math.sin(a.a) * nx - Math.cos(a.a) * nz >= 0.5;
      const bFront = -Math.sin(b.a) * nx + Math.cos(b.a) * nz >= 0.5;
      const overlap = (3 - dist) / 2 + 0.005;
      a.x -= nx * overlap;
      a.z -= nz * overlap;
      b.x += nx * overlap;
      b.z += nz * overlap;
      const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (closing > -0.4) {
        const headOn = aFront && bFront;
        const impulse = Math.min(
          headOn ? 26 : 20,
          Math.max(headOn ? 7 : 3, closing * 0.9 + 2),
        );
        const forceA =
          impulse * (bFront && !aFront ? 1.4 : aFront && !bFront ? 0.35 : 1);
        const forceB =
          impulse * (aFront && !bFront ? 1.4 : bFront && !aFront ? 0.35 : 1);
        a.vx -= nx * forceA;
        a.vz -= nz * forceA;
        b.vx += nx * forceB;
        b.vz += nz * forceB;
        s.kickX[a.id]! -= nx * forceA;
        s.kickZ[a.id]! -= nz * forceA;
        s.kickX[b.id]! += nx * forceB;
        s.kickZ[b.id]! += nz * forceB;
      }
    }
  for (const c of game.cars) {
    if (c.fallen) continue;
    const r = Math.hypot(c.x, c.z);
    if (game.config.walls) {
      const edge =
        r > info.outer - RADIUS
          ? info.outer - RADIUS
          : info.inner && r < info.inner + RADIUS
            ? info.inner + RADIUS
            : null;
      if (edge !== null) {
        const nx = r > 0.001 ? c.x / r : 1,
          nz = r > 0.001 ? c.z / r : 0;
        c.x = nx * edge;
        c.z = nz * edge;
        const radial = c.vx * nx + c.vz * nz;
        if (
          (edge === info.outer - RADIUS && radial > 0) ||
          (edge === info.inner + RADIUS && radial < 0)
        ) {
          c.vx -= nx * radial * 1.65;
          c.vz -= nz * radial * 1.65;
        }
      }
    } else if (r > info.outer + 0.8 || (info.inner && r < info.inner - 0.7)) {
      c.fallen = true;
      c.boosting = false;
      c.fuel = 0;
      event(game, c, "fall");
    }
  }
  const teams = new Set(
    game.cars.filter((c) => !c.fallen && c.hp > 0).map((c) => c.team),
  );
  if (teams.size <= 1) game.winner = teams.size === 0 ? -1 : [...teams][0]!;
}
