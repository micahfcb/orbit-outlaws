import * as T from "three";
import type { Car, GameEvent } from "../sim/types";
import type { Frame, View } from "./contract";

type Radii = { outer: number; inner: number; warning: number };

const INTRO_SECONDS = 2.5;
const GLIDE_SECONDS = 0.8;
/** Where the followed car sits in the chase view. The page anchors its cues to --car-x and --car-y. */
const CAR_LINE = 0.66;
/** The result panel covers the left half, so the winner moves to this part of the width. */
const WINNER_LINE = 0.72;
const WINNER_RADIUS = 7.6;
/** Highest point of the walls in Wreck It, with their posts. The chase view looks over it. */
const WALL_TOP = 2.9;
/** World seconds into the outro. The panel comes after 2.6 s, of which up to 0.85 s run at 0.3x. */
const PANEL_SOON = 1.7;

const clamp = T.MathUtils.clamp;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Moves `a` toward `b`. Same speed at any frame rate. */
const ease = (a: number, b: number, rate: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-dt * rate));
const turnBetween = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** How hard one event pushes the camera, from 0 to about 1. */
function force(e: GameEvent, focus: number) {
  const own = e.id === focus,
    source = e.sourceId === focus;
  if (!own && !source) return 0;
  const speed = clamp((e.speed ?? 12) / 14, 0.4, 1.3);
  if (e.kind === "hit") return (own ? 1 : 0.6) * speed;
  if (e.kind === "bump" || e.kind === "block") return 0.5 * speed;
  if (e.kind === "wreck") return own ? 1.2 : 0.6;
  if (e.kind === "power" && own && e.power === "shockwave") return 0.6;
  return 0;
}

