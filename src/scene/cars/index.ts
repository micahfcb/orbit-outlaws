import * as T from "three";
import type { Game } from "../../sim/types";
import { CAR_COUNT } from "../contract";
import type { Part, PartContext, PartFrame } from "../contract";
import { disposeObject } from "../dispose";
import { createAtlas } from "./atlas";
import { createCockpit } from "./cockpit";
import { createFlames, createIce, createMagnets, createRings, createShields, createSigns, fillWrapped } from "./effects";
import { createGarage } from "./garage";
import { createCarMaterial, createCarUniforms, dressCar } from "./material";
import { buildModel } from "./models";
import { CarMotion, FALL_SECONDS, smooth } from "./motion";
import { MODEL_COUNT, SOLO_COLORS, TEAM_CORAL, TEAM_CYAN } from "./slots";

const wrap = (n: number) => ((n % MODEL_COUNT) + MODEL_COUNT) % MODEL_COUNT;
type Built = ReturnType<typeof buildModel>;
type Racer = {
  uniforms: ReturnType<typeof createCarUniforms>;
  motion: CarMotion;
  /** Near and far bodies, the ghost and the windows. Only one body shows at a time. */
  near: T.Mesh;
  far: T.Mesh;
  ghost: T.Mesh;
  glass: T.Mesh;
  full: T.Material;
  lite: T.Material;
  close: boolean;
  danger: number;
};

