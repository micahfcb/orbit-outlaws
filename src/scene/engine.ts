/**
 * NOTE FOR PART AUTHORS: light, glow and tiers
 *
 * Draw in linear light with no upper limit. On `high` and `mid` the scene goes to a high-range
 * picture, and everything above 1.0 glows. The strongest channel counts: colour * emissive + light.
 *   up to 0.9   no glow     floors, paint, scenery, decals, lane marks
 *   1.2 to 2    soft glow   rims, crystals, dashboard lights, embers, quiet pulses
 *   3 to 6      strong glow engines, rear targets, powers, sparks
 *   7           the most that counts for glow. Use it under 0.2 s and small: ignition, impact core
 * Bright neon rolls off toward white. For a saturated look, use a pure colour at 2 to 4 rather than
 * a pale colour at 8. For additive layers, the sum counts, so many weak layers also start to glow.
 *
 * On `low` (`quality().post === false`) nothing glows and each material goes straight to the screen.
 * Do not raise the numbers there: the same film curve runs at the end of each material. If a shape
 * needs its halo to be understood, paint one in its texture on every tier and keep it faint.
 *
 * A ShaderMaterial must end with these two lines, or it is wrong on `low`. Each needs a line of its
 * own in the shader text. After other code on the same line, three.js leaves it and the shader fails:
 *   #include <tonemapping_fragment>
 *   #include <colorspace_fragment>
 * `toneMapped: false` has no effect on high and mid. Leave it at its default.
 *
 * Never output an undefined number (pow of a negative, normalize(vec3(0.)), 0 / 0). The final pass
 * hides such pixels as black, and `low` shows them raw.
 *
 * Lights: one sun and one counter light, plus the reflection map of the painted sky. Never add,
 * hide or remove a light. In your own shader use uSun and uSunColor: diffuse = albedo * uSunColor *
 * max(dot(n, uSun), 0) / PI. context.environment() is a PMREM texture and changes with the arena,
 * so read it in sync() and update(). scene.fog carries the haze of the arena.
 * Depth: draw transparent objects with renderOrder >= 0. The sky uses -1003 to -1001.
 */
import * as T from "three";
import { THEMES } from "../art/themes";
import type { Game } from "../sim/types";
import { createCameraRig } from "./camera";
import { CAR_COUNT, FLASH_COUNT } from "./contract";
import type {
  Frame,
  Part,
  PartContext,
  PartFrame,
  Scene,
  SceneOptions,
  SharedUniforms,
  Tier,
} from "./contract";
import { disposeObject } from "./dispose";
import { canDrawHdr, createPost } from "./post";
import { createLight } from "./light";
import { createQuality } from "./quality";
import { floorState, getStage } from "../game";
import { createSky } from "./sky";
import { knock } from "./knock";
import { terrain } from "./terrain";
import "./tone";

/**
 * Asks a throwaway context about the device. The answer decides whether the visible canvas needs its
 * own edge smoothing: only the direct path does, and it would cost the other tiers about 70 MB.
 */
function probeDevice() {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return { gpu: "", canPost: false };
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(
    gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "",
  );
  const canPost = canDrawHdr(gl);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return { gpu, canPost };
}

const SKY_FRAMES = 60;
const BUILD_FRAMES = 300;
const COMPILE_LIMIT = 2500;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The next display frame, or a moment later when the browser gives none (hidden tab). */
const nextFrame = () =>
  Promise.race([
    new Promise<void>((r) => requestAnimationFrame(() => r())),
    pause(50),
  ]);

/**
 * Stands in for the visible canvas, so building the direct path never flashes on the screen.
 * With this flag, three.js picks the same programs as for the canvas: tone mapped and sRGB.
 */
function screenSample() {
  const target = new T.WebGLRenderTarget(8, 8, {
    colorSpace: T.SRGBColorSpace,
  });
  return Object.assign(target, { isXRRenderTarget: true });
}

function createSharedUniforms(): SharedUniforms {
  const list = <V>(length: number, make: () => V) =>
    Array.from({ length }, make);
  return {
    uTime: { value: 0 },
    uCarPose: { value: list(CAR_COUNT, () => new T.Vector4()) },
    uCarGlow: { value: list(CAR_COUNT, () => new T.Vector4()) },
    uCarHeight: { value: new Float32Array(CAR_COUNT) },
    uFlashPos: { value: list(FLASH_COUNT, () => new T.Vector4()) },
    uFlashColor: { value: list(FLASH_COUNT, () => new T.Vector3()) },
    uSun: { value: new T.Vector3(0, 1, 0) },
    uSunColor: { value: new T.Color(1, 1, 1) },
  };
}