/** Owns the camera and every view: garage, chase, driver's seat and the round's end. */
export function createCameraRig() {
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 650);
  const position = new T.Vector3(),
    look = new T.Vector3(),
    fromPosition = new T.Vector3(),
    fromTurn = new T.Quaternion(),
    goal = new T.Vector3(),
    dropped = new T.Vector3(),
    dropSpeed = new T.Vector3(),
    push = new T.Vector3(),
    pushSpeed = new T.Vector3();
  let lastView: View | "" = "",
    lastGame: Frame["game"] | null = null,
    lastFocus = -1,
    time = 0,
    yaw = 0,
    lastHeading = 0,
    turning = 0,
    speed = 0,
    turbo = 0,
    lift = 0,
    roll = 0,
    fall = 0,
    orbit = 0,
    outro = 0,
    dodge = 0,
    over = 0,
    arrive = 0,
    intro = 0,
    glide = 0,
    fromFov = 54,
    held = false;

  function menu(width: number, height: number, reduced: boolean) {
    const drift = reduced ? 0 : Math.sin(time * 0.17) * 0.035;
    const angle = 0.632 + drift,
      radius = 10.16;
    camera.fov = width / height < 1.5 ? 40 : 36;
    camera.position.set(
      Math.sin(angle) * radius,
      4.4 + (reduced ? 0 : Math.sin(time * 0.23) * 0.12),
      Math.cos(angle) * radius,
    );
    camera.lookAt(0, 0.7, 0);
    // Shifts the car into the right half, clear of the garage controls.
    camera.setViewOffset(
      width,
      height,
      -width * 0.205,
      -height * 0.025,
      width,
      height,
    );
  }

  /** Starts a smooth move from wherever the camera is now. */
  function startGlide() {
    glide = 1;
    fromPosition.copy(camera.position);
    fromTurn.copy(camera.quaternion);
    fromFov = camera.fov;
  }

  /**
   * The same path as the falling car in cars/motion.ts: thrown over the rim, nose first, then down.
   * The simulation stops moving a fallen car, so its pose stays at the rim.
   */
  function startDrop(car: Car, x: number, z: number) {
    let vx = car.vx,
      vz = car.vz;
    if (Math.hypot(vx, vz) < 3) {
      const r = Math.hypot(x, z) || 1,
        out = r > 25 ? 3.5 : -3.5;
      vx += (x / r) * out;
      vz += (z / r) * out;
    }
    const limit = Math.min(1, 13 / (Math.hypot(vx, vz) || 1));
    dropSpeed.set(vx * limit, 0, vz * limit);
    dropped.set(x, 0.6, z);
  }
  function drop(dt: number) {
    const drag = Math.exp(-dt * 1.1);
    dropSpeed.x *= drag;
    dropSpeed.z *= drag;
    dropSpeed.y -= (fall < 0.18 ? 6 : 15) * dt;
    dropped.addScaledVector(dropSpeed, dt);
  }

  /** 1 when another car stands between the closing camera and the winner, or beside the lens. */
  function blocked(frame: Frame, id: number, x: number, z: number) {
    const sx = Math.sin(orbit) * WINNER_RADIUS,
      sz = -Math.cos(orbit) * WINNER_RADIUS;
    let worst = 0;
    for (const c of frame.game.cars) {
      if (c.id === id || c.fallen) continue;
      const dx = frame.poses[c.id * 3] - x,
        dz = frame.poses[c.id * 3 + 1] - z;
      const along = clamp((dx * sx + dz * sz) / WINNER_RADIUS ** 2, 0.25, 1.15);
      const gap = Math.hypot(dx - sx * along, dz - sz * along);
      worst = Math.max(worst, clamp((3.6 - gap) / 1.6, 0, 1));
    }
    return worst;
  }

  /** Metres from a car to the first wall in a flat direction. */
  function wallBehind(
    x: number,
    z: number,
    dx: number,
    dz: number,
    radii: Radii,
  ) {
    const along = x * dx + z * dz,
      square = x * x + z * z;
    let t = Infinity;
    const out = along * along - square + radii.outer ** 2;
    if (out > 0) t = Math.sqrt(out) - along;
    const into = along * along - square + radii.inner ** 2;
    if (radii.inner > 0 && into > 0 && along < 0)
      t = Math.min(t, -along - Math.sqrt(into));
    return Math.max(0, t);
  }

  /** A damped spring: one clear push, one small return, still after about 0.4 s. */
  function shake(frame: Frame, x: number, z: number, dt: number) {
    if (frame.reduced) {
      push.set(0, 0, 0);
      pushSpeed.set(0, 0, 0);
      return;
    }
    for (const e of frame.events) {
      const f = force(e, frame.focus);
      if (!f) continue;
      const dx = x - e.x,
        dz = z - e.z,
        d = Math.hypot(dx, dz);
      const scale = d > 0.05 ? (f * 7) / d : 0;
      pushSpeed.x += dx * scale;
      pushSpeed.z += dz * scale;
      pushSpeed.y -= f * 3.2;
    }
    pushSpeed.clampLength(0, 11);
    pushSpeed.addScaledVector(push, -210 * dt);
    pushSpeed.multiplyScalar(Math.exp(-15 * dt));
    push.addScaledVector(pushSpeed, dt);
  }

  function follow(
    frame: Frame,
    radii: Radii,
    dt: number,
    width: number,
    height: number,
  ) {
    const { view, reduced, poses, game } = frame;
    const id = game.cars[frame.focus] ? frame.focus : 0;
    const car = game.cars[id];
    const x = poses[id * 3],
      z = poses[id * 3 + 1],
      heading = poses[id * 3 + 2];
    const wide = camera.aspect > 1.9 ? -4 : camera.aspect < 1.3 ? 6 : 0;
    const fresh = lastView === "" || lastView === "menu" || game !== lastGame;

    if (
      fresh ||
      id !== lastFocus ||
      (view === "cockpit") !== (lastView === "cockpit")
    ) {
      // A long glide would show mostly empty floor, and after a fall it would start in the abyss.
      // So those are cuts that settle: framed at once, from slightly further back.
      const moved = !reduced && !fresh && id !== lastFocus,
        near =
          Math.hypot(camera.position.x - x, camera.position.z - z) < 20 &&
          fall === 0;
      glide = arrive = over = 0;
      if (moved && view !== "cockpit") {
        if (near) startGlide();
        else arrive = 1;
      }
      yaw = lastHeading = heading;
      speed = Math.hypot(car.vx, car.vz);
      turning = roll = fall = lift = 0;
      push.set(0, 0, 0);
      pushSpeed.set(0, 0, 0);
      if (fresh)
        intro = game.time < 0.05 && !reduced && view === "chase" ? 1 : 0;
    }
    if (view === "outro" && lastView !== "outro") {
      if (lastView !== "" && lastView !== "menu" && !reduced) startGlide();
      orbit = heading + 2.1;
      outro = dodge = 0;
      intro = 0;
    }

    speed = ease(speed, Math.hypot(car.vx, car.vz), 5, dt);
    turbo = ease(turbo, car.boosting ? 1 : 0, car.boosting ? 5 : 2.5, dt);
    if (dt > 0) {
      const rate = clamp(turnBetween(lastHeading, heading) / dt, -3, 3);
      turning = ease(turning, rate, 6, dt);
    }
    lastHeading = heading;
    shake(frame, x, z, dt);

    if (view === "outro") {
      const winnerFell = car.fallen;
      outro += dt;
      // Sweeps round to the winner's nose, then drifts.
      orbit -= reduced ? 0 : dt * (0.16 + 0.5 * Math.exp(-outro * 0.7));
      // Rises over a neighbour rather than driving through it.
      const wish = winnerFell ? 0 : blocked(frame, id, x, z);
      dodge = outro <= dt ? wish : ease(dodge, wish, 2.5, dt);
      // Steps aside and back when the result panel is about to cover the left half.
      const aside = smooth(clamp((outro - PANEL_SOON) / 1.1, 0, 1));
      const radius = winnerFell
        ? radii.outer + 9
        : WINNER_RADIUS + dodge * 0.8 + aside * 1.7;
      const cx = winnerFell ? 0 : x,
        cz = winnerFell ? 0 : z;
      camera.fov = 44 + wide;
      camera.position.set(
        cx + Math.sin(orbit) * radius,
        winnerFell ? 13 : 2.7 + dodge * 3.4,
        cz - Math.cos(orbit) * radius,
      );
      look.set(cx, winnerFell ? 0 : 1.15 - dodge * 0.3, cz);
      camera.lookAt(look);
      if (aside > 0)
        camera.setViewOffset(
          width,
          height,
          -width * (WINNER_LINE - 0.5) * aside,
          0,
          width,
          height,
        );
      return;
    }

    if (view === "cockpit" && !car.fallen) {
      camera.fov = 74 + (reduced ? 0 : Math.min(6, speed * 0.25) + turbo * 5);
      const fx = Math.sin(heading),
        fz = -Math.cos(heading);
      camera.position.set(x + fx * 0.38, 1.56, z + fz * 0.38);
      look.set(x + fx * 20.38, 1.35, z + fz * 20.38);
      camera.position.addScaledVector(push, 0.14);
      camera.lookAt(look);
      roll = ease(
        roll,
        reduced ? 0 : clamp(turning * 0.02, -0.05, 0.05),
        6,
        dt,
      );
      camera.rotateZ(roll);
      return;
    }

    if (car.fallen) {
      if (fall === 0) {
        startDrop(car, x, z);
        position.copy(camera.position);
      }
      fall += dt;
      drop(dt);
      // Leans out over the rim, because the floor would hide the car from the chase position.
      const s = reduced ? 1 : smooth(Math.min(1, fall / 0.75));
      const run = Math.hypot(dropSpeed.x, dropSpeed.z) || 1;
      goal.set(
        x - (dropSpeed.x / run) * 3.4,
        9.2,
        z - (dropSpeed.z / run) * 3.4,
      );
      camera.position.lerpVectors(position, goal, s);
      camera.fov = ease(camera.fov, 56 + wide, 4, dt);
      const t = reduced ? 1 : 1 - Math.exp(-dt * 14);
      goal.copy(dropped);
      goal.y = Math.max(goal.y, -15);
      look.lerp(goal, t);
      camera.lookAt(look);
      return;
    }

    // Chase. The car stays locked in the frame. Only the heading trails, as the steering expects.
    yaw += turnBetween(yaw, heading) * (1 - Math.exp(-dt * 6));
    const reach = Math.hypot(x, z);
    const outward =
      reach > 1 ? (Math.sin(heading) * x - Math.cos(heading) * z) / reach : 0;
    // Near the outer edge the camera rises, so the drop behind the rim is easy to see.
    const danger =
      clamp((reach - radii.outer + 11) / 8, 0, 1) * clamp(outward * 1.6, 0, 1);
    lift = ease(lift, danger, 2.5, dt);
    let back = 9.6 + speed * 0.07 + (reduced ? 0 : turbo * 1.1),
      up = 5.2 + speed * 0.02 + lift * 1.6,
      side = 0;
    if (intro > 0) {
      intro = Math.max(
        0,
        intro - dt / (game.time > 0.05 ? 0.5 : INTRO_SECONDS),
      );
      const s = smooth(intro);
      back += s * 13;
      up += s * 8;
      side = s * 1.5;
    }
    const a = yaw + side;
    arrive = ease(arrive, 0, 6, dt);
    back += arrive * 3;
    up += arrive * 1.6;
    // A wall between the camera and the car: climb until the car shows above its top.
    let climb = 0;
    if (game.config.walls) {
      const t = wallBehind(x, z, -Math.sin(yaw), Math.cos(yaw), radii);
      if (t < back) climb = Math.min(1.25, (WALL_TOP - 0.6) / Math.max(t, 0.1));
    }
    const slope = (up - 0.6) / back;
    over = ease(over, Math.max(0, climb - slope), 5, dt);
    if (over > 0.001) {
      const reachOut = Math.hypot(back, up - 0.6),
        angle = Math.atan(slope + over);
      back = reachOut * Math.cos(angle);
      up = 0.6 + reachOut * Math.sin(angle);
    }
    camera.fov =
      56 + wide + (reduced ? 1 : Math.min(3, speed * 0.2) + turbo * 5);
    camera.position.set(x - Math.sin(a) * back, up, z + Math.cos(a) * back);
    // The tilt that puts the car exactly on its line, at every distance, height and field of view.
    const tilt =
      Math.atan2(up - 0.6, back) -
      Math.atan((CAR_LINE * 2 - 1) * Math.tan((camera.fov * Math.PI) / 360));
    const lean = reduced ? 0 : turning * 0.3,
      far = 20;
    look.set(
      camera.position.x + Math.sin(a) * far + Math.cos(a) * lean,
      up - Math.tan(tilt) * far,
      camera.position.z - Math.cos(a) * far + Math.sin(a) * lean,
    );
    camera.position.add(push);
    look.addScaledVector(push, 0.35);
    camera.lookAt(look);
    roll = ease(
      roll,
      reduced ? 0 : clamp(turning * 0.019, -0.045, 0.045),
      5,
      dt,
    );
    camera.rotateZ(roll);
  }

  return {
    camera,
    /** Runs work without letting it move the camera. */
    hold(work: () => void) {
      held = true;
      try {
        work();
      } finally {
        held = false;
      }
    },
    update(
      frame: Frame,
      radii: Radii,
      dt: number,
      width: number,
      height: number,
    ) {
      if (held) return;
      time += dt;
      camera.aspect = width / height;
      if (frame.view === "menu") menu(width, height, frame.reduced);
      else {
        if (camera.view?.enabled) camera.clearViewOffset();
        follow(frame, radii, dt, width, height);
        if (glide > 0) {
          glide = Math.max(0, glide - dt / GLIDE_SECONDS);
          const s = smooth(glide);
          camera.position.lerp(fromPosition, s);
          camera.quaternion.slerp(fromTurn, s);
          camera.fov += (fromFov - camera.fov) * s;
        }
        lastFocus = frame.game.cars[frame.focus] ? frame.focus : 0;
      }
      const p = camera.position;
      if (!Number.isFinite(p.x + p.y + p.z + camera.fov)) {
        // One broken pose must not leave the picture black for the rest of the round.
        p.set(0, 30, 40);
        camera.fov = 56;
        camera.lookAt(0, 0, 0);
        push.set(0, 0, 0);
        pushSpeed.set(0, 0, 0);
        yaw = lastHeading = turning = roll = speed = 0;
        lastView = "";
      } else lastView = frame.view;
      lastGame = frame.game;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
  };
}
