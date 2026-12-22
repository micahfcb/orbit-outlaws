import * as T from "three";
import type { Car, GameEvent } from "../../sim/types";
import { knock } from "../knock";
import { terrain } from "../terrain";
import type { CarUniforms } from "./material";
import { MODELS } from "./models";

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const near = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const turnBetween = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

/** Health at which each loose piece first bends and then flies off. */
const BENDS = [75, 60, 50, 40, 30, 0];
const FLIES = [50, 35, 20, 0, 0, -1];
export const FALL_SECONDS = 1.4;
const FLIGHT_SECONDS = 1.5;
/** Height the body rolls around. */
const AXLE = 0.42;
/** Height of the point a flying car turns over. */
const WAIST = 0.75;

class Spring {
  value = 0;
  speed = 0;
  constructor(private stiffness: number, private damping: number) {}
  step(goal: number, dt: number) {
    this.speed += (-this.stiffness * (this.value - goal) - this.damping * this.speed) * dt;
    this.value += this.speed * dt;
  }
  reset() {
    this.value = this.speed = 0;
  }
}

const quaternion = new T.Quaternion(),
  spin = new T.Quaternion(),
  euler = new T.Euler(0, 0, 0, "YXZ"),
  axis = new T.Vector3(),
  up = new T.Vector3(0, 1, 0),
  offset = new T.Vector3(),
  waist = new T.Vector3(),
  scale = new T.Vector3(),
  matrix = new T.Matrix4(),
  inverse = new T.Matrix4();

/** Everything that makes one car feel alive. Reads the simulation, never writes it. */
export class CarMotion {
  /** Where the car stands or falls. The meshes copy it. */
  readonly world = new T.Matrix4();
  /** world times body sway: flames and lamps follow it. */
  readonly bodyWorld = new T.Matrix4();
  readonly debris = new T.Matrix4();
  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  visible = true;
  /** Seconds since the fall began, or -1. */
  fall = -1;
  /** Metres between the wheels and the floor below them. */
  lift = 0;
  boost = 0;
  heat = 1;
  shield = 0;
  shieldHit = 9;
  ice = 0;
  magnet = 0;
  steer = 0;
  private yaw = 0;
  private velocity = new T.Vector2();
  private rolled = 0;
  private whirl = 0;
  private push = 0;
  private lastSpeed = 0;
  private roll = new Spring(150, 11);
  private pitch = new Spring(150, 11);
  private heave = new Spring(210, 12);
  private squash = new Spring(320, 15);
  private squashAxis = 0;
  private wear = 0;
  private wreck = 0;
  private frost = 0;
  private repair = -1;
  private flights = new Float32Array(6).fill(-1);
  private dent = 0;
  private fresh = true;
  private fallVelocity = new T.Vector3();
  /** The slope the car leans to, in metres per metre towards +x and +z. */
  private riseX = 0;
  private riseZ = 0;
  private flying = false;
  /** The hop of a ram was in the air in the last frame. */
  private hopping = false;
  /** Extra heading while a blow turns the car. The shadow turns with it. */
  turn = 0;
  /** How far the car is opened because it stands in front of the followed one, 0 to 1. */
  veil = 0;
  /** Highest point of the present flight. */
  private top = 0;

  constructor(readonly uniforms: CarUniforms, public model: number, private id: number) {}

  reset() {
    this.fresh = true;
    this.fall = -1;
    this.lift = this.turn = 0;
    this.flying = this.hopping = false;
    for (const s of [this.roll, this.pitch, this.heave, this.squash]) s.reset();
    this.wear = this.wreck = this.frost = this.boost = this.shield = this.ice = this.magnet = 0;
    this.repair = -1;
    this.shieldHit = 9;
    this.flights.fill(-1);
    this.dent = 0;
    for (const d of this.uniforms.uDent.value) d.set(0, 0, 0, 0);
    this.uniforms.uLoose.value.fill(0);
    this.uniforms.uFall.value = 0;
    this.uniforms.uFill.value = 0.34;
  }

