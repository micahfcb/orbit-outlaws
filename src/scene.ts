import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { arenaInfo } from "./game";
import type { Game, GameEvent } from "./game";
import { buildCar } from "./art/car";
import { THEMES } from "./art/themes";
import {
  createSky,
  createLaunchPad,
  createArena,
  createWarningStrip,
} from "./art/world";
const colors = {
  shield: 0x46faff,
  magnet: 0xf178ee,
  shockwave: 0xffda37,
  freeze: 0x9bdfff,
  repair: 0x65ffad,
  ghost: 0xb6a3ff,
};
type Particle = {
  p: T.Vector3;
  v: T.Vector3;
  life: number;
  max: number;
  size: number;
  color: T.Color;
  smoke: boolean;
};
type Pulse = {
  mesh: T.Mesh;
  life: number;
  max: number;
  size: number;
};
export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x070921);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x091028, 0.0018);
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 650);
  scene.add(camera);
  const hemi = new T.HemisphereLight(0xb2dcff, 0x21223b, 1.25);
  scene.add(hemi);
  const key = new T.DirectionalLight(0xfff0dd, 2.8);
  key.position.set(-8, 14, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.normalBias = 0.04;
  key.shadow.bias = -0.0002;
  scene.add(key);
  const rim = new T.DirectionalLight(0x458cff, 1.5);
  rim.position.set(2, 5, -10);
  scene.add(rim);
  const fill = new T.DirectionalLight(0xb270ff, 0.6);
  fill.position.set(10, 3, 3);
  scene.add(fill);
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.6;
  room.dispose();
  pmrem.dispose();
  const sky = createSky();
  scene.add(sky.root);
  const menu = new T.Group();
  scene.add(menu);
  let hero = buildCar(0, 0, true, true);
  hero.root.position.y = 0.07;
  hero.root.scale.setScalar(1.1);
  menu.add(hero.root);
  const pad = createLaunchPad();
  menu.add(pad);
  const platformLight = new T.PointLight(0x46faff, 3, 9, 2);
  platformLight.position.set(0, 0.8, 2);
  menu.add(platformLight);
  const battle = new T.Group();
  scene.add(battle);
  const racers = Array.from(
    {
      length: 8,
    },
    (_, id) => buildCar(id, id < 4 ? 0 : 1, true),
  );
  for (const c of racers) battle.add(c.root);
  // Soft contact shadows are much cheaper than eight constantly moving shadow maps.
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sc = shadowCanvas.getContext("2d")!;
  const sg = sc.createRadialGradient(32, 32, 4, 32, 32, 31);
  sg.addColorStop(0, "rgba(0,0,0,.65)");
  sg.addColorStop(0.5, "rgba(0,0,0,.32)");
  sg.addColorStop(1, "rgba(0,0,0,0)");
  sc.fillStyle = sg;
  sc.fillRect(0, 0, 64, 64);
  const shadowTex = new T.CanvasTexture(shadowCanvas);
  const shadows = Array.from(
    {
      length: 8,
    },
    () => {
      const m = new T.Mesh(
        new T.PlaneGeometry(4.8, 4.8),
        new T.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
        }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.025;
      battle.add(m);
      return m;
    },
  );
  let arena: ReturnType<typeof createArena> | null = null;
  let arenaKey = "";
  let teamSetting = true;
  let vehicleSetting = 0;
  let battleVehicle = 0;
  let speedSmoothed = 0,
    cameraRoll = 0,
    lastHeading = 0,
    hitKick = 0;
  const warning = createWarningStrip();
  battle.add(warning);
  const pointer = new T.Mesh(
    new T.ConeGeometry(0.32, 0.65, 3),
    new T.MeshBasicMaterial({
      color: 0xe6ffff,
    }),
  );
  pointer.rotation.z = Math.PI;
  pointer.position.y = 3.15;
  battle.add(pointer);
  const cockpit = new T.Group();
  camera.add(cockpit);
  cockpit.visible = false;
  const dashboard = new T.Mesh(
    new T.BoxGeometry(1.8, 0.24, 0.44),
    new T.MeshStandardMaterial({
      color: 0x101a2b,
      metalness: 0.6,
      roughness: 0.4,
    }),
  );
  dashboard.position.set(0, -0.62, -0.7);
  cockpit.add(dashboard);
  const wheel = new T.Mesh(
    new T.TorusGeometry(0.19, 0.028, 8, 32, Math.PI * 1.65),
    new T.MeshStandardMaterial({
      color: 0x213749,
      metalness: 0.6,
      roughness: 0.3,
    }),
  );
  wheel.position.set(0, -0.42, -0.56);
  wheel.rotation.set(0.25, 0, 0.55);
  cockpit.add(wheel);
  for (let i = 0; i < 9; i++) {
    const p = new T.Mesh(
      new T.BoxGeometry(0.045, 0.025, 0.012),
      new T.MeshBasicMaterial({
        color: i > 6 ? 0xffda37 : 0x46faff,
      }),
    );
    p.position.set(-0.28 + i * 0.07, -0.48, -0.938);
    cockpit.add(p);
  }
  // Radial strokes stay around the frame edges so targets remain readable.
  const strokes: number[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i * Math.PI * 2) / 28;
    const r = 0.72 + (i % 3) * 0.11;
    strokes.push(
      Math.cos(a) * r,
      Math.sin(a) * r,
      -1.6,
      Math.cos(a) * (r + 0.15),
      Math.sin(a) * (r + 0.15),
      -1.6,
    );
  }
  const lineGeometry = new T.BufferGeometry();
  lineGeometry.setAttribute(
    "position",
    new T.Float32BufferAttribute(strokes, 3),
  );
  const speedLines = new T.LineSegments(
    lineGeometry,
    new T.LineBasicMaterial({
      color: 0xaffaff,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  camera.add(speedLines);
  let w = 0,
    h = 0,
    dpr = 0,
    lastView = "",
    clock = 0,
    menuTime = 0,
    smokeTime = 0;
  let disposed = false;
  let frameAverage = 1 / 60;
  let performanceTimer = 0;
  let lowPerformance = false;
  const goal = new T.Vector3(),
    look = new T.Vector3(),
    lookSmoothed = new T.Vector3();
  const dummy = new T.Object3D();
  const particles: Particle[] = [];
  const sparkMesh = new T.InstancedMesh(
    new T.OctahedronGeometry(1, 0),
    new T.MeshBasicMaterial({
      toneMapped: false,
    }),
    420,
  );
  sparkMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  battle.add(sparkMesh);
  const smokeMesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      color: 0x9696af,
    }),
    180,
  );
  smokeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  smokeMesh.frustumCulled = false;
  battle.add(smokeMesh);
  const pulses: Pulse[] = [];
  function burst(
    x: number,
    z: number,
    color: number,
    count = 20,
    smoke = false,
  ) {
    for (let i = 0; i < count && particles.length < 580; i++) {
      const a = Math.random() * Math.PI * 2,
        s = smoke ? 0.4 + Math.random() : 2 + Math.random() * 7,
        life = smoke ? 1.3 + Math.random() : 0.25 + Math.random() * 0.45;
      particles.push({
        p: new T.Vector3(x, 0.8 + Math.random() * 0.3, z),
        v: new T.Vector3(
          Math.sin(a) * s,
          smoke ? 1.2 + Math.random() : 1.5 + Math.random() * 3,
          Math.cos(a) * s,
        ),
        life,
        max: life,
        size: smoke ? 0.35 + Math.random() * 0.4 : 0.04 + Math.random() * 0.08,
        color: new T.Color(color),
        smoke,
      });
    }
  }
  function pulse(x: number, z: number, color: number, size = 6) {
    const mesh = new T.Mesh(
      new T.RingGeometry(0.9, 1, 48),
      new T.MeshBasicMaterial({
        color,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.17, z);
    battle.add(mesh);
    pulses.push({
      mesh,
      life: 0.65,
      max: 0.65,
      size,
    });
  }
  function disposeObject(object: T.Object3D) {
    const textures = new Set<T.Texture>();
    const mats = new Set<T.Material>();
    object.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Line) {
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          mats.add(m);
          for (const v of Object.values(m))
            if (v instanceof T.Texture) textures.add(v);
        }
      }
    });
    for (const m of mats) m.dispose();
    for (const t of textures) t.dispose();
  }
  function syncArena(game: Game, reduced: boolean) {
    const info = arenaInfo(game),
      next = `${game.config.arena}/${game.config.walls}/${info.outer}`;
    if (next !== arenaKey) {
      if (arena) {
        battle.remove(arena.root);
        disposeObject(arena.root);
      }
      arena = createArena(
        game.config.arena,
        game.config.walls,
        info.outer,
        info.inner,
      );
      battle.add(arena.root);
      arenaKey = next;
    }
    warning.visible = !!info.warning;
    if (info.warning) {
      warning.scale.setScalar(info.outer);
      warning.material.uniforms.inner.value = info.warning / info.outer;
      warning.material.uniforms.radius.value = info.outer;
      warning.material.uniforms.time.value = reduced ? 0 : clock;
    }
    if (arena?.lava)
      (arena.lava.material as T.ShaderMaterial).uniforms.time.value = clock;
  }
  function animateFlames(
    racer: typeof hero,
    boosting: boolean,
    wrecked: boolean,
    t: number,
    reduced: boolean,
  ) {
    for (let i = 0; i < racer.flames.length; i++) {
      const f = racer.flames[i];
      f.visible = !wrecked;
      f.scale.setScalar(boosting ? 1 : 0.45);
      f.scale.y =
        (boosting ? 1.5 : 0.25) *
        (reduced ? 1 : 0.87 + Math.sin(t * 35 + i) * 0.13);
    }
    racer.engine.emissiveIntensity = wrecked ? 0.2 : boosting ? 4 : 2;
  }
  function render(
    game: Game,
    view: "menu" | "chase" | "cockpit",
    focus: number,
    events: GameEvent[],
    dt: number,
    reduced: boolean,
  ) {
    if (disposed) return;
    const elapsed = dt;
    dt = Math.min(Math.max(dt, 0), 0.05);
    clock += dt;
    const width = Math.max(1, canvas.clientWidth),
      height = Math.max(1, canvas.clientHeight);
    if (document.hasFocus() && elapsed > 0.005 && elapsed < 0.095) {
      frameAverage = frameAverage * 0.97 + elapsed * 0.03;
      performanceTimer += elapsed;
    } else {
      performanceTimer = 0;
    }
    if (performanceTimer > 4) {
      if (frameAverage > 1 / 38) lowPerformance = true;
      else if (frameAverage < 1 / 52) lowPerformance = false;
      performanceTimer = 0;
    }
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      lowPerformance ? 1 : 1.5,
    );
    if (width !== w || height !== h || ratio !== dpr) {
      w = width;
      h = height;
      dpr = ratio;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const selected = (((game.config.vehicle ?? 0) % 8) + 8) % 8;
    const isMenu = view === "menu";
    if (vehicleSetting !== selected) {
      vehicleSetting = selected;
      menu.remove(hero.root);
      disposeObject(hero.root);
      hero = buildCar(0, 0, true, true, selected);
      hero.root.scale.setScalar(1.1);
      menu.add(hero.root);
    }
    // Selecting a hero never rebuilds eight hidden opponents. Update the roster on entry.
    if (
      !isMenu &&
      (battleVehicle !== selected || teamSetting !== game.config.teams)
    ) {
      battleVehicle = selected;
      teamSetting = game.config.teams;
      for (let i = 0; i < 8; i++) {
        battle.remove(racers[i].root);
        disposeObject(racers[i].root);
        racers[i] = buildCar(
          i,
          game.cars[i]?.team ?? i,
          teamSetting,
          false,
          (i + selected) % 8,
        );
        battle.add(racers[i].root);
      }
    }
    scene.environment = environment.texture;
    menu.visible = isMenu;
    speedLines.visible = !isMenu && !reduced;
    const theme = THEMES[game.config.arena];
    const globe = sky.planet.children[0] as T.Mesh<
      T.SphereGeometry,
      T.MeshStandardMaterial
    >;
    globe.material.color.setHex(theme.planet);
    battle.visible = !isMenu;
    cockpit.visible = view === "cockpit";
    key.castShadow = false;
    renderer.shadowMap.enabled = false;
    if (isMenu) {
      menuTime += reduced ? 0 : dt;
      hero.root.rotation.y = 2.95 + Math.sin(menuTime * 0.23) * 0.08;
      hero.root.position.y =
        0.09 + (reduced ? 0 : Math.sin(menuTime * 1.4) * 0.035);
      animateFlames(hero, false, false, clock, reduced);
      camera.fov = w / h < 1.5 ? 40 : 36;
      camera.position.set(6, 4.4, 8.2);
      camera.lookAt(0, 0.7, 0);
      camera.setViewOffset(w, h, -w * 0.205, -h * 0.025, w, h);
      camera.updateProjectionMatrix();
      sky.root.position.copy(camera.position);
      sky.planet.position.set(10, 19, -145).applyQuaternion(camera.quaternion);
      key.position.set(-8, 14, 9);
    } else {
      camera.clearViewOffset();
      syncArena(game, reduced);
      smokeTime += dt;
      const target = game.cars[focus] || game.cars[0];
      for (let i = 0; i < 8; i++) {
        const c = game.cars[i],
          r = racers[i];
        if (!c) continue;
        r.root.visible =
          !(view === "cockpit" && i === focus) && (c.ghost <= 0 || c.id === 0);
        r.root.position.set(c.x, c.fallen ? -6 : 0, c.z);
        r.root.rotation.set(c.fallen ? 0.7 : 0, -c.a, c.fallen ? 0.4 : 0);
        r.root.scale.setScalar(c.fallen ? 0.6 : 1);
        shadows[i].visible = !c.fallen;
        shadows[i].position.set(c.x, 0.025, c.z);
        r.wreck.visible = c.hp <= 0;
        r.fin.visible = c.hp > 0;
        r.shield.visible = c.shield > 0 || c.freeze > 0;
        r.shield.rotation.y = clock * 0.6;
        (r.shield.material as T.MeshBasicMaterial).color.setHex(
          c.freeze > 0 ? colors.freeze : colors.shield,
        );
        r.halo.visible = !c.fallen;
        r.halo.scale.setScalar(i === focus ? 1.04 : 1);
        (r.halo.material as T.MeshBasicMaterial).opacity =
          c.hp <= 0 ? 0.2 : 0.7;
        for (const m of r.materials) {
          const ghost = c.ghost > 0;
          const transparent = ghost || ("map" in m && !!m.map);
          if (m.transparent !== transparent) {
            m.transparent = transparent;
            m.needsUpdate = true;
          }
          m.opacity = ghost ? 0.16 : 1;
          m.depthWrite = !ghost;
          if ("emissive" in m && m !== r.engine) {
            const standard = m as T.MeshStandardMaterial;
            standard.emissive.setHex(c.hit > 0 ? 0xffd9a0 : 0x000000);
            standard.emissiveIntensity = c.hit > 0 ? Math.min(1, c.hit * 3) : 0;
          }
        }
        animateFlames(r, c.boosting, c.hp <= 0, clock + i, reduced);
        if (c.hp <= 0 && !c.fallen && smokeTime > 0.11) {
          burst(c.x, c.z, 0x59596b, 3, true);
          burst(c.x, c.z, 0xff8a28, 2);
        } else if (c.boosting && !c.fallen && smokeTime > 0.11 && !reduced) {
          burst(
            c.x - Math.sin(c.a) * 1.6,
            c.z + Math.cos(c.a) * 1.6,
            0x46faff,
            2,
          );
        }
      }
      if (smokeTime > 0.11) smokeTime = 0;
      pointer.visible = view !== "cockpit" && !target.fallen;
      pointer.position.set(
        target.x,
        3.2 + (reduced ? 0 : Math.sin(clock * 3) * 0.1),
        target.z,
      );
      const forward = new T.Vector3(Math.sin(target.a), 0, -Math.cos(target.a));
      const speed = Math.hypot(target.vx, target.vz);
      const previousSpeed = speedSmoothed;
      speedSmoothed = T.MathUtils.lerp(
        speedSmoothed,
        speed,
        1 - Math.exp(-dt * 7),
      );
      const acceleration =
        dt > 0
          ? T.MathUtils.clamp((speedSmoothed - previousSpeed) / dt, -12, 12)
          : 0;
      const turn =
        dt > 0
          ? Math.atan2(
              Math.sin(target.a - lastHeading),
              Math.cos(target.a - lastHeading),
            ) / dt
          : 0;
      lastHeading = target.a;
      cameraRoll = T.MathUtils.lerp(
        cameraRoll,
        reduced ? 0 : T.MathUtils.clamp(turn * 0.015, -0.04, 0.04),
        1 - Math.exp(-dt * 7),
      );
      speedLines.scale.set(camera.aspect * 0.92, 1, 1);
      speedLines.material.opacity = reduced
        ? 0
        : Math.min(
            0.55,
            Math.max(0, (speedSmoothed - 8) / 45) +
              (target.boosting ? 0.23 : 0),
          );
      speedLines.rotation.z = reduced ? 0 : Math.sin(clock * 14) * 0.012;
      if (events.some((e) => e.kind === "hit" && e.id === focus))
        hitKick = 0.18;
      hitKick = Math.max(0, hitKick - dt);

      if (view === "cockpit") {
        camera.fov = 76 + (reduced ? 0 : Math.min(10, speedSmoothed * 0.28));
        goal.set(target.x, 1.56, target.z).addScaledVector(forward, 0.38);
        look.copy(goal).addScaledVector(forward, 20);
        look.y = 1.35;
        camera.position.copy(goal);
        lookSmoothed.copy(look);
      } else {
        camera.fov = reduced
          ? 57
          : 55 + Math.min(11, speedSmoothed * 0.25) + (target.boosting ? 3 : 0);
        goal
          .set(target.x, 8.8 + speedSmoothed * 0.035, target.z)
          .addScaledVector(
            forward,
            -11.8 - (reduced ? 0 : acceleration * 0.035),
          );
        look
          .set(target.x, 0.8, target.z)
          .addScaledVector(forward, 6 + speedSmoothed * 0.18);
        if (lastView !== view) {
          camera.position.copy(goal);
          lookSmoothed.copy(look);
        } else {
          camera.position.lerp(goal, 1 - Math.exp(-dt * 6));
          lookSmoothed.lerp(look, 1 - Math.exp(-dt * 9));
        }
      }
      if (!reduced && hitKick > 0)
        camera.position.x += Math.sin(clock * 83) * hitKick * 0.4;
      camera.lookAt(lookSmoothed);
      camera.rotateZ(cameraRoll);
      camera.updateProjectionMatrix();
      sky.root.position.copy(camera.position);
      sky.planet.position.set(-37, -8, -137);
      for (const e of events) {
        if (e.kind === "hit") {
          burst(e.x, e.z, 0xffdc58, reduced ? 10 : 26);
          pulse(e.x, e.z, 0xffd85a, 2.4);
        }
        if (e.kind === "wreck") {
          burst(e.x, e.z, 0xff7028, 45);
          burst(e.x, e.z, 0x66617b, 12, true);
          pulse(e.x, e.z, 0xff8640, 4);
        }
        if (e.kind === "power") {
          const color = colors[e.power || "shield"];
          pulse(e.x, e.z, color, e.power === "shockwave" ? 12 : 6);
          burst(e.x, e.z, color, 26);
        }
        if (e.kind === "charge") {
          pulse(e.x, e.z, 0x46faff, 3.2);
        }
      }
    }
    let sparkCount = 0,
      smokeCount = 0;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.p.addScaledVector(p.v, dt);
      p.v.y -= p.smoke ? -0.2 * dt : 8 * dt;
      const life = p.life / p.max;
      dummy.position.copy(p.p);
      dummy.rotation.set(clock, clock * 2, i);
      dummy.scale.setScalar(
        p.size * (p.smoke ? 1 + (1 - life) * 3 : Math.min(1, life * 3)),
      );
      dummy.updateMatrix();
      if (p.smoke && smokeCount < 180) {
        smokeMesh.setMatrixAt(smokeCount, dummy.matrix);
        smokeMesh.setColorAt(smokeCount++, p.color);
      } else if (!p.smoke && sparkCount < 420) {
        sparkMesh.setMatrixAt(sparkCount, dummy.matrix);
        sparkMesh.setColorAt(sparkCount++, p.color);
      }
    }
    sparkMesh.count = sparkCount;
    smokeMesh.count = smokeCount;
    sparkMesh.instanceMatrix.needsUpdate = true;
    smokeMesh.instanceMatrix.needsUpdate = true;
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.life -= dt;
      if (p.life <= 0) {
        battle.remove(p.mesh);
        disposeObject(p.mesh);
        pulses.splice(i, 1);
        continue;
      }
      const t = 1 - p.life / p.max;
      p.mesh.scale.setScalar(0.5 + t * p.size);
      (p.mesh.material as T.MeshBasicMaterial).opacity = (1 - t) * 0.85;
    }
    renderer.render(scene, camera);
    lastView = view;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    disposeObject(scene);
    environment.dispose();
    shadowTex.dispose();
    renderer.dispose();
  }
  return {
    render,
    dispose,
  };
}
