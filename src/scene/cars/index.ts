import * as T from "three";
import type { Game } from "../../sim/types";
import { CAR_COUNT } from "../contract";
import type { Part, PartContext, PartFrame, Tier } from "../contract";
import { disposeObject } from "../dispose";
import { knock } from "../knock";
import { createAtlas } from "./atlas";
import { createCockpit } from "./cockpit";
import { createFlames, createIce, createMagnets, createRings, createShields, createSigns, fillWrapped } from "./effects";
import { createGarage } from "./garage";
import { createLiteGeometry, createLiteLight, createLiteMaterial, createSeenMaterial, lightLite } from "./lite";
import { createCarMaterial, createCarUniforms, dressCar } from "./material";
import { buildModel } from "./models";
import { CarMotion, FALL_SECONDS, smooth } from "./motion";
import { MODEL_COUNT, SOLO_COLORS, TEAM_CORAL, TEAM_CYAN } from "./slots";

const wrap = (n: number) => ((n % MODEL_COUNT) + MODEL_COUNT) % MODEL_COUNT;
const tail = new T.Vector3();
type Built = ReturnType<typeof buildModel>;
type Racer = {
  uniforms: ReturnType<typeof createCarUniforms>;
  motion: CarMotion;
  /** Near and far bodies, the ghost and the windows. Only one body shows at a time. */
  near: T.Mesh;
  far: T.Mesh;
  ghost: T.Mesh;
  glass: T.Mesh;
  /** The materials of the rich tiers, and the small programs of the low one. */
  rich: Record<"body" | "ghost" | "glass", T.Material>;
  low: Record<"body" | "ghost" | "glass", T.Material>;
  /** Its shape through whatever covers it. Only the followed car shows it. */
  seen: T.Material;
  /** The geometry of its model is in place. */
  ready: boolean;
  close: boolean;
  danger: number;
};

