import * as T from "three";
import { THEMES } from "../art/themes";
import type { Arena } from "../sim/types";
import type { PartFrame } from "./contract";
import { random } from "./paint";
import { Pass } from "./pass";
import { SKIES } from "./skies";
import type { PlanetKind, SkyLook } from "./skies";
import {
  NEBULA,
  PLANET,
  PLANET_EXTENT,
  REFLECTION,
  SHOW_PLANET,
  SHOW_SKY,
  SHOW_STARS,
  SHOW_SUN,
} from "./skyShaders";

const NEBULA_SIZE = 512;
const PLANET_SIZE = 1024;
const REFLECTION_SIZE = 128;
/** Reflection maps kept for arenas seen before. About 1.5 MB each. */
const KEPT_REFLECTIONS = 4;
const KINDS: PlanetKind[] = ["gas", "rock", "ice", "star", "eclipse", "hole"];
const DEGREE = Math.PI / 180;

/** Azimuth 0 looks to -Z and positive turns right, like a car heading. */
export function toDirection(
  azimuth: number,
  elevation: number,
  out = new T.Vector3(),
) {
  const a = azimuth * DEGREE,
    e = elevation * DEGREE;
  return out.set(
    Math.sin(a) * Math.cos(e),
    Math.sin(e),
    -Math.cos(a) * Math.cos(e),
  );
}

const flat = (width: number, height: number) =>
  ({
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    width,
    height,
  }) as const;

/** Paints a target in four tiles, so no single frame carries much work. */
function* tiles(target: T.WebGLRenderTarget, draw: () => void) {
  const half = target.width / 2;
  target.scissorTest = true;
  for (let i = 0; i < 4; i++) {
    target.scissor.set((i % 2) * half, Math.floor(i / 2) * half, half, half);
    draw();
    yield;
  }
  target.scissorTest = false;
}