/** The eight racers, the driver's seat and the garage display. */
export function createCarsPart(context: PartContext): Part {
  const { shared, renderer } = context;
  const root = new T.Group();
  const atlas = createAtlas(Math.min(4, renderer.capabilities.getMaxAnisotropy()));
  const flames = createFlames(shared);
  const garage = createGarage(context, atlas, flames, (m) => (near[m] ??= buildModel(m, 1)).body);
  const battle = new T.Group();
  root.add(garage.root, battle, flames.object);

  const blank = new T.BufferGeometry();
  const racers: Racer[] = Array.from({ length: CAR_COUNT }, (_, i) => {
    const uniforms = createCarUniforms(atlas, shared);
    const full = createCarMaterial(uniforms, "full"),
      lite = createCarMaterial(uniforms, "lite");
    const mesh = (m: T.Material, order = 0) => {
      const o = new T.Mesh(blank, m);
      o.matrixAutoUpdate = false;
      o.renderOrder = order;
      battle.add(o);
      return o;
    };
    return {
      uniforms, full, lite,
      motion: new CarMotion(uniforms, i),
      near: mesh(full),
      far: mesh(lite),
      ghost: mesh(createCarMaterial(uniforms, "ghost"), 5),
      glass: mesh(createCarMaterial(uniforms, "glass"), 6),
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
  const speed = { value: 0 };
  const seat = createCarUniforms(atlas, shared);
  dressCar(seat, 0, TEAM_CYAN, false, 0);
  seat.uNeon.value = 0.22;
  const cockpit = createCockpit(seat, speed);
  /** Whose paint the driver's seat wears now. */
  let seatOf = -1;
  battle.add(cockpit.root);

  // Models are built one per idle moment while the garage shows, so entering a round is quick.
  const near: (Built | null)[] = Array(MODEL_COUNT).fill(null),
    far: (Built | null)[] = Array(MODEL_COUNT).fill(null);
  let timer = 0,
    disposed = false;
  function warm() {
    if (disposed) return;
    const a = near.findIndex((b) => !b),
      b = far.findIndex((m) => !m);
    if (a >= 0) near[a] = buildModel(a, 1);
    else if (b >= 0) far[b] = buildModel(b, 0);
    // Never build a hero during a round: that would cost a frame.
    else if (garage.root.visible && !garage.warm()) return;
    // The engine waits for this mark before it prepares a round, so nothing is built in one lump.
    root.userData.building = near.includes(null) || far.includes(null);
    timer = window.setTimeout(warm, garage.root.visible ? 30 : 500);
  }
  function model(m: number) {
    near[m] ??= buildModel(m, 1);
    far[m] ??= buildModel(m, 0);
  }
  root.userData.building = true;
  timer = window.setTimeout(warm, 400);

  let rosterKey = "",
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
      model(m);
      r.motion.model = m;
      r.near.geometry = near[m]!.body;
      r.far.geometry = far[m]!.body;
      r.ghost.geometry = far[m]!.body;
      r.glass.geometry = near[m]!.glass ?? blank;
      near[m]!.pivots.forEach((p, k) => r.uniforms.uPivot.value[k].copy(p));
      const team = game.cars[i]?.team ?? i;
      const color = game.config.teams ? (team === 0 ? TEAM_CYAN : TEAM_CORAL) : SOLO_COLORS[i];
      dressCar(r.uniforms, m, color, i !== 0 && (!game.config.teams || team !== (game.cars[0]?.team ?? 0)), i);
      r.uniforms.uDrive.value.w = 0;
    });
    seatOf = -1;
  }

  /** How well car `a` is placed to ram the rear of car `b`, 0 to 1. Mirrors the hit rule of the simulation. */
  function linedUp(a: CarMotion, b: CarMotion) {
    const dx = a.x - b.x,
      dz = a.z - b.z,
      d = Math.hypot(dx, dz) || 1;
    const behind = (-dx * Math.sin(b.heading) + dz * Math.cos(b.heading)) / d;
    const aimed = (-dx * Math.sin(a.heading) + dz * Math.cos(a.heading)) / d;
    return smooth(0.25, 0.7, behind) * smooth(0.45, 0.92, aimed) * smooth(24, 8, d);
  }

  function updateBattle(frame: PartFrame) {
    const { game, poses, view, focus, clock, reduced, camera, events, dt, quality } = frame;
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
      r.motion.update(c, poses[i * 3], poses[i * 3 + 1], poses[i * 3 + 2], dt, clock, reduced);
    }
    const hunter = motions[followed],
      own = game.cars[followed];
    let best = -1,
      bestAim = 0.12;
    const low = quality.tier === "low";
    for (let i = 0; i < CAR_COUNT; i++) {
      const c = game.cars[i],
        r = racers[i],
        m = r.motion,
        u = r.uniforms;
      if (!c) continue;
      const ghost = c.ghost > 0 && !c.fallen;
      m.visible = m.fall < FALL_SECONDS && !(ghost && i !== 0);
      // From the driver's seat the cockpit stands in for the whole car.
      const inside = seated && i === followed && m.fall < 0;

      // Rear targets: a rival calls louder the better the followed car is lined up.
      let call = 0;
      const foe = c.team !== own.team;
      if (foe && c.hp > 0 && m.visible && m.fall < 0) {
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
      r.near.material = r.far.material = low ? r.lite : r.full;
      r.glass.visible = m.visible && !ghost && !inside && r.glass.geometry !== blank && (low ? i === followed : r.close);
      for (const o of [r.near, r.far, r.ghost, r.glass]) {
        o.matrix.copy(m.world);
        o.matrixWorldNeedsUpdate = true;
      }

      const grounded = m.visible && m.fall < 0;
      shared.uCarPose.value[i].set(m.x, m.z, m.heading, grounded && !ghost ? 1 : 0);
      const team = u.uTeam.value;
      const strength = c.hp <= 0 ? 0.18 : (1 + m.boost * 0.9) * (c.freeze > 0 ? 0.3 : 1);
      shared.uCarGlow.value[i].set(team.r, team.g, team.b, grounded ? strength : 0);

      rings.place.setXYZW(i, m.x, m.z, m.heading, grounded && !inside ? 1 : 0);
      rings.look.setXYZW(i, u.uIdentity.value.w, i === followed ? 1 : 0, ghost ? 0.4 : i === followed ? 1 : 0.8, c.hp <= 0 ? 1 : 0);
      rings.tint.setXYZ(i, team.r, team.g, team.b);

      const k = m.model;
      flames.uniforms.uBody.value[k].copy(m.bodyWorld);
      flames.uniforms.uTint.value[k].copy(team);
      const burn = !m.visible || inside || c.hp <= 0 || c.freeze > 0 ? 0 : ghost ? 0.4 : m.fall >= 0 ? 0.5 : 1;
      flames.uniforms.uPower.value[k].set(m.boost, burn, ghost ? 0.35 : 1, reduced ? 0 : 1);
    }
    rings.place.needsUpdate = rings.look.needsUpdate = rings.tint.needsUpdate = true;

    // Signs: the marker above the followed car, and one lock-on over the best rear target.
    const calm = reduced ? 0 : 1;
    const marked = view === "chase" && hunter.fall < 0;
    signs.place.setXYZW(0, hunter.x, 2.45 + Math.sin(clock * 3) * 0.1 * calm, hunter.z, 0.28);
    signs.look.setXYZW(0, 0, marked ? 1 : 0, 0, 0);
    if (best >= 0 && !own.fallen && view !== "outro") {
      const b = motions[best];
      signs.place.setXYZW(1, b.x - Math.sin(b.heading) * 1.8, 0.85, b.z + Math.cos(b.heading) * 1.8, 1.35);
      signs.look.setXYZW(1, 1, smooth(0.1, 1, bestAim), 0, 0);
    } else signs.look.setXYZW(1, 1, 0, 0, 0);
    signs.place.needsUpdate = signs.look.needsUpdate = true;

    fillWrapped(shields, motions, (m) => m.shield, (m) => m.shieldHit, calm);
    fillWrapped(ice, motions, (m) => m.ice, () => 0, calm);
    fillWrapped(magnets, motions, (m) => m.magnet, () => 0, calm);

    cockpit.root.visible = seated && hunter.fall < 0;
    if (cockpit.root.visible) {
      // The dashboard rides with the camera, which the engine has already moved.
      cockpit.root.position.copy(camera.position);
      cockpit.root.quaternion.copy(camera.quaternion);
      cockpit.steer(hunter.steer);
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
      for (const b of [...near, ...far]) {
        b?.body.dispose();
        b?.glass?.dispose();
      }
      for (const r of racers) {
        r.full.dispose();
        r.lite.dispose();
      }
      disposeObject(root);
      atlas.dispose();
      blank.dispose();
    },
  };
}
