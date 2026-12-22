import * as T from "three";
import type { Arena, Game } from "../../../sim/types";
import { floorState, getStage, heightAt } from "../../../game";
import { WARNING_SECONDS } from "../../../sim/rules";
import type { Part, PartContext, PartFrame, View } from "../../contract";
import { battleSun } from "../../light";
import { SKIES } from "../../skies";
import { createMotes } from "../air";
import { drawFor, Kit } from "../kit";
import { LOOKS } from "../looks";
import { applyLook } from "../shared";
import { createSurfaceBaker } from "../surface";
import { createDust, createGlowGeometry, createGlowMaterial } from "./air";
import { buildEdges, buildLedges, buildPads, buildShards } from "./edges";
import { createFloorMaterial } from "./floor";
import { survey, toSolid, type Land } from "./land";
import { createLowFloor } from "./low";
import { createDepths, pitGeometry } from "./pits";
import { buildScenery, SECTORS } from "./scenery";
import { createStageUniforms } from "./shared";
import { createLowSolidMaterial, createSolidMaterial } from "./solid";
import { buildSolids } from "./solids";

/**
 * The floor of a stage with its hills, ledges, edges, pits, buildings, scenery and collapse.
 * Everything a round needs is built in sync(). During play only uniforms change.
 */
export function createStagePart(context: PartContext): Part {
  const { renderer } = context;
  const root = new T.Group();
  const uniforms = createStageUniforms(context.shared);
  const baker = createSurfaceBaker(renderer);
  uniforms.uSurface.value = baker.surface;

  const empty = new T.BufferGeometry();
  const mesh = (material: T.Material, order: number, culled = false) => {
    const m = new T.Mesh<T.BufferGeometry, T.Material>(empty, material);
    m.frustumCulled = culled;
    m.renderOrder = order;
    root.add(m);
    return m;
  };
  /** The full programs for the high tier, and small ones that light per vertex for the others. */
  const solid = createSolidMaterial(uniforms, { bumpers: false }),
    solidHides = createSolidMaterial(uniforms, { near: 11, bumpers: false }),
    solidLow = createLowSolidMaterial(uniforms, "scenery"),
    solidNear = createLowSolidMaterial(uniforms, "near");
  const bodyFine = createSolidMaterial(uniforms, { bumpers: true }),
    bodyLow = createLowSolidMaterial(uniforms, "body");
  /** Buildings on the floor may stand close to the lens, but not right in it. */
  const blockFine = createSolidMaterial(uniforms, { near: 3.4, bumpers: true });
  const body = mesh(bodyFine, 0),
    blocks = mesh(blockFine, 0),
    /** The stone under falling plates. Hidden while nothing falls. */
    shards = mesh(bodyFine, 0);
  shards.visible = false;
  const scenery = Array.from({ length: SECTORS }, () => mesh(solid, 1, true));
  /** Never drawn in play. They only let the engine warm up the programs for things close by. */
  const spares = [solid, solidLow, solidNear, solidHides, blockFine].map((m) => mesh(m, 1));
  for (const s of spares) s.visible = false;
  const glow = mesh(createGlowMaterial(uniforms), 1);
  const depths = createDepths(uniforms, baker.noise);
  depths.pit.renderOrder = 1;
  const motes = createMotes(uniforms);
  const dust = createDust(uniforms);
  root.add(depths.pit, depths.below, motes.mesh, dust.mesh);

  const floor = mesh(solid, 0);
  floor.receiveShadow = true;
  // The cars move after this part, so this waits until the floor is drawn.
  floor.onBeforeRender = (_renderer, _scene, camera) => {
    uniforms.uCarPose.value.forEach((c, i) => {
      const dx = camera.position.x - c.x,
        dz = camera.position.z - c.y,
        l = Math.hypot(dx, dz) || 1;
      // Without weight the car is gone, so it lies out of reach.
      uniforms.uCarX.value[i >> 2].setComponent(i & 3, c.w < 0.01 ? 1e4 : c.x);
      uniforms.uCarZ.value[i >> 2].setComponent(i & 3, c.y);
      uniforms.uCarTurn.value[i].set(Math.cos(c.z), Math.sin(c.z), dx / l, dz / l);
    });
  };
  let fine: T.ShaderMaterial | null = null,
    low: ReturnType<typeof createLowFloor> | null = null,
    /** The stage whose floor the low tier has painted, or is painting. */
    paintedKey = "";
  const materials = new Map<Arena, T.ShaderMaterial>();
  const floorMaterial = (arena: Arena) => {
    let m = materials.get(arena);
    if (!m) {
      m = createFloorMaterial(arena, LOOKS[arena], uniforms, context.environment());
      materials.set(arena, m);
    }
    return m;
  };

  let key = "",
    current: Game | null = null,
    land: Land | null = null,
    lastTime = 0,
    warned = 0,
    fallen = 0,
    sinceFall = 99;
  /** Work that is spread over several frames, and the arena whose scenery stands. */
  let work: Generator<void> | null = null,
    timer = 0,
    painting = false,
    wantsLow = false,
    sceneryOf: Arena | "" = "";
  /** The engine waits for this mark before a round counts as ready. */
  const mark = () => {
    root.userData.building = !!work || painting;
  };

  /** Everything only the low tier needs. A device that never gets there never pays for it. */
  function paintLow() {
    wantsLow = true;
    if (!land || work) return;
    if (!low) {
      low = createLowFloor(renderer, uniforms, baker.noise);
      root.add(low.root);
    }
    if (paintedKey === key) return;
    paintedKey = key;
    const mine = key,
      arena = land.stage.arena;
    painting = true;
    mark();
    low
      .paint(arena, LOOKS[arena], land, context.environment)
      .catch((error) => console.error("scene: low floor failed", error))
      .finally(() => {
        if (paintedKey !== mine) return;
        painting = false;
        mark();
      });
  }

  function build(game: Game) {
    const { arena, walls } = game.config;
    const next = `${arena}/${walls}`;
    if (next === key) return;
    key = next;
    const look = LOOKS[arena],
      stage = getStage(arena);
    applyLook(uniforms, look);
    baker.bake(look.surface);
    depths.apply(stage, look);
    motes.apply(look);
    fine = null;
    land = null;
    wantsLow = false;
    clearTimeout(timer);
    work = erect(arena, walls);
    mark();
    timer = window.setTimeout(carryOn, 0);
  }
  /** Floor, edges, buildings and scenery, in small steps. Play may be pressed before the garage did this. */
  function* erect(arena: Arena, walls: boolean): Generator<void> {
    const look = LOOKS[arena],
      stage = getStage(arena);
    show(false);
    const found = yield* survey(stage, battleSun(SKIES[arena]).direction, walls);
    replace(floor, found.floor);
    uniforms.uSpot.value.forEach((v, i) => v.set(...(found.spots[i] ?? [0, 0, 0, 0])));
    yield;
    const height = (x: number, z: number) => heightAt(stage, x, z);
    const kit = new Kit();
    yield* buildEdges(kit, arena, look, found, walls);
    buildLedges(kit, arena, look, found);
    buildPads(kit, look, found, height);
    replace(body, kit.geometry());
    yield;
    const houses = new Kit();
    yield* buildSolids(houses, arena, look, found, height);
    replace(blocks, houses.geometry());
    yield;
    const rubble = new Kit();
    buildShards(rubble, look, found, look.slab);
    replace(shards, rubble.geometry());
    yield;
    replace(glow, createGlowGeometry(found, walls));
    replace(depths.pit, pitGeometry(found));
    dust.apply(found);
    yield;
    if (sceneryOf !== arena) {
      sceneryOf = "";
      const sectors = yield* buildScenery(arena, look, found);
      sectors.forEach((g, i) => replace(scenery[i], g));
      for (const s of spares) s.geometry = scenery[0].geometry;
      sceneryOf = arena;
    }
    land = found;
    show(true);
  }
  function show(on: boolean) {
    for (const m of [floor, body, blocks, glow, depths.pit, ...scenery]) m.visible = on;
  }
  function carryOn() {
    const end = performance.now() + 5;
    try {
      while (work && performance.now() < end) if (work.next().done) work = null;
    } catch (error) {
      work = null;
      console.error("scene: stage failed", error);
    }
    if (work) timer = window.setTimeout(carryOn, 0);
    else if (wantsLow) paintLow();
    mark();
  }
  function replace(target: T.Mesh, geometry: T.BufferGeometry) {
    if (target.geometry !== empty) target.geometry.dispose();
    target.geometry = geometry;
  }
  /** A new round starts whole, or with the parts already gone that its clock says are gone. */
  function restart(game: Game) {
    current = game;
    lastTime = game.time;
    warned = 0;
    sinceFall = 99;
    fallen = floorState(game).fallen;
    uniforms.uRing.value.forEach((ring, i) => ring.set(i < fallen ? 99 : -1, 0, 0, 0));
  }
  const restored = () => {
    paintedKey = "";
    if (key) baker.bake(LOOKS[key.split("/")[0] as Arena].surface);
  };
  renderer.domElement.addEventListener("webglcontextrestored", restored);

  /** True when a building stands between the camera and the followed car, or close to the lens. */
  function hidden(camera: T.Vector3, x: number, z: number) {
    const dx = x - camera.x,
      dz = z - camera.z,
      l2 = dx * dx + dz * dz || 1;
    for (const s of land?.stage.solids ?? []) {
      const t = Math.max(0, Math.min(1, ((s.x - camera.x) * dx + (s.z - camera.z) * dz) / l2));
      if (toSolid(s, camera.x + dx * t, camera.z + dz * t) < 3.5 || toSolid(s, camera.x, camera.z) < 4)
        return true;
    }
    return false;
  }

  return {
    root,
    sync(game: Game, view: View) {
      if (view === "menu") return;
      build(game);
      if (context.quality().tier === "low") paintLow();
      else fine ??= floorMaterial(game.config.arena);
      if (game !== current) restart(game);
    },
    update({ game, floor: state, stage, reduced, dt, quality, camera, focus, poses, heights }: PartFrame) {
      if (game !== current) restart(game);
      // The round clock runs at double speed while watching, and long frames arrive shortened in dt.
      // After the last knockout it stands still, but falling plates must keep falling.
      const passed = Math.max(dt, Math.min(0.25, game.time - lastTime));
      lastTime = game.time;
      const rings = uniforms.uRing.value;
      warned = state.warning ? warned + passed : 0;
      const progress = Math.min(1, warned / (stage.collapse?.warning ?? WARNING_SECONDS));
      sinceFall += passed;
      for (let i = 0; i < rings.length; i++) {
        const ring = rings[i];
        if (ring.x >= 0) ring.x += passed;
        else if (i < state.fallen) {
          ring.x = 0;
          sinceFall = 0;
          dust.fallen.y = i + 1;
        }
        ring.y = i + 1 === state.warning ? progress : 0;
      }
      fallen = state.fallen;
      uniforms.uGone.value = fallen;
      const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(warned * (7 + 3 * progress));
      uniforms.uWarn.value.set(state.warning, progress, pulse, reduced ? 0.25 : 1);
      // The new edge is in place at once. Only its lamps rise afterwards.
      const rise = Math.min(1, sinceFall / 0.8);
      uniforms.uEdge.value.set(0, 0, 1 - (1 - rise) ** 3, Math.max(0, 1 - sinceFall / 1.3));
      dust.fallen.x = sinceFall;
      dust.mesh.visible = sinceFall < 1.9;
      const falling = sinceFall < 2.5;
      shards.visible = falling;

      const isLow = quality.tier === "low" && !!low;
      if (low) low.root.visible = isLow;
      if (isLow && low) {
        floor.material = state.warning || falling ? low.danger : low.calm;
        // Hidden. It only lets the engine warm up the second program before the round.
        low.spare.geometry = floor.geometry;
        low.spare.visible = false;
      } else {
        fine ??= floorMaterial(game.config.arena);
        floor.material = fine;
        fine.uniforms.uEnv.value = context.environment();
      }
      const rich = quality.tier === "high";
      for (const m of [body, blocks, ...scenery]) drawFor(m.geometry, isLow);
      body.material = shards.material = rich ? bodyFine : bodyLow;
      const x = poses[focus * 3],
        z = poses[focus * 3 + 1];
      const behind = hidden(camera.position, x, z);
      uniforms.uView.value.set(x, heights[focus] + 0.7, z, behind ? 1 : 0);
      blocks.material = behind ? (rich ? blockFine : solidNear) : rich ? bodyFine : bodyLow;
      // Close to the edge, scenery may stand between the camera and the car. Then it must dissolve.
      const close = edgeNear(stage, camera.position.x, camera.position.z) < 3;
      for (const s of scenery) s.material = close ? (rich ? solidHides : solidNear) : rich ? solid : solidLow;
      motes.mesh.geometry.instanceCount = Math.round(
        motes.count * (reduced ? 0.4 : rich ? 1 : quality.tier === "mid" ? 0.65 : 0.35),
      );
    },
    dispose() {
      renderer.domElement.removeEventListener("webglcontextrestored", restored);
      clearTimeout(timer);
      work = null;
      baker.dispose();
      low?.dispose();
      for (const m of [solid, solidHides, solidLow, solidNear, bodyFine, bodyLow, blockFine]) m.dispose();
      for (const m of materials.values()) m.dispose();
      root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.geometry.dispose();
        (o.material as T.Material).dispose();
      });
    },
  };
}

function edgeNear({ grid: g }: PartFrame["stage"], x: number, z: number) {
  const ix = Math.round((x - g.x0) / g.step),
    iz = Math.round((z - g.z0) / g.step);
  return ix < 0 || iz < 0 || ix >= g.nx || iz >= g.nz ? -9 : g.edge[iz * g.nx + ix];
}
