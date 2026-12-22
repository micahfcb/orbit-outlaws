import * as T from "three";
import type { Arena, Game } from "../../sim/types";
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
import { createSolidMaterial } from "./solid";
import { buildStructures, SECTORS } from "./structures";
import { createSurfaceBaker } from "./surface";

/** Rings that fall, and their width. The radii themselves always come from the simulation. */
const COLLAPSE: Partial<Record<Arena, { step: number; rings: number }>> = {
  crumble: { step: 4, rings: 4 },
  eclipse: { step: 3, rings: 4 },
  frost: { step: 3, rings: 4 },
  void: { step: 3, rings: 4 },
};
const WARNING_SECONDS = 3;

/**
 * The floor, its rims and walls, the pit, the scenery and the collapse.
 * Everything a round needs is built in sync(). During play only uniforms change.
 */
export function createArenaPart(context: PartContext): Part {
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
  const solid = createSolidMaterial(uniforms, { near: 11, bumpers: false });
  const body = mesh(
    createSolidMaterial(uniforms, { near: 0.1, bumpers: true }),
    0,
  );
  const scenery = Array.from({ length: SECTORS }, () => mesh(solid, 1, true));
  const glow = mesh(createGlowMaterial(uniforms), 1);
  const depths = createDepths(uniforms, baker.noise);
  depths.pit.renderOrder = 1;
  const motes = createMotes(uniforms);
  const dust = createDust(uniforms);
  root.add(depths.pit, depths.below, motes.mesh, dust.mesh);

  const floor = mesh(solid, 0);
  floor.receiveShadow = true;
  /** The floor of this arena in both levels of detail. sync() makes what the tier needs. */
  let fine: T.ShaderMaterial | null = null,
    plain: T.ShaderMaterial | null = null;
  const materials = new Map<string, T.ShaderMaterial>();
  const floorMaterial = (arena: Arena, low: boolean) => {
    const id = `${arena}/${low}`;
    let m = materials.get(id);
    if (!m) {
      m = createFloorMaterial(
        arena,
        LOOKS[arena],
        uniforms,
        context.environment(),
        low,
      );
      materials.set(id, m);
    }
    return m;
  };

  let key = "",
    current: Game | null = null,
    plan: Plan = { outer: 0, inner: 0, step: 4, rings: 0 },
    warned = 0,
    lastTime = 0,
    sinceFall = 99;

  function build(game: Game) {
    const { arena, walls } = game.config;
    const next = `${arena}/${walls}`;
    if (next === key) return;
    const newArena = key.split("/")[0] !== arena;
    key = next;
    const look = LOOKS[arena];
    const info = radii({ ...game, time: 0 });
    const fallen = walls ? undefined : COLLAPSE[arena];
    plan = {
      outer: info.outer,
      inner: info.inner,
      step: fallen?.step ?? 4,
      rings: fallen?.rings ?? 0,
    };
    applyLook(uniforms, look);
    uniforms.uPlan.value.set(plan.outer, plan.step, look.plate, plan.rings);
    baker.bake(look.surface);
    depths.apply(look, plan.inner);
    motes.apply(look);

    const kit = new Kit();
    replace(floor, createPlatform(plan, look, kit));
    buildRims(kit, arena, look, walls, plan.outer, plan.inner);
    replace(body, kit.geometry());
    replace(glow, createGlowGeometry(plan.inner, walls));
    if (newArena)
      buildStructures(arena, look, plan.outer).forEach((g, i) =>
        replace(scenery[i], g),
      );
    fine = plain = null;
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
    if (key) baker.bake(LOOKS[key.split("/")[0] as Arena].surface);
  };
  renderer.domElement.addEventListener("webglcontextrestored", restored);

  return {
    root,
    sync(game: Game, view: View) {
      if (view === "menu") return;
      build(game);
      const { arena } = game.config;
      if (context.quality().tier === "low")
        plain ??= floorMaterial(arena, true);
      else fine ??= floorMaterial(arena, false);
      floor.material = (fine ?? plain)!;
      if (game !== current) restart(game);
    },
    update({ game, info, reduced, dt, quality }: PartFrame) {
      if (game !== current) restart(game);
      // The round clock runs at double speed while watching, and long frames arrive shortened in dt.
      // After the last knockout it stands still, but falling plates must keep falling.
      const passed = Math.max(dt, Math.min(0.25, game.time - lastTime));
      lastTime = game.time;
      const rings = uniforms.uRing.value;
      const gone = Math.round((plan.outer - info.outer) / plan.step);
      warned = info.warning ? warned + passed : 0;
      const progress = Math.min(1, warned / WARNING_SECONDS);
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

      if (quality.tier === "low") floor.material = (plain ?? fine)!;
      else {
        floor.material = (fine ?? plain)!;
        if (fine) fine.uniforms.uEnv.value = context.environment();
      }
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
      baker.dispose();
      for (const m of materials.values()) m.dispose();
      root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.geometry.dispose();
        (o.material as T.Material).dispose();
      });
    },
  };
}
