import * as T from "three";
import type { Arena, Game } from "../../sim/types";
import { collapseInfo } from "../../game";
import { USE_STAGES } from "../contract";
import type { Part, PartContext, PartFrame, View } from "../contract";
import { radii } from "../radii";
import {
  createDust,
  createGlowGeometry,
  createGlowMaterial,
  createMotes,
} from "./air";
import { createDepths } from "./depths";
import { createFloorMaterial } from "./floor";
import { Kit } from "./kit";
import { LOOKS } from "./looks";
import { createPlatform, type Plan } from "./platform";
import { buildRims } from "./rims";
import { applyLook, createArenaUniforms } from "./shared";
import { createLowFloor } from "./low";
import { createLowSolidMaterial, createSolidMaterial } from "./solid";
import { buildStructures, SECTORS } from "./structures";
import { createSurfaceBaker } from "./surface";
import { createStagePart } from "./stage";

/**
 * The floor, its rims and walls, the pit, the scenery and the collapse.
 * Everything a round needs is built in sync(). During play only uniforms change.
 */
function createRoundPart(context: PartContext): Part {
  const { renderer } = context;
  const root = new T.Group();
  const uniforms = createArenaUniforms(context.shared);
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
  const solid = createSolidMaterial(uniforms, { near: 11, bumpers: false }),
    solidLow = createLowSolidMaterial(uniforms, "scenery"),
    solidNear = createLowSolidMaterial(uniforms, "near");
  const bodyFine = createSolidMaterial(uniforms, { near: 0.1, bumpers: true }),
    bodyLow = createLowSolidMaterial(uniforms, "body");
  const body = mesh(bodyFine, 0);
  const scenery = Array.from({ length: SECTORS }, () => mesh(solid, 1, true));
  /** Never drawn in play. It only lets the engine warm up the program for scenery close by. */
  const spare = mesh(solidNear, 1);
  spare.visible = false;
  const glow = mesh(createGlowMaterial(uniforms), 1);
  const depths = createDepths(uniforms, baker.noise);
  depths.pit.renderOrder = 1;
  const motes = createMotes(uniforms);
  const dust = createDust(uniforms);
  root.add(depths.pit, depths.below, motes.mesh, dust.mesh);

  const floor = mesh(solid, 0);
  floor.receiveShadow = true;
  let fine: T.ShaderMaterial | null = null,
    low: ReturnType<typeof createLowFloor> | null = null,
    /** The arena and size whose floor the low tier has painted, or is painting. */
    paintedKey = "";
  const materials = new Map<Arena, T.ShaderMaterial>();
  const floorMaterial = (arena: Arena) => {
    let m = materials.get(arena);
    if (!m) {
      m = createFloorMaterial(
        arena,
        LOOKS[arena],
        uniforms,
        context.environment(),
      );
      materials.set(arena, m);
    }
    return m;
  };
  /** Everything only the low tier needs. A device that never gets there never pays for it. */
  function setUpLow(arena: Arena) {
    if (!low) {
      low = createLowFloor(renderer, uniforms, baker.noise);
      root.add(low.root);
    }
    if (paintedKey === key) return;
    paintedKey = key;
    const mine = key;
    painting = true;
    mark();
    low
      .paint(arena, LOOKS[arena], plan, context.environment)
      .catch((error) => console.error("scene: low floor failed", error))
      .finally(() => {
        if (paintedKey !== mine) return;
        painting = false;
        mark();
      });
  }

  let key = "",
    current: Game | null = null,
    plan: Plan = { outer: 0, inner: 0, step: 4, rings: 0 },
    warningSeconds = 3,
    warned = 0,
    lastTime = 0,
    sinceFall = 99;

  /** Work that is spread over several frames, and the arena whose scenery stands. */
  let work: Generator<void> | null = null,
    timer = 0,
    painting = false,
    sceneryOf: Arena | "" = "";
  /** The engine waits for this mark before a round counts as ready. */
  const mark = () => {
    root.userData.building = !!work || painting;
  };

  function build(game: Game) {
    const { arena, walls } = game.config;
    const next = `${arena}/${walls}`;
    if (next === key) return;
    key = next;
    const look = LOOKS[arena];
    const info = radii({ ...game, time: 0 });
    // Inside walls nothing falls.
    const collapse = walls ? undefined : collapseInfo(arena);
    plan = {
      outer: info.outer,
      inner: info.inner,
      step: collapse?.size ?? 4,
      rings: collapse?.count ?? 0,
    };
    warningSeconds = collapse?.warning ?? 3;
    applyLook(uniforms, look);
    uniforms.uPlan.value.set(plan.outer, plan.step, look.plate, plan.rings);
    baker.bake(look.surface);
    depths.apply(look, plan.inner);
    motes.apply(look);
    fine = null;
    clearTimeout(timer);
    work = erect(arena, walls);
    mark();
    timer = window.setTimeout(carryOn, 0);
  }
  /** Platform, rims and scenery, in small steps. Play may be pressed before the garage did this. */
  function* erect(arena: Arena, walls: boolean): Generator<void> {
    const look = LOOKS[arena];
    show(false);
    const kit = new Kit();
    replace(floor, createPlatform(plan, look, kit));
    yield;
    buildRims(kit, arena, look, walls, plan.outer, plan.inner);
    yield;
    replace(body, kit.geometry());
    replace(glow, createGlowGeometry(plan.inner, walls));
    yield;
    if (sceneryOf !== arena) {
      sceneryOf = "";
      const sectors = yield* buildStructures(arena, look, plan.outer);
      sectors.forEach((g, i) => replace(scenery[i], g));
      spare.geometry = scenery[0].geometry;
      sceneryOf = arena;
    }
    show(true);
  }
  function show(on: boolean) {
    for (const m of [floor, body, glow, ...scenery]) m.visible = on;
  }
  function carryOn() {
    const end = performance.now() + 5;
    try {
      while (work && performance.now() < end) if (work.next().done) work = null;
    } catch (error) {
      work = null;
      console.error("scene: arena failed", error);
    }
    mark();
    if (work) timer = window.setTimeout(carryOn, 0);
  }
  function replace(target: T.Mesh, geometry: T.BufferGeometry) {
    if (target.geometry !== empty) target.geometry.dispose();
    target.geometry = geometry;
  }
  /** A new round starts whole, or with the rings already gone that its clock says are gone. */
  function restart(game: Game) {
    current = game;
    lastTime = game.time;
    warned = 0;
    sinceFall = 99;
    const gone = Math.round((plan.outer - radii(game).outer) / plan.step);
    uniforms.uRing.value.forEach((ring, i) =>
      ring.set(i < gone ? 99 : -1, 0, 0, 0),
    );
  }
  const restored = () => {
    paintedKey = "";
    if (key) baker.bake(LOOKS[key.split("/")[0] as Arena].surface);
  };
  renderer.domElement.addEventListener("webglcontextrestored", restored);

  return {
    root,
    sync(game: Game, view: View) {
      if (view === "menu") return;
      build(game);
      const { arena } = game.config;
      if (context.quality().tier === "low") setUpLow(arena);
      else fine ??= floorMaterial(arena);
      if (game !== current) restart(game);
    },
    update({ game, info, reduced, dt, quality, camera }: PartFrame) {
      if (game !== current) restart(game);
      // The round clock runs at double speed while watching, and long frames arrive shortened in dt.
      // After the last knockout it stands still, but falling plates must keep falling.
      const passed = Math.max(dt, Math.min(0.25, game.time - lastTime));
      lastTime = game.time;
      const rings = uniforms.uRing.value;
      const gone = Math.round((plan.outer - info.outer) / plan.step);
      warned = info.warning ? warned + passed : 0;
      const progress = Math.min(1, warned / warningSeconds);
      sinceFall += passed;
      for (let i = 0; i < plan.rings; i++) {
        const ring = rings[i];
        if (ring.x >= 0) ring.x += passed;
        else if (i < gone) {
          ring.x = 0;
          sinceFall = 0;
          dust.fallen.set(0, info.outer, info.outer + plan.step);
        }
        ring.y = i === gone && info.warning ? progress : 0;
      }
      const pulse = reduced
        ? 0.5
        : 0.5 + 0.5 * Math.sin(warned * (7 + 3 * progress));
      uniforms.uWarn.value.set(
        info.warning,
        progress,
        pulse,
        reduced ? 0.25 : 1,
      );
      // The new rim is in place at once. Only its lamps rise afterwards.
      const rise = Math.min(1, sinceFall / 0.8);
      uniforms.uEdge.value.set(
        info.outer,
        info.inner,
        1 - (1 - rise) ** 3,
        Math.max(0, 1 - sinceFall / 1.3),
      );
      dust.fallen.x = sinceFall;
      dust.mesh.visible = sinceFall < 1.9;

      const isLow = quality.tier === "low" && !!low;
      if (low) low.root.visible = isLow;
      if (isLow && low) {
        const falling = rings.some((r) => r.x >= 0 && r.x < 2.5);
        floor.material =
          info.warning || falling ? low.danger : low.calm;
        // Hidden. It only lets the engine warm up the second program before the round.
        low.spare.geometry = floor.geometry;
        low.spare.visible = false;
        low.edge.visible = gone > 0;
      } else {
        fine ??= floorMaterial(game.config.arena);
        floor.material = fine;
        fine.uniforms.uEnv.value = context.environment();
      }
      const rich = quality.tier === "high";
      body.material = rich ? bodyFine : bodyLow;
      // Close to the rim, scenery may stand between the camera and the car. Then it must dissolve.
      const close =
        Math.hypot(camera.position.x, camera.position.z) > plan.outer - 2;
      for (const s of scenery)
        s.material = rich ? solid : close ? solidNear : solidLow;
      motes.mesh.geometry.instanceCount = Math.round(
        motes.count *
          (reduced
            ? 0.4
            : quality.tier === "high"
              ? 1
              : quality.tier === "mid"
                ? 0.65
                : 0.35),
      );
    },
    dispose() {
      renderer.domElement.removeEventListener("webglcontextrestored", restored);
      clearTimeout(timer);
      work = null;
      baker.dispose();
      low?.dispose();
      for (const m of [solid, solidLow, solidNear, bodyFine, bodyLow]) m.dispose();
      for (const m of materials.values()) m.dispose();
      root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.geometry.dispose();
        (o.material as T.Material).dispose();
      });
    },
  };
}

/** The new stages, or the old round floor until the physics drives on the stages. */
export const createArenaPart = USE_STAGES ? createStagePart : createRoundPart;