function starField() {
  const rand = random(1287);
  const count = 760;
  const position = new Float32Array(count * 3),
    star = new Float32Array(count * 4),
    color = new Float32Array(count * 3);
  const tints = [0xdbe6ff, 0xffffff, 0x9fd4ff, 0xffd0a4, 0xf0d8ff].map(
    (c) => new T.Color(c),
  );
  for (let i = 0; i < count; i++) {
    // Most stars sit in the band that the chase camera sees.
    const y = rand() < 0.75 ? -0.12 + rand() * 0.62 : (rand() - 0.35) * 1.4;
    const e = Math.max(-0.9, Math.min(0.98, y)),
      a = rand() * Math.PI * 2,
      r = Math.sqrt(1 - e * e);
    position.set([Math.sin(a) * r, e, Math.cos(a) * r], i * 3);
    const big = rand() < 0.05;
    star.set(
      [
        big ? 7 + rand() * 5 : 2.6 + rand() * 3,
        big ? 1.6 + rand() * 1.6 : 0.5 + rand() * rand() * 1.8,
        0.6 + rand() * 1.8,
        rand() * 7,
      ],
      i * 4,
    );
    const tint = tints[Math.floor(rand() * tints.length)];
    color.set([tint.r, tint.g, tint.b], i * 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("aStar", new T.BufferAttribute(star, 4));
  g.setAttribute("aColor", new T.BufferAttribute(color, 3));
  return g;
}

/**
 * Everything behind the arena, at infinite distance. The nebula, the planet and the reflection
 * map are painted once per arena on the GPU. A frame then costs four draws and one texture read.
 */
export function createSky(renderer: T.WebGLRenderer) {
  const root = new T.Group();
  root.name = "sky";
  const v = <V>(value: V) => ({ value });
  const color = () => v(new T.Color());

  const newCube = () =>
    new T.WebGLCubeRenderTarget(NEBULA_SIZE, flat(NEBULA_SIZE, NEBULA_SIZE));
  const newPlanet = () =>
    new T.WebGLRenderTarget(PLANET_SIZE, PLANET_SIZE, {
      ...flat(PLANET_SIZE, PLANET_SIZE),
      // Fine rings shimmer on small screens without smaller copies.
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    });
  /** In view, and the pair being painted while the garage still shows the old one. */
  let cube = newCube(),
    planetTarget = newPlanet();
  let nextCube: T.WebGLCubeRenderTarget | null = null,
    nextPlanet: T.WebGLRenderTarget | null = null;
  const sunDirection = new T.Vector3();
  const focus = new T.Vector3();

  const nebula = new Pass(
    {
      uFace: v(0),
      uVoid: color(),
      uCloud: color(),
      uSecond: color(),
      uHot: color(),
      uFocus: v(focus),
      uSunDir: v(sunDirection),
      uSeed: v(0),
      uCover: v(0),
      uDust: v(0),
      uAurora: v(0),
      uSea: v(0),
    },
    NEBULA,
  );
  const planetPaint = new Pass(
    {
      uKind: v(0),
      uBase: color(),
      uBand: color(),
      uGlow: color(),
      uRingColor: color(),
      uFill: color(),
      uLight: v(new T.Vector3(0.75, 0.45, 0.5)),
      uSeed: v(0),
      uRing: v(0),
      uTilt: v(0),
    },
    PLANET,
    { blending: T.NoBlending },
  );

  const pmrem = new T.PMREMGenerator(renderer),
    eye = new T.Camera();
  const studio = new T.Scene();
  const studioMaterial = new T.ShaderMaterial({
    uniforms: {
      uSky: v(cube.texture),
      uSunDir: v(new T.Vector3()),
      uSunColor: color(),
      uRimColor: color(),
      uFloor: color(),
      uEdge: color(),
      uHotSpot: color(),
      uFocus: v(focus),
    },
    vertexShader: REFLECTION.vertex,
    fragmentShader: REFLECTION.fragment,
    side: T.BackSide,
    depthWrite: false,
  });
  studio.add(new T.Mesh(new T.BoxGeometry(10, 10, 10), studioMaterial));
  // three.js builds this program anew for every reflection map, unless somebody holds on to it.
  const held = new T.Scene();
  held.add(
    new T.Mesh(
      new T.BoxGeometry(),
      new T.MeshBasicMaterial({
        name: "PMREM.Background",
        side: T.BackSide,
        depthWrite: false,
        depthTest: false,
      }),
    ),
  );
  const reflections = new Map<Arena, T.WebGLRenderTarget>();

  const skyMap = v<T.Texture>(cube.texture),
    planetMap = v<T.Texture>(planetTarget.texture);
  // Shared by every visible layer.
  const shown = { uFade: v(1), uCalm: v(0), uSpin: v(0), uTime: v(0) };
  const layer = (object: T.Mesh | T.Points, order: number) => {
    object.frustumCulled = false;
    object.renderOrder = order;
    root.add(object);
    return object;
  };
  // Last of the solid objects, so covered pixels cost nothing.
  layer(
    new T.Mesh(
      new T.BoxGeometry(2, 2, 2),
      new T.ShaderMaterial({
        uniforms: { ...shown, uSky: skyMap },
        vertexShader: SHOW_SKY.vertex,
        fragmentShader: SHOW_SKY.fragment,
        side: T.BackSide,
        depthWrite: false,
      }),
    ),
    1000,
  );
  const additive = {
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  } as const;
  const pixel = v(1);
  layer(
    new T.Points(
      starField(),
      new T.ShaderMaterial({
        uniforms: { ...shown, uPixel: pixel },
        vertexShader: SHOW_STARS.vertex,
        fragmentShader: SHOW_STARS.fragment,
        ...additive,
      }),
    ),
    -1003,
  );
  const quad = new T.PlaneGeometry(2, 2);
  const sunColor = color();
  const sun = layer(
    new T.Mesh(
      quad,
      new T.ShaderMaterial({
        uniforms: { ...shown, uColor: sunColor },
        vertexShader: SHOW_SUN.vertex,
        fragmentShader: SHOW_SUN.fragment,
        ...additive,
      }),
    ),
    -1002,
  );
  const planet = layer(
    new T.Mesh(
      quad,
      new T.ShaderMaterial({
        uniforms: { ...shown, uMap: planetMap },
        vertexShader: SHOW_PLANET.vertex,
        fragmentShader: SHOW_PLANET.fragment,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
      }),
    ),
    -1001,
  );

  let painted: Arena | null = null;
  let wanted: Arena = "lava";
  let work: Generator<void> | null = null;
  let fade = 1;

  function* paint(arena: Arena): Generator<void> {
    const look = SKIES[arena];
    toDirection(look.planet.azimuth, 5, focus);
    toDirection(look.sun.azimuth, 9, sunDirection);
    const n = nebula.material.uniforms;
    n.uVoid.value.setHex(look.void);
    n.uCloud.value.setHex(look.cloud);
    n.uSecond.value.setHex(look.second);
    n.uHot.value.setHex(look.hot);
    n.uSeed.value = look.seed;
    n.uCover.value = look.cover;
    n.uDust.value = look.dust;
    n.uAurora.value = look.aurora;
    n.uSea.value = look.sea;
    const paper = (nextCube = newCube());
    for (let face = 0; face < 6; face++)
      yield* tiles(paper, () => {
        n.uFace.value = face;
        nebula.draw(renderer, paper, face);
      });
    const p = planetPaint.material.uniforms;
    p.uKind.value = KINDS.indexOf(look.planet.kind);
    p.uBase.value.setHex(look.planet.base);
    p.uBand.value.setHex(look.planet.band);
    p.uGlow.value.setHex(look.planet.glow);
    p.uRingColor.value.setHex(look.planet.ringColor);
    p.uFill.value.setHex(look.second);
    p.uSeed.value = look.seed;
    p.uRing.value = look.planet.ring;
    p.uTilt.value = look.planet.tilt * DEGREE;
    const globe = (nextPlanet = newPlanet());
    yield* tiles(globe, () => planetPaint.draw(renderer, globe));
    if (!reflections.has(arena)) {
      const s = studioMaterial.uniforms;
      s.uSky.value = paper.texture;
      const theme = THEMES[arena];
      toDirection(look.sun.azimuth, 30, s.uSunDir.value);
      s.uSunColor.value.setHex(look.sun.color);
      s.uRimColor.value.setHex(look.rim.color);
      s.uFloor.value.set(theme.floor);
      s.uEdge.value.setHex(theme.rim);
      s.uHotSpot.value.setHex(look.hot);
      reflections.set(
        arena,
        pmrem.fromScene(studio, 0, 0.1, 40, { size: REFLECTION_SIZE }),
      );
    }
    // The new sky is complete. Dip to dark, exchange, and come back.
    while (fade > 0) yield;
    cube.dispose();
    planetTarget.dispose();
    cube = paper;
    planetTarget = globe;
    nextCube = nextPlanet = null;
    skyMap.value = cube.texture;
    planetMap.value = planetTarget.texture;
    painted = arena;
  }

  /** Drops a half-painted sky. */
  function abandon() {
    work = null;
    nextCube?.dispose();
    nextPlanet?.dispose();
    nextCube = nextPlanet = null;
  }

  /** Paints now, or one small step when `all` is false. */
  function advance(all: boolean) {
    if (!work && painted === wanted) return;
    work ??= paint(wanted);
    if (all) fade = 0;
    const target = renderer.getRenderTarget();
    while (true) {
      if (work.next().done) {
        work = null;
        break;
      }
      if (!all) break;
    }
    renderer.setRenderTarget(target);
    if (work) return;
    // Re-insert, so the map order is the order of last use.
    const current = reflections.get(wanted)!;
    reflections.delete(wanted);
    reflections.set(wanted, current);
    for (const [arena, old] of reflections) {
      if (reflections.size <= KEPT_REFLECTIONS) break;
      old.dispose();
      reflections.delete(arena);
    }
  }

  const direction = new T.Vector3(),
    up = new T.Vector3();
  /** Turns a quad toward the viewer at a direction. `half` is its half size at distance 1. */
  function place(
    object: T.Object3D,
    at: T.Vector3,
    half: number,
    top: T.Vector3,
  ) {
    object.position.copy(at);
    object.up.copy(top);
    // Seen from the origin: the quad's +Z must point back to it.
    object.lookAt(0, 0, 0);
    object.scale.setScalar(half);
  }

  return {
    root,
    get look(): SkyLook {
      return SKIES[painted ?? wanted];
    },
    /** The reflection map of the arena in view. Null only before the first paint. */
    environment: () => reflections.get(painted ?? wanted)?.texture ?? null,
    /** The sky of this arena is in view and nothing is left to paint. */
    ready: (arena: Arena) => painted === arena && wanted === arena && !work,
    /** Lets the driver build all sky programs in the background. */
    compile() {
      // The program depends on where it draws to: these three never draw to the screen.
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(cube);
      const done = Promise.all([
        nebula.compile(renderer),
        planetPaint.compile(renderer),
        renderer.compileAsync(studio, eye),
        renderer.compileAsync(held, eye),
      ]);
      renderer.setRenderTarget(target);
      return done;
    },
    /** Finishes the sky of an arena at once. Used before a round and after a lost context. */
    finish(arena: Arena) {
      if (arena !== wanted) abandon();
      wanted = arena;
      advance(true);
      fade = 1;
    },
    /** Forgets everything on the GPU. Call after a lost context. */
    invalidate() {
      for (const r of reflections.values()) r.dispose();
      reflections.clear();
      painted = null;
      abandon();
    },
    update({ view, camera, clock, dt, game, quality }: PartFrame) {
      const arena = game.config.arena;
      if (arena !== wanted) {
        wanted = arena;
        abandon();
      }
      if (painted === null) advance(true);
      if (painted !== wanted || work) {
        advance(false);
        if (nextPlanet && reflections.has(wanted))
          fade = Math.max(0, fade - dt * 7);
      } else fade = Math.min(1, fade + dt * 3);
      shown.uFade.value = fade;
      shown.uTime.value = clock;
      pixel.value = quality.dpr;

      const look = SKIES[painted ?? wanted];
      const menu = view === "menu";
      shown.uCalm.value = menu ? 1 : 0;
      const reach = Math.tan(look.planet.size * DEGREE) * PLANET_EXTENT;
      if (menu) {
        // The garage has a fixed frame, so the planet hangs beside the hero car.
        direction.set(0.1, 0.13, -1).normalize();
        direction.applyQuaternion(camera.quaternion);
        up.set(0, 1, 0).applyQuaternion(camera.quaternion);
        place(planet, direction, reach * 0.98, up);
        shown.uSpin.value =
          Math.atan2(direction.x, -direction.z) - look.planet.azimuth * DEGREE;
        sun.visible = false;
      } else {
        shown.uSpin.value = 0;
        toDirection(look.planet.azimuth, look.planet.elevation, direction);
        place(planet, direction, reach, T.Object3D.DEFAULT_UP);
        sun.visible = look.sun.size > 0;
        toDirection(look.sun.azimuth, 9, direction);
        place(sun, direction, 0.36 * look.sun.size, T.Object3D.DEFAULT_UP);
        sunColor.value.setHex(look.sun.color);
      }
    },
    dispose() {
      nebula.dispose();
      planetPaint.dispose();
      studioMaterial.dispose();
      abandon();
      cube.dispose();
      planetTarget.dispose();
      for (const r of reflections.values()) r.dispose();
      reflections.clear();
      pmrem.dispose();
    },
  };
}
