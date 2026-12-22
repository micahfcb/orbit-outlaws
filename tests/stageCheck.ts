/** Measures a stage against the layout rules. Returns what is wrong, in words. */
import type { Point } from "../src/sim/stage.ts";
import { towardRoom } from "../src/sim/ground.ts";
import { CLIMB, OVERHANG, RADIUS } from "../src/sim/rules.ts";
import { blend, floorAfter } from "../src/sim/stages/build.ts";
import { builtOf, startsOf } from "../src/sim/stages/index.ts";
import { heightAt } from "../src/sim/stages/lookup.ts";
import { area } from "../src/sim/stages/trace.ts";
import type { Arena } from "../src/sim/types.ts";

/** Square metres of the round floors that the stages replaced. The new ones are about twice as large. */
const ROUND_FLOOR: Record<Arena, number> = {
  lava: 4156,
  ice: 4536,
  crumble: 4536,
  solar: 4738,
  glacier: 5228,
  meteor: 2827,
  reactor: 2969,
  comet: 6648,
  eclipse: 5768,
  core: 5941,
  frost: 5027,
  void: 4072,
};

/** Half of the narrowest gap a route may have, with half a grid step of slack. */
const NARROW = 6.6;
const DEG = 180 / Math.PI;

export function measure(arena: Arena) {
  const built = builtOf(arena);
  const { stage, layout } = built;
  const { grid: g, solids, ledges, lanes, outlines } = stage;
  const wrong: string[] = [];
  const say = (ok: boolean, text: string) => void (ok || wrong.push(text));
  const X = (i: number) => g.x0 + (i % g.nx) * g.step,
    Z = (i: number) => g.z0 + Math.floor(i / g.nx) * g.step;
  const near = (points: Point[], x: number, z: number) => {
    let d = 1e9;
    for (const [px, pz] of points) d = Math.min(d, Math.hypot(px - x, pz - z));
    return d;
  };
  /** Distance from the outside of a solid. */
  const fromSolid = (s: (typeof solids)[number], x: number, z: number) => {
    const dx = x - s.x,
      dz = z - s.z;
    if (s.shape === "round") return Math.hypot(dx, dz) - s.hx;
    const px = Math.abs(dx * Math.cos(s.a) + dz * Math.sin(s.a)) - s.hx,
      pz = Math.abs(dz * Math.cos(s.a) - dx * Math.sin(s.a)) - s.hz;
    return (
      Math.hypot(Math.max(px, 0), Math.max(pz, 0)) +
      Math.min(Math.max(px, pz), 0)
    );
  };
  const rimOf = (s: (typeof solids)[number]): Point[] =>
    Array.from({ length: 24 }, (_, k) => {
      const t = (k / 24) * Math.PI * 2,
        c = Math.cos(t),
        n = Math.sin(t);
      const q = s.shape === "round" ? 1 : Math.max(Math.abs(c), Math.abs(n));
      const lx = (c / q) * s.hx,
        lz = (n / q) * s.hz;
      return [
        s.x + lx * Math.cos(s.a) - lz * Math.sin(s.a),
        s.z + lx * Math.sin(s.a) + lz * Math.cos(s.a),
      ];
    });
  const edgeOf = (field: Float32Array, x: number, z: number) =>
    field[
      Math.round((z - g.z0) / g.step) * g.nx + Math.round((x - g.x0) / g.step)
    ];

  /** Connected parts of the grid points that pass a test, biggest first. */
  const parts = (pass: (i: number) => boolean) => {
    const seen = new Uint8Array(g.edge.length),
      out: number[][] = [];
    for (let first = 0; first < seen.length; first++) {
      if (seen[first] || !pass(first)) continue;
      const part = [first];
      seen[first] = 1;
      for (let k = 0; k < part.length; k++)
        for (const j of [
          part[k] - 1,
          part[k] + 1,
          part[k] - g.nx,
          part[k] + g.nx,
        ])
          if (j >= 0 && j < seen.length && !seen[j] && pass(j)) {
            seen[j] = 1;
            part.push(j);
          }
      out.push(part);
    }
    return out.sort((a, b) => b.length - a.length);
  };

  // Size and shape.
  const floorSize = g.edge.filter((e) => e > 0).length * g.step ** 2;
  const ratio = floorSize / ROUND_FLOOR[arena];
  const b = stage.bounds,
    long = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  say(
    ratio >= 1.6 && ratio <= 2.5,
    `area is ${ratio.toFixed(2)} x the old one`,
  );
  say(long >= 100 && long <= 150.5, `${long.toFixed(0)} m long`);
  const outer = outlines.filter((o) => o.kind === "outer");
  say(outer.length === 1, `${outer.length} separate floors`);
  const line = outer[0].points;
  let around = 0;
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length];
    around += Math.hypot(p[0] - q[0], p[1] - q[1]);
  });
  const roundness = (4 * Math.PI * area(line)) / around ** 2;
  say(roundness < 0.91, `outline is ${roundness.toFixed(2)} round`);
  for (const o of outlines)
    say(
      o.points.every(([x, z], i) => {
        const n = o.points[(i + 1) % o.points.length];
        const l = Math.hypot(n[0] - x, n[1] - z);
        return (
          layout.floor(x + ((n[1] - z) / l) * 1.2, z - ((n[0] - x) / l) * 1.2) >
          0
        );
      }),
      `${o.kind} line has its floor on the wrong side`,
    );

  // Ledges as walls: ramps are the only way up.
  const ledgePoints = ledges.flat();
  const toLedge = g.edge.map((_, i) => near(ledgePoints, X(i), Z(i)));
  let steepest = 0;
  const narrowest: number[] = [];
  const count = layout.falls?.length ?? 0;
  for (let fallen = 0; fallen <= count; fallen++) {
    const { edge } = floorAfter(built, fallen),
      when = fallen ? `after collapse ${fallen}: ` : "";
    const whole = parts((i) => edge[i] > 0);
    say(whole.length === 1, `${when}floor in ${whole.length} parts`);
    // One road net, wide enough everywhere, up and down the ramps.
    const width = (least: number) =>
      parts((i) => edge[i] > least && toLedge[i] > least).filter(
        (p) => p.length > 14,
      ).length;
    let least = NARROW;
    while (least > 2 && width(least) > 1) least -= 0.4;
    narrowest.push(least);
    say(
      least === NARROW,
      `${when}a route is only ${(least * 2).toFixed(0)} m wide`,
    );
    // Every place is close to where a car can turn round.
    const open = [...edge.keys()].filter((i) => edge[i] >= 6);
    const grid = new Set(open);
    let pocket: Point | null = null;
    for (const i of whole[0]) {
      let ok = false;
      for (let dz = -9; dz <= 9 && !ok; dz++)
        for (let dx = -9; dx <= 9 && !ok; dx++)
          ok = dx * dx + dz * dz <= 84 && grid.has(i + dz * g.nx + dx);
      if (!ok) pocket = [X(i), Z(i)];
    }
    say(!pocket, `${when}pocket at ${pocket?.map(Math.round)}`);
    // A narrow part must lead somewhere: a dead end needs room to turn.
    const wide = open.filter((i) => edge[i] >= 11.4);
    const roomy = new Uint8Array(edge.length);
    for (const i of wide)
      for (let dz = -12; dz <= 12; dz++)
        for (let dx = -12; dx <= 12; dx++)
          if (dx * dx + dz * dz <= 144) roomy[i + dz * g.nx + dx] = 1;
    for (const part of parts((i) => edge[i] > NARROW && !roomy[i])) {
      if (part.length < 30) continue;
      const mouth = new Set<number>();
      for (const i of part)
        for (const j of [i - 1, i + 1, i - g.nx, i + g.nx])
          if (roomy[j] && edge[j] > NARROW) mouth.add(j);
      const mouths = parts((i) => {
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++)
            if (mouth.has(i + dz * g.nx + dx)) return true;
        return false;
      }).length;
      say(
        mouths > 1,
        `${when}narrow dead end at ${Math.round(X(part[0]))}, ${Math.round(Z(part[0]))}`,
      );
    }
  }

  // A narrow strip between a wall and the edge: the wall pushes a car out over the edge, but
  // not far enough to fall.
  const caught: Point[] = [];
  /** The way out of the wall that touches a car, or null. Never far from straight outward. */
  const wall = (x: number, z: number): Point | null => {
    const top = heightAt(stage, x, z) + CLIMB + RADIUS * 0.3;
    let nx = 0,
      nz = 0;
    for (let k = 0; k < 8; k++) {
      const c = Math.cos((k * Math.PI) / 4),
        n = Math.sin((k * Math.PI) / 4);
      if (heightAt(stage, x + c * RADIUS, z + n * RADIUS) < top) continue;
      nx -= c;
      nz -= n;
    }
    const l = Math.hypot(nx, nz),
      { x: ix, z: iz } = towardRoom(g, g.edge, x, z);
    return l > 0.01 && nx * ix + nz * iz < -0.8 * l ? [nx / l, nz / l] : null;
  };
  for (let i = 0; i < g.edge.length; i++) {
    if (g.edge[i] < -OVERHANG || g.edge[i] > 0.6) continue;
    let x = X(i),
      z = Z(i),
      way = wall(x, z);
    if (!way) continue;
    for (let k = 0; k < 20 && way; k++) {
      x += way[0] * 0.1;
      z += way[1] * 0.1;
      way = wall(x, z);
    }
    const rest = blend(g, g.edge, x, z);
    if (rest > -OVERHANG && rest < 0) caught.push([X(i), Z(i)]);
  }
  say(caught.length < 3, `a wall holds cars over the edge at ${caught[0]}`);

  // Slopes, measured on one level at a time.
  let steep: Point = [0, 0];
  for (let i = 0; i < g.edge.length; i++) {
    if (g.edge[i] < 0.5) continue;
    const x = X(i),
      z = Z(i),
      r = built.region(x, z);
    const rise = (dx: number, dz: number) =>
      built.region(x + dx, z + dz) === r
        ? (built.height(x + dx, z + dz) - built.height(x, z)) / 0.4
        : 0;
    const s = Math.atan(Math.hypot(rise(0.4, 0), rise(0, 0.4))) * DEG;
    if (s > steepest) {
      steepest = s;
      steep = [x, z];
    }
  }
  say(steepest <= 17, `slope of ${steepest.toFixed(1)} degrees at ${steep}`);
  const drops = ledgePoints.length
    ? ledges.map((l) => {
        let most = 0;
        for (let i = 1; i < l.length; i++) {
          const [x, z] = l[i],
            [px, pz] = l[i - 1];
          const n = Math.hypot(x - px, z - pz) || 1,
            nx = (z - pz) / n,
            nz = -(x - px) / n;
          const by =
            built.height(x + nx * 0.6, z + nz * 0.6) -
            built.height(x - nx * 0.6, z - nz * 0.6);
          most = Math.max(most, by);
        }
        return most;
      })
    : [];
  for (const d of drops)
    say(d > 0.3 && d <= 4.1, `a drop of ${d.toFixed(1)} m`);
  // Room to land and to steer below every ledge.
  for (const l of ledges)
    for (let i = 1; i < l.length; i += 3) {
      const [x, z] = l[i],
        [px, pz] = l[i - 1];
      const n = Math.hypot(x - px, z - pz) || 1,
        ox = -(z - pz) / n,
        oz = (x - px) / n;
      const high = built.height(x - ox, z - oz) - built.height(x + ox, z + oz);
      if (high < 1.2) continue;
      say(
        layout.floor(x + ox * 11, z + oz * 11) > 0,
        `no room to land below the ledge at ${Math.round(x)}, ${Math.round(z)}`,
      );
    }

  // Solids.
  solids.forEach((s, k) => {
    const name = `${s.style} at ${Math.round(s.x)}, ${Math.round(s.z)}`;
    const rim = rimOf(s);
    const edge = Math.min(...rim.map(([x, z]) => edgeOf(g.edge, x, z)));
    // Clear of the edge, or right on it as a rail.
    say(edge >= 7.6 || edge < 0.3, `${name}: ${edge.toFixed(1)} m to the edge`);
    const ledge = Math.min(...rim.map(([x, z]) => near(ledgePoints, x, z)));
    say(ledge >= 7.6, `${name}: ${ledge.toFixed(1)} m to a ledge`);
    for (const o of solids.slice(k + 1)) {
      const gap = Math.min(...rim.map(([x, z]) => fromSolid(o, x, z)));
      say(gap >= 7.8 || gap < 0.3, `${name}: gap of ${gap.toFixed(1)} m`);
    }
  });
  for (const p of stage.pads) {
    const name = `pad at ${Math.round(p.x)}, ${Math.round(p.z)}`;
    say(edgeOf(g.edge, p.x, p.z) > 6, `${name} is at the edge`);
    // It must not drive anybody into a wall or straight off the floor.
    let before = heightAt(stage, p.x, p.z);
    for (let along = 1; along <= 22; along++) {
      const x = p.x + Math.sin(p.a) * along,
        z = p.z - Math.cos(p.a) * along,
        y = heightAt(stage, x, z);
      say(y - before < 0.8, `${name} drives into a ledge`);
      say(edgeOf(g.edge, x, z) > 2, `${name} drives off the floor`);
      say(
        solids.every((o) => fromSolid(o, x, z) > 1.5 || o.bouncy),
        `${name} drives into a solid`,
      );
      before = y;
    }
  }

  // Lanes stay clear of everything but ledges, which they may jump.
  for (const lane of lanes)
    for (const [x, z] of lane) {
      const e = edgeOf(g.edge, x, z);
      const s = Math.min(99, ...solids.map((o) => fromSolid(o, x, z)));
      if (e < 6 || s < 2.4)
        wrong.push(
          `lane at ${Math.round(x)}, ${Math.round(z)}: edge ${e.toFixed(1)}, solid ${s.toFixed(1)}`,
        );
    }

  // Starts.
  const starts = startsOf(arena);
  say(starts.length === 8, `${starts.length} starts`);
  const facts = starts.map((s, k) => {
    const name = `start ${k}`;
    let run = 0;
    while (run < 60) {
      const x = s.x + Math.sin(s.a) * run,
        z = s.z - Math.cos(s.a) * run;
      if (
        edgeOf(g.edge, x, z) < 1.5 ||
        solids.some((o) => fromSolid(o, x, z) < 2) ||
        (run > 0 && near(ledgePoints, x, z) < 1)
      )
        break;
      run++;
    }
    say(run >= 20, `${name} has only ${run} m of clear road`);
    const room = Math.min(
      edgeOf(g.edge, s.x, s.z),
      ...solids.map((o) => fromSolid(o, s.x, s.z)),
    );
    say(room >= 5, `${name} has ${room.toFixed(1)} m of room`);
    const others = starts.map((o, j) =>
      j === k ? 999 : Math.hypot(o.x - s.x, o.z - s.z),
    );
    say(Math.min(...others) >= 8, `${name} is too close to another`);
    const rivals = others.filter((_, j) => j < 4 !== k < 4);
    // Nobody looks into the nose of a rival at the start.
    starts.forEach((o, j) => {
      const ahead = (o.x - s.x) * Math.sin(s.a) - (o.z - s.z) * Math.cos(s.a);
      if (j < 4 !== k < 4 && ahead > others[j]! * 0.85)
        say(others[j]! >= 20, `${name} has rival ${j} close in front`);
    });
    return { run, room, rival: Math.min(...rivals) };
  });
  const mean = (from: number, key: "run" | "room" | "rival") =>
    facts.slice(from, from + 4).reduce((sum, f) => sum + f[key], 0) / 4;
  for (const key of ["room", "rival"] as const) {
    const [one, two] = [mean(0, key), mean(4, key)];
    say(
      Math.abs(one - two) / Math.max(one, two) < 0.15,
      `teams differ in ${key}: ${one.toFixed(0)} and ${two.toFixed(0)}`,
    );
  }
  const rival = Math.min(...facts.map((f) => f.rival));
  say(rival >= 12 && rival <= 72, `nearest rival at ${rival.toFixed(0)} m`);

  return {
    wrong: [...new Set(wrong)],
    ratio,
    long,
    roundness,
    steepest,
    drop: Math.max(0, ...drops),
    narrowest: Math.min(...narrowest) * 2,
    floorSize,
    rival,
  };
}

/** How much of two floors is the same when laid over each other, 0 to 1. */
export function likeness(a: Arena, b: Arena) {
  const N = 48;
  const mask = (arena: Arena) => {
    const { stage, layout } = builtOf(arena);
    const { minX, maxX, minZ, maxZ } = stage.bounds;
    const size = Math.max(maxX - minX, maxZ - minZ);
    return (u: number, v: number) =>
      layout.floor(
        (minX + maxX) / 2 + (u / N - 0.5) * size,
        (minZ + maxZ) / 2 + (v / N - 0.5) * size,
      ) > 0;
  };
  const p = mask(a),
    q = mask(b);
  let best = 0;
  for (const [fx, fz] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ]) {
    let same = 0,
      any = 0;
    for (let v = 0; v <= N; v++)
      for (let u = 0; u <= N; u++) {
        const one = p(u, v),
          two = q(fx ? N - u : u, fz ? N - v : v);
        if (one && two) same++;
        if (one || two) any++;
      }
    best = Math.max(best, same / any);
  }
  return best;
}
