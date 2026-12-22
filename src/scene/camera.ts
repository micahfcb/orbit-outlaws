import * as T from "three";
import type { Car, GameEvent } from "../sim/types";
import type { Frame, View } from "./contract";
import { terrain } from "./terrain";

const INTRO_SECONDS = 2.5;
const GLIDE_SECONDS = 0.8;
/** Where the followed car sits in the chase view. The page anchors its cues to --car-x and --car-y. */
const CAR_LINE = 0.66;
/** The result panel covers the left half, so the winner moves to this part of the width. */
const WINNER_LINE = 0.72;
const WINNER_RADIUS = 7.6;
/** Highest point of the walls in Wreck It, with their posts. The chase view looks over it. */
const WALL_TOP = 2.9;
/** The eye line the views turn around: this high above the wheels. */
const EYE = 0.6;
/** The steepest look down on the car, before the camera comes closer instead. */
const STEEP = 1.25;
/** Below this distance to a building the camera also looks for a free side. */
const TIGHT = 6;
/** The chase view stays at least this far from the car, if need be upward. */
const NEAREST = 7.6;
/** Directions, in radians beside the view, in which the camera feels for buildings. */
const FEELERS = [0, 0.1, -0.1, 0.22, -0.22, 0.38, -0.38, 0.6, -0.6];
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
    /** Height the camera rides on. It trails the car, so hills are felt. */
    ground = 0,
    groundSpeed = 0,
    /** Height the picture is aimed at. Almost the car's own. */
    aim = 0,
    /** Extra height to see over a crest or a ledge ahead. */
    crest = 0,
    /** Distance behind the car that is free, and the turn to a free side. */
    room = 99,
    aside = 0,
    air = 0,
    wasAir = false,
    /** Highest point of the present flight. */
    top = 0,
    pitch = 0,
    bank = 0,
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
  function startDrop(car: Car, x: number, z: number, y: number) {
    let vx = car.vx,
      vz = car.vz;
    if (Math.hypot(vx, vz) < 3) {
      const out = terrain.toEdge(x, z),
        // Already past the edge, the nearest edge lies behind.
        way = terrain.edge(x, z) < 0 ? -3.5 : 3.5;
      vx += out.x * way;
      vz += out.z * way;
    }
    const limit = Math.min(1, 13 / (Math.hypot(vx, vz) || 1));
    dropSpeed.set(vx * limit, 0, vz * limit);
    dropped.set(x, y + 0.6, z);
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

  /** How far the floor ahead lies below the car, where the view could not reach it. 0 to about 4. */
  function hiddenAhead(x: number, y: number, z: number, heading: number) {
    if (terrain.round) return 0;
    let most = 0;
    for (const turn of [0, -0.5, 0.5]) {
      const fx = Math.sin(heading + turn),
        fz = -Math.cos(heading + turn);
      for (const d of [6, 11, 17, 24]) {
        const px = x + fx * d,
          pz = z + fz * d;
        if (terrain.edge(px, pz) < 0) break;
        const below = y - terrain.height(px, pz);
        // Near places count in full. Far ones are flatter in the picture and easier to see.
        most = Math.max(most, below * (turn ? 0.7 : 1) * Math.min(1, 14 / d));
      }
    }
    return clamp(most, 0, 4);
  }

  /** Follows the height of the car: the camera on a soft spring, its aim almost at once. */
  function ride(car: Car, y: number, dt: number, reduced: boolean) {
    // Critically damped, so it never swings back. In small steps, so a slow frame changes nothing.
    const stiff = 5.5;
    for (let left = dt; left > 1e-6; left -= 1 / 90) {
      const h = Math.min(left, 1 / 90);
      groundSpeed += (stiff * stiff * (y - ground) - 2 * stiff * groundSpeed) * h;
      ground += groundSpeed * h;
    }
    aim = ease(aim, y, 16, dt);
    // Touching down is felt as one soft dip.
    if (!car.air && wasAir && !reduced)
      pushSpeed.y -= clamp((top - y) * 0.8, 0, 2.6);
    top = car.air ? Math.max(wasAir ? top : y, y) : y;
    wasAir = car.air;
    const { x, z, a } = car;
    const slope = terrain.incline(x, z, a);
    const drop = car.air && y - terrain.height(x, z) > 0.8;
    air = ease(air, drop && !reduced ? 1 : 0, drop ? 4 : 2, dt);
    pitch = ease(pitch, car.air ? pitch * 0.9 - 0.03 : slope.along, 6, dt);
    bank = ease(bank, car.air ? 0 : slope.across, 5, dt);
  }
  /** Lifts the camera off the ground and out of solids. The last word, after all springs. */
  function clear(height: number) {
    const p = camera.position;
    if (terrain.round) return;
    if (terrain.edge(p.x, p.z) > -1)
      p.y = Math.max(p.y, terrain.height(p.x, p.z) + height);
    terrain.pushOut(p, 0.6);
  }
  /** The one of two directions with more free floor for the closing camera. */
  function freeSide(x: number, y: number, z: number, a: number, b: number) {
    const score = (o: number) => {
      const s = terrain.view(x, y + EYE, z, Math.sin(o), -Math.cos(o), 9, STEEP, 0);
      return Math.min(s.free, 12) - Math.max(0, s.slope) * 4;
    };
    return score(b) > score(a) + 1 ? b : a;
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
    const y = frame.heights[id];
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
      turning = roll = fall = lift = crest = air = aside = 0;
      wasAir = false;
      ground = aim = y;
      groundSpeed = 0;
      room = 99;
      const slope = terrain.incline(x, z, heading);
      pitch = slope.along;
      bank = slope.across;
      push.set(0, 0, 0);
      pushSpeed.set(0, 0, 0);
      if (fresh)
        intro = game.time < 0.05 && !reduced && view === "chase" ? 1 : 0;
    }
    if (view === "outro" && lastView !== "outro") {
      if (lastView !== "" && lastView !== "menu" && !reduced) startGlide();
      orbit = freeSide(x, y, z, heading + 2.1, heading - 2.1);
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
    ride(car, y, dt, reduced);

    if (view === "outro") {
      const winnerFell = car.fallen;
      outro += dt;
      // Sweeps round to the winner's nose, then drifts.
      orbit -= reduced ? 0 : dt * (0.16 + 0.5 * Math.exp(-outro * 0.7));
      // Rises over a neighbour rather than driving through it.
      const wish = winnerFell ? 0 : blocked(frame, id, x, z);
      dodge = outro <= dt ? wish : ease(dodge, wish, 2.5, dt);
      // Steps aside and back when the result panel is about to cover the left half.
      const stepAside = smooth(clamp((outro - PANEL_SOON) / 1.1, 0, 1));
      let radius = WINNER_RADIUS + dodge * 0.8 + stepAside * 1.7,
        up = 2.7 + dodge * 3.4;
      if (winnerFell) {
        // Nobody is left to show, so show the whole place.
        const place = terrain.span();
        radius = place.radius + 9;
        up = terrain.round ? 13 : radius * 0.32;
        look.set(place.x, 0, place.z);
      } else {
        const s = terrain.view(
          x,
          y + EYE,
          z,
          Math.sin(orbit),
          -Math.cos(orbit),
          radius,
          STEEP,
          0,
        );
        over = ease(over, Math.max(0, s.slope), outro <= dt ? 99 : 3, dt);
        room = ease(room, clamp(s.free, 3.4, 99), outro <= dt ? 999 : 4, dt);
        radius = Math.min(radius, room);
        up = Math.max(up, EYE + over * radius);
        look.set(x, y + 1.15 - dodge * 0.3, z);
        up += y;
      }
      camera.fov = 44 + wide;
      camera.position.set(
        look.x + Math.sin(orbit) * radius,
        up,
        look.z - Math.cos(orbit) * radius,
      );
      clear(1.2);
      camera.lookAt(look);
      if (stepAside > 0)
        camera.setViewOffset(
          width,
          height,
          -width * (WINNER_LINE - 0.5) * stepAside,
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
      // The seat tilts with the car, but softly: the horizon must stay calm.
      const nose = reduced ? pitch * 0.5 : pitch;
      camera.position.set(x + fx * 0.38, aim + 1.56 + nose * 0.4, z + fz * 0.38);
      look.set(
        x + fx * 20.38,
        aim + 1.35 + nose * 20,
        z + fz * 20.38,
      );
      camera.position.addScaledVector(push, 0.14);
      camera.lookAt(look);
      roll = ease(
        roll,
        reduced ? 0 : clamp(turning * 0.02, -0.05, 0.05),
        6,
        dt,
      );
      camera.rotateZ(roll + (reduced ? 0 : bank * 0.45));
      return;
    }

    if (car.fallen) {
      if (fall === 0) {
        startDrop(car, x, z, y);
        position.copy(camera.position);
      }
      fall += dt;
      drop(dt);
      // Leans out over the rim, because the floor would hide the car from the chase position.
      const s = reduced ? 1 : smooth(Math.min(1, fall / 0.75));
      const run = Math.hypot(dropSpeed.x, dropSpeed.z) || 1;
      goal.set(
        x - (dropSpeed.x / run) * 3.4,
        y + 9.2,
        z - (dropSpeed.z / run) * 3.4,
      );
      camera.position.lerpVectors(position, goal, s);
      clear(1);
      camera.fov = ease(camera.fov, 56 + wide, 4, dt);
      const t = reduced ? 1 : 1 - Math.exp(-dt * 14);
      goal.copy(dropped);
      goal.y = Math.max(goal.y, y - 15);
      look.lerp(goal, t);
      camera.lookAt(look);
      return;
    }

    // Chase. The car stays locked in the frame. Only the heading trails, as the steering expects.
    yaw += turnBetween(yaw, heading) * (1 - Math.exp(-dt * 6));
    // Near an edge ahead the camera rises, so the drop behind the rim is easy to see.
    const edge = terrain.edge(x, z),
      outward = clamp(
        (edge - terrain.edge(x + Math.sin(heading) * 2, z - Math.cos(heading) * 2)) / 2,
        0,
        1,
      );
    const out = terrain.toEdge(x, z),
      // The old round floor has no such help at its pit.
      pit = terrain.round && out.x * x + out.z * z < 0;
    const danger = pit
      ? 0
      : clamp((11 - edge) / 8, 0, 1) * clamp(outward * 1.6, 0, 1);
    lift = ease(lift, danger, 2.5, dt);
    crest = ease(crest, hiddenAhead(x, y, z, heading), 2.2, dt);
    let back = 9.6 + speed * 0.07 + (reduced ? 0 : turbo * 1.1 + air * 0.8),
      up = 5.2 + speed * 0.02 + lift * 1.6 + crest * 0.75,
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
    let a = yaw + side;
    arrive = ease(arrive, 0, 6, dt);
    back += arrive * 3;
    up += arrive * 1.6;
    // From here on `up` counts from the car's own height, because that is what the view turns around.
    up += ground - aim;
    // Something between the camera and the car: climb until the car shows above it. Too tall for
    // that, as a building: come closer, and swing to a free side when it stands right behind.
    const wall = game.config.walls ? WALL_TOP : 0,
      eye = aim + EYE;
    let sight = terrain.view(x, eye, z, -Math.sin(a), Math.cos(a), back, STEEP, wall),
      climb = sight.slope,
      free = sight.free,
      swing = 0;
    // Look where the view is about to swing too, so it has climbed before a ledge cuts in.
    const soon = yaw + turnBetween(yaw, heading) * 0.8;
    sight = terrain.view(x, eye, z, -Math.sin(soon), Math.cos(soon), back, STEEP, 0);
    climb = Math.max(climb, sight.slope);
    if (free < TIGHT) {
      for (const turn of [0.45, -0.45, 0.9, -0.9, 1.35, -1.35]) {
        sight = terrain.view(x, eye, z, -Math.sin(yaw + turn), Math.cos(yaw + turn), back, STEEP, 0);
        // A small turn wins over a big one, and the side it already took over the other.
        if (sight.free > free + 1 + (turn * aside < 0 ? 2 : 0)) {
          free = Math.min(sight.free, TIGHT + 3);
          swing = turn;
        }
      }
    }
    // A steady walk round the car, never a leap.
    aside += clamp(ease(aside, swing, swing ? 5 : 1.6, dt) - aside, -2.4 * dt, 2.4 * dt);
    a += aside;
    // The room there really is. Rays to both sides see a corner before the view gets there, so the
    // camera comes closer at a steady speed and is never pushed round to the other side.
    free = Infinity;
    for (const near of FEELERS)
      free = Math.min(
        free,
        terrain.free(x, eye, z, -Math.sin(a + near), Math.cos(a + near), back + 2, STEEP) +
          Math.abs(near) * 9,
      );
    room = ease(room, Math.min(free - 0.2, back + 4), free < room ? 9 : 2.5, dt);
    const slope = (up - EYE) / back;
    over = ease(over, Math.max(0, climb - slope), climb - slope > over ? 7 : 4, dt);
    if (over > 0.001) {
      const reachOut = Math.hypot(back, up - EYE),
        angle = Math.atan(slope + over);
      back = reachOut * Math.cos(angle);
      up = EYE + reachOut * Math.sin(angle);
    }
    if (room < back) {
      const near = Math.max(room, 1);
      // Closer, but not as low: half of the height stays, so the road ahead stays in the picture.
      // Right in front of a building the view goes up, or the car would fill the screen.
      up = Math.max(
        Math.min(EYE + near * STEEP, EYE + (up - EYE) * (0.5 + (0.5 * near) / back)),
        EYE + Math.sqrt(Math.max(0, NEAREST * NEAREST - near * near)),
      );
      back = near;
    }
    camera.fov =
      56 + wide + (reduced ? 1 : Math.min(3, speed * 0.2) + turbo * 5 + air * 5);
    camera.position.set(
      x - Math.sin(a) * back,
      aim + up,
      z + Math.cos(a) * back,
    );
    clear(1.4);
    // The tilt that puts the car exactly on its line, at every distance, height and field of view.
    const flat = Math.hypot(camera.position.x - x, camera.position.z - z);
    const tilt =
      Math.atan2(camera.position.y - aim - EYE, flat) -
      Math.atan((CAR_LINE * 2 - 1) * Math.tan((camera.fov * Math.PI) / 360));
    const lean = reduced ? 0 : turning * 0.3,
      far = 20,
      // Straight at the car, also after something pushed the camera aside.
      ax = flat > 0.5 ? (x - camera.position.x) / flat : Math.sin(a),
      az = flat > 0.5 ? (z - camera.position.z) / flat : -Math.cos(a);
    look.set(
      camera.position.x + ax * far - az * lean,
      camera.position.y - Math.tan(tilt) * far,
      camera.position.z + az * far + ax * lean,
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
        follow(frame, dt, width, height);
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
