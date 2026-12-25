import { clamp, slipSpeed, type CarState } from "@mini-racer/sim";

/** Knobs for the look only (debug panel, key G). Nothing in here reaches the simulation. */
export const swayTuning = {
  /** Lean in a fast corner, degrees. */
  lean: 12,
  /** The body never tips further than this, degrees. */
  limit: 17,
  /** Swings per second. */
  frequency: 1.5,
  /** 1 = settles without swinging, smaller = keeps bouncing longer. */
  damping: 0.25,
};

/** `calm`: the player asked for less motion (prefers-reduced-motion). */
export const swayMode = { calm: false };

/** Speed (m/s) from which steering tips the body all the way. */
const FULL_SPEED = 16;
/**
 * Sliding tips the body only this much of the way, from this sideways speed (m/s) on.
 * Any more and the long slide after a corner would swallow the bounce.
 */
const SLIDE_SHARE = 0.1;
const FULL_SLIDE = 14;
/** Steering reaches the body this quickly (1/s): tapping left and right on a straight cancels out. */
const STEER_RATE = 14;
const RAD = Math.PI / 180;

/** The body of a car on soft springs: tips out of the corner and bounces back. Pure decoration. */
export class BodySway {
  /** Radians, positive = tips to the right (the car's rotation around its long axis). */
  angle = 0;
  private rate = 0;
  private steer = 0;

  update(car: CarState, steer: number, dt: number): void {
    if (dt <= 0) return;
    const T = swayTuning;
    const { calm } = swayMode;
    const speed = Math.min(1, Math.hypot(car.vx, car.vy) / FULL_SPEED);
    const slide = clamp(-slipSpeed(car) / FULL_SLIDE, -1, 1) * SLIDE_SHARE;
    const lean = T.lean * RAD * (calm ? 0.5 : 1);
    const limit = T.limit * RAD;
    const w = 2 * Math.PI * T.frequency;
    const damping = calm ? 1 : T.damping;
    // Small steps keep the swing independent of the frame rate.
    const steps = Math.max(1, Math.round(dt * 240));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.steer += (steer - this.steer) * (1 - Math.exp(-STEER_RATE * h));
      const goal = clamp(this.steer * speed + slide, -1, 1) * lean;
      this.rate += (w * w * (goal - this.angle) - 2 * damping * w * this.rate) * h;
      this.angle += this.rate * h;
      if (Math.abs(this.angle) > limit) {
        this.angle = Math.sign(this.angle) * limit;
        this.rate = 0;
      }
    }
  }
}
