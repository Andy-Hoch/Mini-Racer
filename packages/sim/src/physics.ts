import { dcos, dexp, dhypot, dsin } from "./dmath";
import type { BoxBody } from "./collision";
import type { CarParams } from "./car";
import { wrapAngle } from "./math";

export interface Input {
  throttle: boolean;
  /** Foot brake: brakes hard and stays on line; reverses when nearly stopped. With gas it is the handbrake: kills grip, for drifts. */
  brake: boolean;
  /** +1 = turn left (counter-clockwise), -1 = turn right. */
  steer: -1 | 0 | 1;
  item: boolean;
}

export const NO_INPUT: Input = { throttle: false, brake: false, steer: 0, item: false };

/**
 * A car's physical state. Orientation is `heading` (radians); steering turns
 * it, and knocks add a little `spin` that dies off quickly.
 */
export type CarState = BoxBody;

export interface Surface {
  grip: number;
  drag: number;
  speedFactor: number;
}

export type SurfaceId = "road" | "grass" | "carpet" | "mat" | "tiles" | "wood" | "slick" | "flour" | "dirt" | "sand";

export const SURFACES: Record<SurfaceId, Surface> = {
  road: { grip: 1, drag: 0, speedFactor: 1 },
  grass: { grip: 0.8, drag: 5, speedFactor: 0.6 },
  /** Fluffy carpet next to a play mat: slows you down. */
  carpet: { grip: 0.9, drag: 5, speedFactor: 0.6 },
  /** Bath mat: even slower. */
  mat: { grip: 0.9, drag: 7, speedFactor: 0.5 },
  /** Bare floor next to the taped track: almost as fast, a bit slippery. */
  tiles: { grip: 0.75, drag: 1.5, speedFactor: 0.85 },
  wood: { grip: 0.85, drag: 1.5, speedFactor: 0.85 },
  /** Milk, soap, coffee: nearly no grip at all. */
  slick: { grip: 0.15, drag: 0, speedFactor: 1 },
  /** A heap of flour: sticky and slow. */
  flour: { grip: 0.7, drag: 14, speedFactor: 0.4 },
  /** Forest path: bumpy and a little slower than the road. */
  dirt: { grip: 0.8, drag: 2, speedFactor: 0.8 },
  /** Loose sand beside the track in the sandpit: the wheels dig in. */
  sand: { grip: 0.8, drag: 6.5, speedFactor: 0.55 },
};

export const ROAD: Surface = SURFACES.road;
export const GRASS: Surface = SURFACES.grass;

/** Global knobs for the debug panel. */
export const physicsTuning = {
  accelScale: 1,
  speedScale: 1,
  turnScale: 1,
  gripScale: 1,
  /** How much lost sideways speed is turned into forward speed (keeps drifts fun, not punishing). */
  driftConserve: 0.55,
  /** Grip multiplier while the handbrake (gas and brake together) is held. */
  handbrakeGrip: 0.3,
  /** How hard the handbrake slows the car (m/s²). */
  handbrakeDecel: 14,
  /** The foot brake on a road with full grip (m/s²); less on slippery ground. Coasting resistance comes on top. */
  brakeDecel: 16,
  reverseAccel: 9,
  reverseMax: 9,
  /** Off the gas: tyres and engine braking (m/s²), the same at any speed. */
  rolling: 4,
  /**
   * Off the gas: air resistance (m/s² per (m/s)²), so a fast car loses speed much quicker
   * than a slow one. Never applies on the gas: top speed is `maxSpeed` alone.
   */
  airDrag: 0.005,
  /**
   * Speed (m/s) from which steering turns the car at its full rate. Below it the
   * turn rate grows in step with the speed, so a standing car cannot rotate.
   */
  fullTurnSpeed: 4.5,
  /**
   * The same for reversing. Higher than reverseMax, so the car always backs up
   * along an arc (radius = this / turnRate, about a car length) instead of spinning on the spot.
   */
  reverseFullTurnSpeed: 14,
  /** Least grip while reversing: the tyres roll, the handbrake is not what moves the car. */
  reverseGrip: 10,
  /** How hard a speed limit brakes (m/s²): much harder than any driver could. */
  limitDecel: 30,
  /** How fast spin from a knock dies off (1/s). */
  spinDamp: 5,
};

/**
 * How much a car is backing up, 0..1, from its forward speed and its total speed:
 * 1 when it rolls straight back, 0 in any drift that is still mostly sideways.
 * With gas it is on its way forwards (U-turn, bounce off a wall) and never counts.
 */