/** The eight racers, the driver's seat and the garage display. */
export function createCarsPart(context: PartContext): Part {
  const { shared, renderer } = context;
  const root = new T.Group();
  const atlas = createAtlas(Math.min(4, renderer.capabilities.getMaxAnisotropy()));
  const flames = createFlames(shared);
  const garage = createGarage(context, atlas, flames, (m) => near[m]?.body ?? farModel(m).body);
  const battle = new T.Group();
  root.add(garage.root, battle, flames.object);

  const blank = new T.BufferGeometry();
  const liteLight = createLiteLight();
  const racers: Racer[] = Array.from({ length: CAR_COUNT }, (_, i) => {
    const uniforms = createCarUniforms(atlas, shared);
    const rich = {
      body: createCarMaterial(uniforms, "full"),
      ghost: createCarMaterial(uniforms, "ghost"),
      glass: createCarMaterial(uniforms, "glass"),
    };
    const low = {
      body: createLiteMaterial(uniforms, liteLight, "body"),
      ghost: createLiteMaterial(uniforms, liteLight, "ghost"),
      glass: createLiteMaterial(uniforms, liteLight, "glass"),
    };
    const mesh = (m: T.Material, order = 0) => {
      const o = new T.Mesh(blank, m);
      o.matrixAutoUpdate = false;
      o.renderOrder = order;
      battle.add(o);
      return o;
    };
    return {
      uniforms, rich, low,
      seen: createSeenMaterial(uniforms),
      motion: new CarMotion(uniforms, i, i),
      near: mesh(rich.body),
      far: mesh(rich.body),
      ghost: mesh(rich.ghost, 5),
      glass: mesh(rich.glass, 6),
      ready: false,
      close: false,
      danger: 0,
    };
  });
  const motions = racers.map((r) => r.motion);
  const rings = createRings(shared),
    signs = createSigns(shared),
    shields = createShields(shared),
    ice = createIce(shared),
    magnets = createMagnets(shared);
  battle.add(rings.object, signs.object, shields.object, ice.object, magnets.object);
  // One draw, after the stage and all cars.
  const seen = new T.Mesh(blank, racers[0].seen);
  seen.matrixAutoUpdate = seen.frustumCulled = false;
  seen.renderOrder = 3;
  battle.add(seen);
  // Never draws. It gets the small body program ready on the high tier, for cars that are opened.
  const spare = new T.Mesh(blank, racers[0].low.body);
  battle.add(spare);
  const speed = { value: 0 };
  const seat = createCarUniforms(atlas, shared);
  dressCar(seat, 0, TEAM_CYAN, false, 0);
  seat.uNeon.value = 0.22;
  const cockpit = createCockpit(seat, speed, liteLight);
  /** Whose paint the driver's seat wears now. */
  let seatOf = -1;
  battle.add(cockpit.root);

  // Models are built one at a time in idle moments, also when Play is pressed right after the page
  // opened. A car appears as soon as its model is there. The low tier never needs the near ones.
  const near: (Built | null)[] = Array(MODEL_COUNT).fill(null),
    far: (Built | null)[] = Array(MODEL_COUNT).fill(null);
  /** The models in the order in which the round needs them: the player's own first. */
  let order = Array.from({ length: MODEL_COUNT }, (_, m) => m),
    fitted = true,
    timer = 0,
    disposed = false;
  const isLow = () => context.quality().tier === "low";
  function raceModel(m: number, detail: 0 | 1) {
    const b = buildModel(m, detail);
    b.body = createLiteGeometry(b.body);
    if (b.glass) b.glass = createLiteGeometry(b.glass);
    return b;
  }
  const farModel = (m: number) => (far[m] ??= raceModel(m, 0));
  const missing = () => ({
    b: order.find((m) => !far[m]) ?? -1,
    a: isLow() ? -1 : (order.find((m) => !near[m]) ?? -1),
  });
  function warm() {
    if (disposed) return;
    const { a, b } = missing();
    if (b >= 0) farModel(b);
    else if (a >= 0) near[a] = raceModel(a, 1);
    if (!fitted) fitRoster();
    // The engine waits for this mark before it prepares a round, so nothing is built in one lump.
    const { a: moreNear, b: moreFar } = missing();
    root.userData.building = moreNear >= 0 || moreFar >= 0;
    // Never build a hero during a round: that would cost a frame.
    const idle = a < 0 && b < 0 && (!garage.root.visible || !garage.warm());
    // Keep looking now and then: a device that earns a richer tier needs the near models too.
    timer = window.setTimeout(warm, !fitted ? 0 : idle ? 500 : 30);
  }
  root.userData.building = true;
  timer = window.setTimeout(warm, 400);

  let dressedFor: Tier | "" = "",
    litGame: Game | null = null,
    rosterKey = "",
    synced: Game | null = null;

  function syncRoster(game: Game) {
    if (game !== synced) for (const r of racers) r.motion.reset();
    synced = game;
    const vehicle = wrap(game.config.vehicle ?? 0);
    const key = `${game.config.teams}/${vehicle}`;
    if (key === rosterKey) return;
    rosterKey = key;
    racers.forEach((r, i) => {
      const m = (i + vehicle) % MODEL_COUNT;
      r.motion.model = m;
      r.ready = false;
      const team = game.cars[i]?.team ?? i;
      const color = game.config.teams ? (team === 0 ? TEAM_CYAN : TEAM_CORAL) : SOLO_COLORS[i];
      dressCar(r.uniforms, m, color, i !== 0 && (!game.config.teams || team !== (game.cars[0]?.team ?? 0)), i);
      r.uniforms.uDrive.value.w = 0;
    });
    seatOf = -1;
    order = racers.map((r) => r.motion.model);
    fitRoster();
    if (fitted) return;
    clearTimeout(timer);
    root.userData.building = true;
    timer = window.setTimeout(warm, 0);
  }
  /** Gives each racer the model it drives, as far as the models are built. */
  function fitRoster() {
    fitted = true;
    for (const r of racers) {
      const b = far[r.motion.model],
        a = near[r.motion.model];
      if (!b || (!a && !isLow())) fitted = false;
      if (!b) continue;
      r.far.geometry = r.ghost.geometry = b.body;
      r.near.geometry = a?.body ?? b.body;
      r.glass.geometry = (isLow() ? b.glass : (a?.glass ?? b.glass)) ?? blank;
      if (!r.ready) b.pivots.forEach((p, k) => r.uniforms.uPivot.value[k].copy(p));
      r.ready = true;
    }
  }

  /** How well car `a` is placed to ram the rear of car `b`, 0 to 1. Mirrors the hit rule of the simulation. */
  function linedUp(a: CarMotion, b: CarMotion) {
    const dx = a.x - b.x,
      dz = a.z - b.z,
      d = Math.hypot(dx, dz) || 1;
    const behind = (-dx * Math.sin(b.heading) + dz * Math.cos(b.heading)) / d;
    const aimed = (-dx * Math.sin(a.heading) + dz * Math.cos(a.heading)) / d;
    // A rival on another level cannot be rammed.
    const level = smooth(2.4, 1.2, Math.abs(a.y - b.y) - d * 0.3);
    return smooth(0.25, 0.7, behind) * smooth(0.45, 0.92, aimed) * smooth(24, 8, d) * level;
  }

  /**
   * How much of the line from the lens to the followed car goes through a round thing at `m`, 0 to 1.
   * `inner` = metres from its middle that cover the car for sure, `outer` = that leave it free.
   */
  function between(lens: T.Vector3, own: CarMotion, m: CarMotion, inner: number, outer: number) {
    const lx = own.x - lens.x, ly = own.y + 0.6 - lens.y, lz = own.z - lens.z,
      mx = m.x - lens.x, my = m.y + 0.6 - lens.y, mz = m.z - lens.z,
      l = Math.hypot(lx, ly, lz) || 1;
    const along = (mx * lx + my * ly + mz * lz) / l;
    if (along < -1 || along > l - 0.6) return 0;
    const off = Math.sqrt(Math.max(0, mx * mx + my * my + mz * mz - along * along));
    return smooth(outer, inner, off);
  }

  function updateBattle(frame: PartFrame) {
    const { game, poses, heights, view, focus, clock, reduced, camera, events, dt, quality } = frame;
    for (const e of events) {
      motions[e.id]?.react(e, reduced);
      if (e.sourceId !== undefined && e.kind !== "fall") motions[e.sourceId]?.react({ ...e, id: e.sourceId, sourceId: undefined }, reduced);
    }
    const followed = game.cars[focus] ? focus : 0;
    const seated = view === "cockpit";
    for (let i = 0; i < CAR_COUNT; i++) {
      const c = game.cars[i],
        r = racers[i];
      if (!c) continue;
      r.motion.update(c, poses[i * 3], heights[i], poses[i * 3 + 1], poses[i * 3 + 2], dt, clock, reduced);
    }
    const hunter = motions[followed],
      own = game.cars[followed];
    let best = -1,
      bestAim = 0.12;
    const low = quality.tier === "low";
    if (quality.tier !== dressedFor) {
      // Another tier: other programs, and the windows of the other model.
      dressedFor = quality.tier;
      cockpit.dress(quality.tier === "high");
      for (const r of racers) {
        const set = low ? r.low : r.rich;
        r.ghost.material = set.ghost;
        r.glass.material = set.glass;
      }
      fitRoster();
    }
    if (litGame !== game) {
      litGame = game;
      lightLite(liteLight, game.config.arena, shared.uSun.value);
    }
    for (let i = 0; i < CAR_COUNT; i++) {
      const c = game.cars[i],
        r = racers[i],
        m = r.motion,
        u = r.uniforms;
      if (!c) continue;
      const ghost = c.ghost > 0 && !c.fallen;
      m.visible = r.ready && m.fall < FALL_SECONDS && !(ghost && i !== 0);
      // From the driver's seat the cockpit stands in for the whole car.
      const inside = seated && i === followed && m.fall < 0;
      let covers = view === "chase" && i !== followed && hunter.fall < 0 ? between(camera.position, hunter, m, m.shield > 0.1 ? 2.2 : 1.3, m.shield > 0.1 ? 3.2 : 2.1) : 0;
      // From the driver's seat a car at the bumper would fill the windscreen. The floor stays in view.
      if (seated && i !== followed)
        covers = Math.max(covers, 0.9 * smooth(5.4, 3.8, Math.hypot(m.x - camera.position.x, m.z - camera.position.z)));
      // A knockout can throw a car right past the lens.
      const flying = knock.cars[i];
      const thrown = flying.kind === "fly" && view !== "menu";
      if (thrown)
        covers = Math.max(covers, smooth(8.5, 5.2, Math.hypot(m.x + flying.x - camera.position.x, m.y + flying.y - camera.position.y, m.z + flying.z - camera.position.z)) * 1.33);
      m.veil += (0.75 * covers - m.veil) * (1 - Math.exp(-dt * (thrown ? 22 : 11)));
      if (m.veil < 0.02 && !covers) m.veil = 0;
      u.uVeil.value = m.veil;
      // The full paint costs as much as the whole floor, so only the high tier has it.
      r.near.material = r.far.material = quality.tier === "high" && !m.veil ? r.rich.body : r.low.body;

      // Rear targets: a rival calls louder the better the followed car is lined up.
      let call = 0;
      const foe = c.team !== own.team;
      // A car that still reels from a blow does not call for the next one.
      if (foe && c.hp > 0 && m.visible && m.fall < 0 && knock.cars[i].kind === "none") {
        const aim = own.hp > 0 && !own.fallen ? linedUp(hunter, m) : 0;
        call = c.shield > 0 || ghost ? 0 : 0.16 + 0.84 * aim;
        if (call > 0 && aim > bestAim) {
          bestAim = aim;
          best = i;
        }
      } else if (i === followed && c.hp > 0) {
        let threat = 0;
        for (let k = 0; k < CAR_COUNT; k++) {
          const e = game.cars[k];
          if (e && e.team !== c.team && !e.fallen && e.hp > 0) threat = Math.max(threat, linedUp(motions[k], m));
        }
        r.danger += (threat - r.danger) * (1 - Math.exp(-dt * 8));
        call = r.danger;
      }
      u.uGlow.value.z = call;
      u.uTargetFace.value = foe || (i === followed && call > 0.35) ? 1 : 0;

      const d = Math.hypot(camera.position.x - m.x, camera.position.z - m.z);
      r.close = quality.tier === "high" ? d < (r.close ? 24 : 21) : !low && (i === followed || d < (r.close ? 12 : 10));
      u.uDrive.value.w = inside ? 1 : 0;
      r.near.visible = m.visible && !ghost && !inside && r.close;
      r.far.visible = m.visible && !ghost && !inside && !r.close;
      r.ghost.visible = m.visible && !inside && ghost;
      r.glass.visible = m.visible && !ghost && !inside && m.veil < 0.3 && r.glass.geometry !== blank && (low ? i === followed : r.close);
      for (const o of [r.near, r.far, r.ghost, r.glass]) {
        o.matrix.copy(m.world);
        o.matrixWorldNeedsUpdate = true;
      }

      const grounded = m.visible && m.fall < 0;
      // Higher above the floor, shadow and light grow weaker and the ring closes.
      const near = 1 / (1 + m.lift * 0.45);
      shared.uCarPose.value[i].set(m.x, m.z, m.heading + m.turn, grounded && !ghost ? near : 0);
      shared.uCarHeight.value[i] = m.y;
      const team = u.uTeam.value;
      const strength = c.hp <= 0 ? 0.18 : (1 + m.boost * 0.9) * (c.freeze > 0 ? 0.3 : 1);
      shared.uCarGlow.value[i].set(team.r, team.g, team.b, grounded ? strength * near : 0);

      rings.place.setXYZW(i, m.x, m.z, m.heading, grounded && !inside ? 0.45 + 0.55 * near : 0);
      rings.look.setXYZW(i, u.uIdentity.value.w, i === followed ? 1 : 0, (ghost ? 0.4 : i === followed ? 1 : 0.8) * near, c.hp <= 0 ? 1 : 0);
      rings.tint.setXYZ(i, team.r, team.g, team.b);

      const k = m.model;
      flames.uniforms.uBody.value[k].copy(m.bodyWorld);
      flames.uniforms.uTint.value[k].copy(team);
      const burn = !m.visible || inside || c.hp <= 0 || c.freeze > 0 ? 0 : ghost ? 0.4 : m.fall >= 0 ? 0.5 : 1 - m.veil;
      flames.uniforms.uPower.value[k].set(m.boost, burn, ghost ? 0.35 : 1, reduced ? 0 : 1);
    }
    rings.place.needsUpdate = rings.look.needsUpdate = rings.tint.needsUpdate = true;

    // Signs: the marker above the followed car, and one lock-on over the best rear target.
    const calm = reduced ? 0 : 1;
    const marked = view === "chase" && hunter.fall < 0;
    signs.place.setXYZW(0, hunter.x, hunter.y + 2.45 + Math.sin(clock * 3) * 0.1 * calm, hunter.z, 0.28);
    signs.look.setXYZW(0, 0, marked ? 1 : 0, 0, 0);
    if (best >= 0 && !own.fallen && view !== "outro") {
      const b = motions[best];
      tail.set(0, 0.85, 1.8).applyMatrix4(b.world);
      signs.place.setXYZW(1, tail.x, tail.y, tail.z, 1.35);
      signs.look.setXYZW(1, 1, smooth(0.1, 1, bestAim) * (1 - Math.min(1, b.veil * 1.4)), 0, 0);
    } else signs.look.setXYZW(1, 1, 0, 0, 0);
    signs.place.needsUpdate = signs.look.needsUpdate = true;

    const shown = racers[followed];
    seen.visible = view === "chase" && (shown.near.visible || shown.far.visible) && hunter.fall < 0;
    if (seen.visible) {
      seen.geometry = shown.far.geometry;
      seen.material = shown.seen;
      seen.matrix.copy(hunter.world);
      seen.matrixWorldNeedsUpdate = true;
    }

    // The windscreen can be inside the bubble of a rival at the bumper, so there almost nothing is left.
    const thin = seated ? 1.36 : 1;
    fillWrapped(shields, motions, (m) => m.shield, (m) => m.shieldHit, calm, (m) => 1 - Math.min(0.94, m.veil * thin));
    // The block of the followed car is thinner, so the car in it shows.
    fillWrapped(ice, motions, (m) => m.ice, () => 0, calm, (m) => (m === hunter ? 0.6 : 1 - m.veil));
    fillWrapped(magnets, motions, (m) => m.magnet, () => 0, calm);

    cockpit.root.visible = seated && hunter.fall < 0;
    if (cockpit.root.visible) {
      // The dashboard rides with the camera, which the engine has already moved.
      cockpit.root.position.copy(camera.position);
      cockpit.root.quaternion.copy(camera.quaternion);
      speed.value = Math.min(1, Math.hypot(own.vx, own.vz) / 20);
      const from = racers[followed].uniforms;
      if (seatOf !== followed) {
        seatOf = followed;
        dressCar(seat, motions[followed].model, from.uTeam.value.getHex(), false, followed);
      }
      seat.uGlow.value.copy(from.uGlow.value);
      seat.uHealth.value.copy(from.uHealth.value);
    }
  }

  return {
    root,
    sync(game, view) {
      // Selecting a hero never touches the hidden opponents. The roster updates on entry.
      if (view === "menu") garage.select(wrap(game.config.vehicle ?? 0));
      else syncRoster(game);
    },
    update(frame) {
      garage.root.visible = frame.view === "menu";
      battle.visible = !garage.root.visible;
      if (garage.root.visible) garage.update(frame);
      else updateBattle(frame);
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      garage.dispose();
      cockpit.dispose();
      for (const b of [...near, ...far]) {
        b?.body.dispose();
        b?.glass?.dispose();
      }
      for (const r of racers) {
        for (const m of [...Object.values(r.rich), ...Object.values(r.low), r.seen]) m.dispose();
      }
      disposeObject(root);
      atlas.dispose();
      blank.dispose();
    },
  };
}