  /** A contact, a power or a wreck that involves this car. */
  react(e: GameEvent, reduced: boolean) {
    if (e.kind === "power" && e.power === "repair") this.repair = 0;
    if (e.kind !== "hit" && e.kind !== "bump" && e.kind !== "block") return;
    if (e.kind === "block") this.shieldHit = 0;
    // Contact point in car space: x to the right, z to the tail.
    const dx = e.x - this.x,
      dz = e.z - this.z,
      s = Math.sin(this.heading),
      c = Math.cos(this.heading);
    const lx = dx * c + dz * s,
      lz = -dx * s + dz * c,
      l = Math.hypot(lx, lz) || 1;
    const force = clamp((e.speed ?? 9) / 13, 0.35, 1.2) * (e.kind === "hit" ? 1.25 : 0.8) * (reduced ? 0.35 : 1);
    this.roll.speed -= (lx / l) * 4.4 * force;
    this.pitch.speed += (lz / l) * 3.2 * force;
    this.heave.speed += 2.6 * force;
    this.squash.speed -= 3.4 * force;
    this.squashAxis = Math.abs(lx) > Math.abs(lz) ? 0 : 1;
    // The first picture may stand still for a moment, so the crunch is there at once.
    if (e.kind === "hit" && !reduced) this.squash.value = Math.min(this.squash.value, -0.13);
    if (e.kind === "hit" && e.sourceId !== undefined) {
      const panel = Math.abs(lz) > Math.abs(lx) * 1.1;
      this.uniforms.uDent.value[this.dent++ % 3].set(
        panel ? clamp(lx, -0.6, 0.6) : Math.sign(lx) * 1.15,
        0.85,
        panel ? Math.sign(lz) * 1.5 : clamp(lz, -1.2, 1.2),
        0.24,
      );
    }
  }

  update(car: Car, x: number, y: number, z: number, a: number, dt: number, clock: number, reduced: boolean) {
    const u = this.uniforms;
    if (car.fallen) this.tumble(car, dt);
    else {
      if (this.fall >= 0) this.reset();
      const jump = Math.hypot(x - this.x, z - this.z) > 5;
      if (this.fresh || jump) {
        this.heading = a;
        this.lastSpeed = Math.hypot(car.vx, car.vz);
        this.yaw = 0;
        this.fresh = false;
        this.flying = false;
        this.lean(car, x, z, a, 1e3);
      }
      if (dt > 0) this.drive(car, a, dt, clock, reduced);
      if (dt > 0) this.land(car, y, reduced);
      this.lean(car, x, z, a, dt);
      this.x = x;
      this.y = y;
      this.z = z;
      this.lift = car.air ? Math.max(0, y - terrain.height(x, z)) : 0;
      this.heading = a;
      this.velocity.set(car.vx, car.vz);
      quaternion.setFromUnitVectors(up, axis.set(-this.riseX, 1, -this.riseZ).normalize());
      const k = knock.cars[this.id];
      this.turn = k.turn;
      this.lift += k.y;
      quaternion.multiply(spin.setFromAxisAngle(up, -a - k.turn));
      if (k.kind === "none") this.world.compose(offset.set(x, y, z), quaternion, scale.set(1, 1, 1));
      else {
        // It turns over its waist, not over its wheels.
        quaternion.multiply(spin.setFromEuler(euler.set(k.pitch, 0, k.roll)));
        waist.set(0, -WAIST, 0).applyQuaternion(quaternion);
        offset.set(x + k.x, y + k.y + WAIST, z + k.z).add(waist);
        this.world.compose(offset, quaternion, scale.set(1, 1, 1));
      }
      this.touchDown(k.y, k.hop, reduced);
    }
    this.health(car, dt, clock, reduced);

    // Body on its springs.
    const k = this.squash.value;
    quaternion.setFromEuler(euler.set(this.pitch.value, 0, this.roll.value));
    matrix.makeTranslation(0, -AXLE, 0);
    u.uSway.value
      .compose(
        offset.set(0, AXLE + this.heave.value, 0),
        quaternion,
        scale.set(1 + (this.squashAxis ? -k * 0.4 : k), 1 - k * 0.7, 1 + (this.squashAxis ? k : -k * 0.4)),
      )
      .multiply(matrix);
    this.bodyWorld.multiplyMatrices(this.world, u.uSway.value);
    u.uDebris.value.copy(inverse.copy(this.world).invert()).multiply(this.debris);
    u.uDrive.value.set(this.rolled % 1000, this.steer, this.whirl % TAU, u.uDrive.value.w);
  }