function reversing(vf: number, speed: number, input: Input): number {
  if (input.throttle || vf >= 0) return 0;
  return Math.max(0, Math.min(1, (-vf / speed - 0.7) / 0.2));
}

/**
 * Advances one car by dt. The heading changes through `input.steer` (only while
 * the car moves) and knock spin. Backing up, the same steering swings the nose the
 * other way, as on a real car: the tail goes where the wheels point.
 * Velocity is split into a forward and a sideways part; the sideways part
 * dies off slowly (low grip = long drifts), so the car always slides in the
 * direction it was already travelling while it swings towards its heading.
 * Above `limit` (m/s, pit lane) the car is braked, whatever the driver does.
 */
export function stepCar(
  car: CarState,
  input: Input,
  p: CarParams,
  surf: Surface,
  dt: number,
  speedMul = 1,
  limit = Infinity,
): void {
  const T = physicsTuning;
  const speed = dhypot(car.vx, car.vy);

  // 1. Orientation: steering, plus whatever spin a knock left behind.
  const back = reversing(car.vx * dcos(car.heading) + car.vy * dsin(car.heading), speed, input);
  const turnFactor =
    (1 - back) * Math.min(1, speed / T.fullTurnSpeed) - back * Math.min(1, speed / T.reverseFullTurnSpeed);
  car.heading = wrapAngle(car.heading + (input.steer * p.turnRate * T.turnScale * turnFactor + car.spin) * dt);
  car.spin *= dexp(-T.spinDamp * dt);
  if (Math.abs(car.spin) < 1e-3) car.spin = 0;

  const fx = dcos(car.heading);
  const fy = dsin(car.heading);
  const lx = -fy;
  const ly = fx;
  let vf = car.vx * fx + car.vy * fy;
  const vl = car.vx * lx + car.vy * ly;

  const maxSpeed = p.maxSpeed * T.speedScale * surf.speedFactor * speedMul;
  /** What the engine pulls up to. */
  const reach = Math.min(maxSpeed, limit);

  // 2. Throttle, foot brake, handbrake, reverse.
  const handbrake = input.brake && input.throttle;
  const coasting = !input.throttle && !(input.brake && vf <= 0.5);
  if (input.brake) {
    if (vf > 0.5) vf = Math.max(0, vf - (handbrake ? T.handbrakeDecel : T.brakeDecel * surf.grip) * dt);
    else if (!input.throttle) vf = Math.max(-T.reverseMax, vf - T.reverseAccel * dt);
  }
  if (input.throttle && !(input.brake && vf > 0.5)) {
    if (vf < reach) {
      const headroom = 1 - Math.max(0, vf) / reach;
      vf += p.accel * T.accelScale * dt * (0.35 + 0.65 * headroom);
    }
  } else if (handbrake) {
    // Gas + handbrake: power-slide, keep some push.
    vf += p.accel * T.accelScale * dt * 0.3;
  }

  // 3. Coasting (also under the foot brake) and surface drag.
  const resist = (coasting ? T.rolling + T.airDrag * vf * vf : 0) + surf.drag;
  if (resist > 0) {
    const d = Math.min(Math.abs(vf), resist * dt);
    vf -= Math.sign(vf) * d;
  }

  // 4. Soft speed cap (lets collisions and boosts overshoot briefly).
  if (vf > maxSpeed) vf = maxSpeed + (vf - maxSpeed) * dexp(-3 * dt);

  // 5. Sideways grip: the drift.
  const sliding = p.grip * (handbrake ? T.handbrakeGrip : 1);
  const g = (sliding + back * Math.max(0, T.reverseGrip - sliding)) * T.gripScale * surf.grip;
  const newVl = vl * dexp(-g * dt);
  const lost = Math.abs(vl) - Math.abs(newVl);
  if (vf > 1) vf += lost * T.driftConserve;

  car.vx = fx * vf + lx * newVl;
  car.vy = fy * vf + ly * newVl;

  // 6. Speed limit: takes speed off in the direction of travel, sideways slides included.
  const now = dhypot(car.vx, car.vy);
  if (now > limit) {
    const k = Math.max(limit, speed - T.limitDecel * dt) / now;
    if (k < 1) {
      car.vx *= k;
      car.vy *= k;
    }
  }

  // 7. Integrate.
  car.x += car.vx * dt;
  car.y += car.vy * dt;
}

/** Sideways speed relative to the car's heading (how hard it is drifting). */
export function slipSpeed(car: CarState): number {
  return -car.vx * dsin(car.heading) + car.vy * dcos(car.heading);
}