export type PartFactory = (context: PartContext) => Part;

/** Owns the renderer and the order of work in one frame. Parts own everything they draw. */
export function createEngine(
  canvas: HTMLCanvasElement,
  factories: { arena: PartFactory; cars: PartFactory; vfx: PartFactory },
  options: SceneOptions = {},
): Scene {
  const quality = createQuality({
    ...probeDevice(),
    touch: navigator.maxTouchPoints > 0,
  });
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !quality.current.post,
    alpha: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  // Asking the driver for its messages makes the page wait for every compile that is in progress.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.setClearColor(0x070921);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.CustomToneMapping;
  // Shadows switch with the sun's castShadow, so three.js sees each change.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const fog = new T.FogExp2(0x091028, 0);
  scene.fog = fog;

  const shared = createSharedUniforms();
  const post = createPost(renderer);
  const rig = createCameraRig();
  const light = createLight(shared);
  const sky = createSky(renderer);
  scene.add(rig.camera, light.root, sky.root);

  const context: PartContext = {
    renderer,
    shared,
    environment: () => {
      if (!sky.environment()) sky.finish("lava");
      return sky.environment()!;
    },
    quality: () => quality.current,
  };
  const arena = factories.arena(context);
  const cars = factories.cars(context);
  const vfx = factories.vfx(context);
  const parts = { arena, cars, vfx };
  for (const [name, part] of Object.entries(parts)) {
    part.root.name = name;
    scene.add(part.root);
  }

  let width = 0,
    height = 0,
    ratio = 0,
    clock = 0,
    rush = 0,
    drawnAt = 0,
    lost = false,
    disposed = false,
    syncedGame: Game | null = null,
    syncedMenu = false,
    prepared = "",
    /** The tiers that are ready for the round named in `prepared`. */
    readyTiers = new Set<Tier>(),
    preparing: { key: string; done: Promise<void> } | null = null,
    lastFrame: Frame | null = null,
    lastView: Frame["view"] | "" = "";

  /** Reused every frame, so a frame creates no garbage here. */
  const partFrame = {} as PartFrame;
  const floor = { fallen: 0, warning: 0 };
  const reported = new Set<string>();
  /** A fault in one part costs that part one frame. The rest of the picture and the game go on. */
  function guard(name: string, work: () => void) {
    try {
      work();
    } catch (error) {
      report(name, error);
    }
  }
  function report(name: string, error: unknown) {
    if (reported.has(name)) return;
    reported.add(name);
    console.error(`scene: ${name} failed`, error);
  }
  function updatePart(name: keyof typeof parts, frame: PartFrame) {
    try {
      parts[name].update(frame);
    } catch (error) {
      report(name, error);
    }
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight),
      dpr = quality.ratio(w, h);
    if (w === width && h === height && dpr === ratio) return;
    if (w !== width || h !== height) quality.settle();
    width = w;
    height = h;
    ratio = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
  }

  const keyOf = ({ config: c }: Game) => [c.arena, c.teams, c.walls, c.vehicle ?? 0].join("/");

  function sync(game: Game, view: Frame["view"]) {
    const isMenu = view === "menu";
    if (game === syncedGame && isMenu === syncedMenu) return;
    syncedGame = game;
    syncedMenu = isMenu;
    for (const [name, part] of Object.entries(parts))
      guard(`${name}.sync`, () => part.sync(game, view));
  }

  /** Moves everything to one moment. Draws nothing. */
  function compose(frame: Frame, dt: number) {
    const isMenu = frame.view === "menu";
    quality.current.shadows = isMenu && quality.current.tier === "high";
    sync(frame.game, frame.view);
    arena.root.visible = vfx.root.visible = !isMenu;

    // The camera moves first, so every part sees this frame's view.
    if (!isMenu) {
      terrain.use(frame.game);
      knock.update(frame, dt, rig.camera.position);
    }
    rig.update(frame, dt, width, height);
    Object.assign(partFrame, frame);
    partFrame.dt = dt;
    partFrame.clock = clock;
    partFrame.theme = THEMES[frame.game.config.arena];
    partFrame.stage = getStage(frame.game.config.arena);
    partFrame.floor = Object.assign(floor, floorState(frame.game));
    partFrame.camera = rig.camera;
    partFrame.quality = quality.current;
    sky.update(partFrame);
    light.update(partFrame, sky.look);
    scene.environment = sky.environment();
    scene.environmentIntensity = isMenu
      ? 0.98 / sky.look.grade.exposure
      : sky.look.ambient;
    fog.color.setHex(sky.look.fog);
    fog.density = isMenu ? 0 : sky.look.haze;
    updatePart("cars", partFrame);
    // From the driver's seat, the own team light on a wall right ahead would fill the view.
    if (frame.view === "cockpit" && shared.uCarGlow.value[frame.focus])
      shared.uCarGlow.value[frame.focus].w *= 0.12;
    if (!isMenu) {
      updatePart("vfx", partFrame);
      updatePart("arena", partFrame);
    }
  }

  /** Draws the scene for the current tier: through the high-range picture, or straight to the screen. */
  function draw() {
    if (quality.current.post) {
      post.fit(canvas.width, canvas.height, quality.current.tier);
      renderer.setRenderTarget(post.target);
      renderer.render(scene, rig.camera);
      post.finish(sky.look, rush);
    } else {
      post.release();
      renderer.toneMappingExposure = sky.look.grade.exposure;
      renderer.setRenderTarget(null);
      renderer.render(scene, rig.camera);
    }
  }

  function render(frame: Frame) {
    if (disposed || lost) return;
    try {
      // `frame.dt` is world time: slow motion and pauses would mislead the quality choice.
      const now = performance.now();
      if (drawnAt) quality.frame((now - drawnAt) / 1000);
      drawnAt = now;
      if (frame.view !== lastView) {
        quality.settle();
      }
      lastView = frame.view;
      lastFrame = frame;
      resize();
      const dt = Math.min(Math.max(frame.dt, 0), 0.05);
      clock += dt;
      shared.uTime.value = clock;
      const boosting =
        frame.view !== "menu" &&
        !frame.reduced &&
        !!frame.game.cars[frame.focus]?.boosting;
      rush +=
        (Number(boosting) - rush) * (1 - Math.exp(-dt * (boosting ? 7 : 3)));
      compose(frame, dt);
      // Play may come before the driver is done. A thing without its program would stop the page for
      // seconds, so during the countdown each thing appears when it is ready. After GO nothing is
      // hidden: a short stop is better than a floor that a driver cannot see.
      const early =
        frame.view !== "menu" &&
        !(frame.game.time > 0) &&
        // Once this tier is done, the lower ones follow. They must not hide what is already in view.
        !readyTiers.has(quality.current.tier) &&
        preparing?.key === keyOf(frame.game);
      try {
        if (early)
          mask((m) => {
            const program = programOf(m);
            return !!program && proven.has(program);
          });
        draw();
      } finally {
        unmask();
      }
    } catch (error) {
      report("frame", error);
    }
  }

  /**
   * Draws a branch of the scene, seen or not, so the driver builds its programs and buffers: the next
   * `count` materials that are not in `seen`. Returns how many it drew.
   */
  function warmDraw(root: T.Object3D, seen: Set<T.Material>, count: number) {
    const changed: [T.Object3D, boolean, boolean][] = [],
      now = new Set<T.Material>();
    for (const o of scene.children) {
      changed.push([o, o.visible, o.frustumCulled]);
      if (o !== light.root) o.visible = false;
    }
    root.traverse((o) => {
      if (o !== root) changed.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
      const material = (o as T.Mesh).material as T.Material | undefined;
      if (!material) return;
      if (!seen.has(material) && now.size < count) now.add(material);
    });
    mask((m) => now.has(m));
    try {
      renderer.render(scene, rig.camera);
    } finally {
      unmask();
      for (const [o, visible, culled] of changed) {
        o.visible = visible;
        o.frustumCulled = culled;
      }
    }
    for (const m of now) {
      seen.add(m);
      const program = programOf(m);
      if (program) proven.add(program);
    }
    return now.size;
  }

  /** Waits until the graphics chip has done what it was given. Returns the number of frames that took. */
  async function caughtUp() {
    const gl = renderer.getContext() as WebGL2RenderingContext,
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let frames = 0;
    do {
      await nextFrame();
      frames++;
    } while (
      fence &&
      !lost &&
      frames < 60 &&
      gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED
    );
    if (fence) gl.deleteSync(fence);
    return frames;
  }

  /**
   * Gets a round ready while the garage stays alive: one part of one tier per display frame.
   * Resolves when a round of this kind can run without building anything.
   */
  function prepare(game: Game): Promise<void> {
    if (disposed || lost) return Promise.resolve();
    const key = keyOf(game);
    // A rematch finds everything in place, and Play joins the work that the garage began.
    if (key === prepared && quality.reachable().every((t) => readyTiers.has(t)))
      return Promise.resolve();
    if (preparing?.key === key) return preparing.done;
    const job = { key, done: Promise.resolve() };
    // After a finished round, its last frames are still in view.
    const shown = lastFrame?.game;
    preparing = job;
    prepared = "";
    // The garage has drawn with these.
    if (lastFrame)
      scene.traverseVisible((o) => {
        const m = (o as T.Mesh).material as T.Material | undefined;
        if (m && programOf(m)) proven.add(programOf(m)!);
      });
    readyTiers.clear();
    // A newer choice, a lost context or a running round ends this work early.
    const wanted = () =>
      preparing === job &&
      !disposed &&
      !lost &&
      !(lastFrame && lastFrame.game !== shown && lastFrame.game.time > 0);
    job.done = build(game, wanted).then((complete) => {
      if (preparing !== job) return;
      preparing = null;
      if (complete) prepared = key;
      quality.settle();
    });
    return job.done;
  }

  /**
   * Real GPU time of one battle frame at the current tier and size, in milliseconds. The display
   * hides spare time behind its fixed beat, so the frames go out at once and a fence marks the end.
   * The garage is drawn last, so nobody sees the test.
   */
  async function frameCost(still: Frame) {
    const few = await batchCost(still, 4);
    // On a fast device, waiting for the answer takes longer than the work. More frames hide that.
    const ms = few < 15 ? Math.min(few, await batchCost(still, 14)) : few;
    quality.settle();
    // A hidden page has slow timers, so its answer means nothing.
    return document.hidden ? 0 : ms;
  }
  async function batchCost(still: Frame, count: number) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const start = performance.now();
    guard("test frame", () => {
      rig.hold(() => compose(still, 0));
      for (let i = 0; i < count; i++) draw();
      if (lastFrame) render({ ...lastFrame, dt: 0, events: [] });
    });
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return 0;
    gl.flush();
    let signaled = false;
    while (!signaled && !lost && performance.now() - start < 500) {
      await pause(0);
      const state = gl.clientWaitSync(fence, 0, 0);
      signaled =
        state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED;
    }
    gl.deleteSync(fence);
    return (performance.now() - start) / (count + (lastFrame ? 1 : 0));
  }

  async function build(game: Game, wanted: () => boolean) {
    const place = game.config.arena;
    const poses = new Float32Array(CAR_COUNT * 3);
    for (const c of game.cars) poses.set([c.x, c.z, c.a], c.id * 3);
    const heights = Float32Array.from(game.cars, (c) => c.y);
    const still: Frame = {
      game,
      poses,
      heights,
      view: "chase",
      focus: 0,
      events: [],
      dt: 0,
      reduced: false,
    };
    // Play answers at once. The work begins with the next frame.
    await nextFrame();
    if (!wanted()) return false;
    resize();
    await Promise.race([sky.compile(), pause(COMPILE_LIMIT)]);
    if (!wanted()) return false;
    // The garage paints this sky anyway, a tile per frame. Let it, and finish only what is left.
    for (let i = 0; i < SKY_FRAMES && !sky.ready(place); i++) {
      if (lastFrame?.game.config.arena !== place) break;
      await nextFrame();
      if (!wanted()) return false;
    }
    /** Sets the whole scene up for a tier, does the work, and puts the real tier back. */
    const onStage = (
      tier: Tier,
      target: T.WebGLRenderTarget,
      work: () => void,
    ) => {
      const real = quality.current.tier,
        restore = quality.preview(tier);
      guard(`prepare ${tier}`, () => {
        // Forget the last sync, so each part sets itself up for the other tier.
        if (tier !== real) syncedGame = null;
        sky.finish(place);
        rig.hold(() => compose(still, 0));
        renderer.setRenderTarget(target);
        renderer.toneMappingExposure = sky.look.grade.exposure;
        work();
      });
      renderer.setRenderTarget(null);
      restore();
      if (tier !== real) syncedGame = null;
    };
    // A part that still builds or paints in small steps says so with this mark. Let it finish.
    const settled = async (frames: number) => {
      const busy = () =>
        Object.values(parts).some((p) => p.root.userData.building === true);
      for (let i = 0; i < frames && busy() && wanted(); i++) await nextFrame();
    };
    if (lastFrame?.view === "menu") await settled(BUILD_FRAMES);
    if (!wanted()) return false;
    // A collapse must not cost a frame, so the floor after each one is worked out now.
    for (const _ of terrain.prepare(game)) {
      await nextFrame();
      if (!wanted()) return false;
    }
    // The floor picture of the low tier needs the reflection map of this place.
    if (!sky.ready(place)) guard("sky", () => sky.finish(place));
    // Models, floors and textures first, one part per frame. Parts keep what they have built.
    for (const [name, part] of Object.entries(parts)) {
      guard(`${name}.sync`, () => part.sync(game, "chase"));
      syncedGame = null;
      await nextFrame();
      if (!wanted()) return false;
    }
    await settled(BUILD_FRAMES);
    if (!wanted()) return false;
    const roots = [sky.root, arena.root, cars.root, vfx.root];
    // The real tier comes first. A round may step down later, so the lower ones follow.
    while (true) {
      const tier = quality.reachable().find((t) => !readyTiers.has(t));
      if (!tier) break;
      const target = quality.canPost(tier) ? post.sample(tier) : screenSample();
      try {
        const compiling: Promise<unknown>[] = [];
        for (const root of roots) {
          onStage(tier, target, () =>
            compiling.push(renderer.compileAsync(root, rig.camera, scene)),
          );
          await nextFrame();
          if (!wanted()) return false;
        }
        // The driver compiles in the background. Never wait for it for ever.
        await Promise.race([Promise.all(compiling), pause(COMPILE_LIMIT)]);
        await settled(BUILD_FRAMES);
        if (!(await learnPrograms(roots, wanted))) return false;
        // A first draw can take the driver long. Few at a time while it is busy, or the page waits too.
        let batch = 1;
        for (const root of roots) {
          const seen = new Set<T.Material>();
          for (let drawn = batch; drawn === batch; ) {
            onStage(tier, target, () => (drawn = warmDraw(root, seen, batch)));
            const more = drawn === batch;
            const quick = (await caughtUp()) < 3;
            if (!wanted()) return false;
            if (!more) break;
            batch = quick ? 2 : 1;
            drawn = batch;
          }
        }
      } finally {
        target.dispose();
      }
      readyTiers.add(tier);
      if (tier === quality.current.tier && quality.unproven) {
        const ms = await frameCost(still);
        if (!wanted()) return false;
        if (ms) quality.prove(ms, !lastFrame || lastFrame.view === "menu");
      }
    }
    return wanted();
  }

  type Program = { isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown };
  const programOf = (m: T.Material) =>
    (renderer.properties.get(m) as { currentProgram?: Program }).currentProgram;
  /** The programs that have been drawn with. The next draw costs the page no wait. */
  const proven = new WeakSet<object>();
  const masked: [T.Object3D, number][] = [];
  /** Hides what does not pass, each object alone: its children may pass. Undo with unmask(). */
  function mask(shows: (m: T.Material) => boolean) {
    scene.traverse((o) => {
      const m = (o as T.Mesh).material as T.Material | undefined;
      if (!m || shows(m)) return;
      masked.push([o, o.layers.mask]);
      o.layers.mask = 0;
    });
  }
  function unmask() {
    for (const [o, layers] of masked) o.layers.mask = layers;
    masked.length = 0;
  }

  /** Reads what three.js wants to know about each program, before draws keep the driver busy. */
  async function learnPrograms(roots: T.Object3D[], wanted: () => boolean) {
    const materials = new Set<T.Material>();
    for (const root of roots)
      root.traverse((o) => {
        const m = (o as T.Mesh).material;
        if (m) for (const one of Array.isArray(m) ? m : [m]) materials.add(one);
      });
    let end = performance.now() + 6;
    for (const m of materials) {
      const p = programOf(m);
      p?.getUniforms();
      p?.getAttributes();
      if (performance.now() < end) continue;
      await nextFrame();
      if (!wanted()) return false;
      end = performance.now() + 6;
    }
    return true;
  }

  function onLost(event: Event) {
    event.preventDefault();
    lost = true;
    guard("context", () => options.onContext?.(true));
  }
  function onRestored() {
    // three.js uploads meshes and canvas textures again by itself. Painted targets are ours to redo.
    sky.invalidate();
    post.release();
    lost = false;
    syncedGame = null;
    prepared = "";
    quality.settle(2);
    // Other listeners of this event still have to repair their own pictures. Then draw, then tell.
    setTimeout(() => {
      if (disposed || lost) return;
      const last = lastFrame;
      if (last) {
        guard("sky", () => sky.finish(last.game.config.arena));
        render({ ...last, dt: 0, events: [] });
      }
      guard("context", () => options.onContext?.(false));
    }, 0);
  }
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    for (const [name, part] of Object.entries(parts)) {
      scene.remove(part.root);
      guard(`${name}.dispose`, () => part.dispose());
    }
    disposeObject(scene);
    light.dispose();
    sky.dispose();
    post.dispose();
    renderer.dispose();
    lastFrame = syncedGame = null;
  }

  return { render, prepare, dispose };
}