  /** Lays the car along the slope. In the air it keeps its attitude and the nose sinks a little. */
  private lean(car: Car, x: number, z: number, a: number, dt: number) {
    const fx = Math.sin(a),
      fz = -Math.cos(a);
    if (car.air) {
      // Turning in the air must not carry the old slope sideways, so only the nose moves.
      const nose = this.riseX * fx + this.riseZ * fz,
        change = (Math.max(-0.3, nose - 0.24) - nose) * (1 - Math.exp(-2.6 * dt));
      this.riseX += fx * change;
      this.riseZ += fz * change;
      return;
    }
    const { along, across } = terrain.incline(x, z, a);
    this.riseX = near(this.riseX, fx * along - fz * across, 13, dt);
    this.riseZ = near(this.riseZ, fz * along + fx * across, 13, dt);
  }

  /** Touching down: the body sinks into its springs, more after a longer drop. */
  private land(car: Car, y: number, reduced: boolean) {
    if (car.air) this.top = this.flying ? Math.max(this.top, y) : Math.max(this.y, y);
    else if (this.flying) {
      const hard = clamp((this.top - y) / 3, 0, 1.3) * (reduced ? 0.4 : 1);
      this.squash.speed += 3.6 * hard;
      this.squashAxis = 0;
      this.heave.speed -= 3 * hard;
      this.pitch.speed -= 0.9 * hard;
    }
    this.flying = car.air;
  }

  /** The end of a hop: the body sinks into its springs. */
  private touchDown(height: number, hop: number, reduced: boolean) {
    const high = height > 0.05;
    if (this.hopping && !high) {
      const hard = clamp(hop / 2, 0.25, 1.3) * (reduced ? 0.4 : 1);
      this.squash.speed += 3.2 * hard;
      this.squashAxis = 0;
      this.heave.speed -= 2.6 * hard;
    }
    this.hopping = high;
  }

