import * as THREE from "three";
import { angleDiff, clamp, lerp, wrapAngle } from "@mini-racer/sim";

/** What the camera needs to know about the car it follows (interpolated pose, sim coordinates). */
export interface ChaseTarget {
  x: number;
  y: number;
  heading: number;
  vx: number;
  vy: number;
}

/** A point under a roof: the camera has to stay below `height` there. */
export interface CeilingPoint {
  x: number;
  y: number;
  height: number;
}

/** How quickly the view swings round behind the car (1/s) and its top speed (rad/s). */
const SWING = 6.5;
const MAX_SWING = 2.6;
/** Room between camera and roof, and how the limit eases off with distance to the roof. */
const ROOF_GAP = 1;
const ROOF_SLOPE = 0.3;
const ROOF_NEAR = 4;
/** Farther than this in one frame the car was put somewhere else: cut instead of swooping there. */
const TELEPORT = 6;

/**
 * Direction the camera wants to look in. Between nose and direction of travel
 * while drifting, so you see where the car points *and* where it slides.
 * Standing still, reversing or sliding backwards, only the nose counts; the
 * transitions are gradual, so spinning round never makes the target jump.
 */
export function chaseHeading(heading: number, vx: number, vy: number): number {
  const speed = Math.hypot(vx, vy);
  if (speed < 0.01) return heading;
  const slip = angleDiff(Math.atan2(vy, vx), heading);
  const moving = THREE.MathUtils.smoothstep(speed, 3, 12);
  const forwards = Math.cos(slip / 2) ** 2;
  return wrapAngle(heading + slip * 0.6 * moving * forwards);
}

/** Highest the camera may be at (x, y); Infinity in the open. */
export function ceilingAt(points: readonly CeilingPoint[], x: number, y: number): number {
  let best = Infinity;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    best = Math.min(best, p.height - ROOF_GAP + Math.max(0, d - ROOF_NEAR) * ROOF_SLOPE);
  }
  return best;
}

/** Follows the car from behind and above; the world turns around it. */
export class ChaseCamera {
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.8, 900);
  /** Distance multiplier. */
  zoom = 1;
  /** No shaking on impacts (prefers-reduced-motion). */
  calm = false;
  /** Low roofs on this track (see render/ceilings). */
  ceilings: readonly CeilingPoint[] = [];

  private yaw = 0;
  private yawRate = 0;
  private distance = 13;
  private height = 8;
  private lift = 0;
  private shake = 0;
  private shakeTime = 0;
  private last = { x: 0, y: 0 };
  private fresh = true;
  private portrait = 0;

  /** Next update jumps straight behind the car. */
  cut(): void {
    this.fresh = true;
  }

  bump(strength: number): void {
    if (!this.calm) this.shake = Math.min(1, this.shake + strength);
  }

  /** Viewing direction in sim radians. */
  get heading(): number {
    return this.yaw;
  }

  update(t: ChaseTarget, dt: number): void {
    const speed = Math.hypot(t.vx, t.vy);
    const jump = Math.hypot(t.x - this.last.x, t.y - this.last.y);
    if (jump > Math.max(TELEPORT, speed * dt * 3)) this.fresh = true;
    this.last.x = t.x;
    this.last.y = t.y;
    const fresh = this.fresh;
    this.fresh = false;

    const goal = chaseHeading(t.heading, t.vx, t.vy);
    if (fresh) {
      this.yaw = goal;
      this.yawRate = 0;
      this.shake = 0;
    } else {
      // Critically damped spring: no overshoot, no jerk. Small steps keep it independent of the frame rate.
      const steps = Math.max(1, Math.ceil(dt * 120));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const pull = SWING * SWING * angleDiff(goal, this.yaw) - 2 * SWING * this.yawRate;
        this.yawRate = clamp(this.yawRate + pull * h, -MAX_SWING, MAX_SWING);
        this.yaw = wrapAngle(this.yaw + this.yawRate * h);
      }
    }

    const dirX = Math.cos(this.yaw);
    const dirY = Math.sin(this.yaw);
    const ease = (rate: number) => (fresh ? 1 : 1 - Math.exp(-rate * dt));

    // Reversing: a bit higher and farther away, so you see what is behind the car.
    const back = -(t.vx * Math.cos(t.heading) + t.vy * Math.sin(t.heading));
    this.lift += (THREE.MathUtils.smoothstep(back, 1, 5) - this.lift) * ease(2);

    const goalDist = (12.5 + Math.min(speed, 55) * 0.06 + this.lift * 4) * this.zoom * lerp(1, 1.3, this.portrait);
    this.distance += (goalDist - this.distance) * ease(1.5);
    const camX = t.x - dirX * this.distance;
    const camY = t.y - dirY * this.distance;

    // Duck under tables and tunnels in good time, come back up slowly.
    const open = this.distance * lerp(0.62, 0.72, this.portrait) + this.lift * 3;
    const goalHeight = Math.max(2.2, Math.min(open, ceilingAt(this.ceilings, camX, camY)));
    this.height += (goalHeight - this.height) * ease(goalHeight < this.height ? 10 : 2);

    let wobble = 0;
    if (this.shake > 0.001) {
      // A short damped nod instead of random jitter: readable close to the ground.
      this.shakeTime += dt;
      wobble = Math.sin(this.shakeTime * 38) * this.shake * 0.22;
      this.shake *= Math.exp(-7 * dt);
    }

    const ahead = (9 + Math.min(speed, 55) * 0.14) * (1 - this.lift);
    this.camera.position.set(camX, this.height + wobble, -camY);
    this.camera.lookAt(t.x + dirX * ahead, 1, -(t.y + dirY * ahead));
  }

  /** Centre of what is in view: the shadows are drawn around it. */
  get target(): { x: number; y: number } {
    const reach = 38;
    return { x: this.last.x + Math.cos(this.yaw) * reach, y: this.last.y + Math.sin(this.yaw) * reach };
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    // 0 on landscape screens, 1 on a phone held upright.
    this.portrait = 1 - THREE.MathUtils.smoothstep(this.camera.aspect, 0.6, 1.3);
    this.camera.fov = lerp(55, 66, this.portrait);
    this.camera.updateProjectionMatrix();
  }
}