  private drive(car: Car, a: number, dt: number, clock: number, reduced: boolean) {
    const speed = Math.hypot(car.vx, car.vz);
    const ahead = car.vx * Math.sin(a) - car.vz * Math.cos(a);
    const rate = clamp(turnBetween(this.heading, a) / dt, -4, 4);
    this.yaw = near(this.yaw, rate, 14, dt);
    const working = car.hp > 0 && car.freeze <= 0;
    this.steer = near(this.steer, clamp(this.yaw * 0.24, -0.5, 0.5), 12, dt);
    this.rolled += car.freeze > 0 ? 0 : ahead * dt;
    this.whirl += dt * (working ? 1.6 + speed * 0.14 + this.boost * 5 : car.hp > 0 ? 0 : 0.3);
    this.push = near(this.push, clamp((speed - this.lastSpeed) / dt, -26, 26), 10, dt);
    this.lastSpeed = speed;
    this.boost = near(this.boost, car.boosting && working ? 1 : 0, car.boosting ? 11 : 5, dt);

    const calm = reduced ? 0.35 : 1;
    const lean = clamp(this.yaw * speed * 0.0085, -0.2, 0.2) * calm;
    const nod = (clamp(this.push * 0.0062, -0.12, 0.07) + this.boost * 0.075) * calm;
    let lift = -this.boost * 0.05;
    if (!reduced && working) {
      // Engines hum. The saucer floats.
      lift += Math.sin(clock * 38 + this.model * 2) * 0.0035;
      if (this.model === 3) lift += 0.07 + Math.sin(clock * 2.3 + this.model) * 0.05;
    }
    if (car.hp <= 0) lift -= 0.07;
    // Nothing presses on the wheels in the air, so they hang.
    if (car.air) lift += 0.13;
    const steps = Math.max(1, Math.ceil(dt * 90));
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      this.roll.step(lean + (car.hp <= 0 ? 0.07 : 0), h);
      this.pitch.step(nod, h);
      this.heave.step(lift, h);
      this.squash.step(0, h);
    }
    this.squash.value = clamp(this.squash.value, -0.2, 0.2);
  }

  /** Over the edge: tip, tumble, glow and shrink away. */
  private tumble(car: Car, dt: number) {
    if (this.fall < 0) {
      this.fall = 0;
      let vx = this.velocity.x,
        vz = this.velocity.y;
      const speed = Math.hypot(vx, vz);
      if (speed < 3) {
        // Bumped off almost standing still: keep going away from the floor it left.
        const out = terrain.toEdge(this.x, this.z),
          // Already past the edge, the nearest edge lies behind.
          way = terrain.edge(this.x, this.z) < 0 ? -3.5 : 3.5;
        vx += out.x * way;
        vz += out.z * way;
      }
      const limit = Math.min(1, 13 / (Math.hypot(vx, vz) || 1));
      this.fallVelocity.set(vx * limit, 3.4, vz * limit);
      // Struck in the air: it goes on from where the picture shows it.
      const k = knock.cars[this.id];
      this.x += k.x;
      this.y += k.y;
      this.z += k.z;
      this.heading += k.turn;
      this.turn = 0;
      if (this.fresh) {
        this.x = car.x;
        this.y = car.y;
        this.z = car.z;
        this.heading = car.a;
        this.fresh = false;
      }
    }
    this.fall += dt;
    const t = this.fall,
      v = this.fallVelocity;
    const drag = Math.exp(-dt * 1.1);
    v.x *= drag;
    v.z *= drag;
    // A last hop off the edge, long enough to see the whole car turn over. Then it drops.
    v.y -= (t < 0.35 ? 8 : 15) * dt;
    this.x += v.x * dt;
    this.y += v.y * dt;
    this.z += v.z * dt;
    this.boost = near(this.boost, 0, 6, dt);
    this.steer = Math.sin(t * 16) * 0.4;
    this.rolled += dt * 16;
    const flat = Math.hypot(v.x, v.z) || 1;
    axis.set(v.z / flat, 0, -v.x / flat);
    quaternion.setFromAxisAngle(axis, 2.2 * t + 3.0 * t * t);
    quaternion.multiply(spin.setFromAxisAngle(up, -this.heading - t * t * 0.9));
    const size = 1 - 0.9 * smooth(0.85, FALL_SECONDS, t);
    this.world.compose(offset.set(this.x, this.y, this.z), quaternion, scale.set(size, size, size));
    this.uniforms.uFall.value = 0.9 * smooth(0.75, FALL_SECONDS, t);
    // The void has no floor to throw light back, so the car brings its own.
    this.uniforms.uFill.value = 0.34 + 0.5 * smooth(0, 0.3, t);
  }

  private health(car: Car, dt: number, clock: number, reduced: boolean) {
    const u = this.uniforms;
    const hurt = 1 - clamp(car.hp, 0, 100) / 100;
    this.wear = near(this.wear, hurt, hurt > this.wear ? 9 : 2.4, dt);
    this.wreck = near(this.wreck, car.hp <= 0 ? 1 : 0, 5, dt);
    this.frost = near(this.frost, car.freeze > 0 ? 1 : 0, car.freeze > 0 ? 9 : 4, dt);
    this.ice = near(this.ice, car.freeze > 0 ? 1 : 0, car.freeze > 0 ? 14 : 16, dt);
    this.shield = near(this.shield, car.shield > 0 ? 1 : 0, car.shield > 0 ? 9 : 14, dt);
    this.magnet = near(this.magnet, car.magnet > 0 ? 1 : 0, 9, dt);
    this.shieldHit += dt;
    const flash = clamp(car.hit / 0.3, 0, 1);
    u.uHealth.value.set(this.wear, this.wreck, 0.32 * flash ** 4, this.frost);

    let sweep = -9;
    if (this.repair >= 0) {
      this.repair += dt / 1.1;
      sweep = -0.4 + (((this.repair * 2) % 1) * 3.2);
      if (this.repair >= 1) this.repair = -1;
    }
    // A hurt engine misfires, a wreck only glimmers.
    const miss = car.hp > 0 && car.hp <= 35 && !reduced && Math.sin(clock * 7 + this.model) * Math.sin(clock * 11.3) > 0.45 ? 0.45 : 1;
    this.heat = car.hp <= 0 ? 0.35 : (1 + this.boost * 1.6) * miss * (1 - this.frost * 0.7);
    u.uGlow.value.set(this.heat, this.boost, u.uGlow.value.z, sweep);

    const loose = u.uLoose.value;
    for (let i = 0; i < 6; i++) {
      const gone = car.hp <= FLIES[i],
        bent = car.hp <= BENDS[i];
      if (gone && this.flights[i] < 0) {
        this.flights[i] = 0;
        this.debris.copy(this.world);
      }
      if (!gone) this.flights[i] = -1;
      else this.flights[i] = Math.min(FLIGHT_SECONDS, this.flights[i] + dt);
      loose[i] = gone ? 2 + this.flights[i] : near(Math.min(loose[i], 1), bent ? 0.75 : 0, 9, dt);
    }
    if (car.hp >= 100)
      for (const d of u.uDent.value) d.w = near(d.w, 0, 4, dt);
  }

  get jets() {
    return MODELS[this.model].jets;
  }
}
