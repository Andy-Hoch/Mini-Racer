import * as THREE from "three";
import { angleDiff, clamp, gridSlots, lerp, type Racer, type Track } from "@mini-racer/sim";
import type { Shot } from "../tv/director";
import { ceilingAt, ChaseCamera, type CeilingPoint, type ChaseTarget } from "./chaseCamera";

/** Closer than this to a roof the helicopter sees nothing: along behind the car instead. */
const ROOF_REACH = 14;
/** Once under a roof, stay behind the car for this long at least (seconds). */
const ROOF_HOLD = 1.5;
/** Cars farther than this from the first one are left out of a shot of the field. */
const FIELD = 45;

/** A car between two ticks. */
export interface Pose extends ChaseTarget {
  id: number;
  nearest: number;
}

export function poseOf(r: Racer, alpha: number): Pose {
  const { prev: p, state: s } = r;
  return { id: r.id, nearest: r.nearest, x: lerp(p.x, s.x, alpha), y: lerp(p.y, s.y, alpha), heading: p.heading + angleDiff(s.heading, p.heading) * alpha, vx: s.vx, vy: s.vy };
}

/** All cameras of the TV mode: behind the car, helicopter, at the line, ahead of the winner. */
export class TvCamera {
  readonly chase = new ChaseCamera();
  private free = new THREE.PerspectiveCamera(45, 16 / 9, 0.8, 900);
  ceilings: readonly CeilingPoint[] = [];
  /** What the picture is about. */
  focus = { x: 0, y: 0 };

  private shotId = -1;
  private yaw = 0;
  private side = 1;
  private distance = 40;
  private fov = 45;
  private look = { x: 0, y: 0 };
  private chasing = true;
  private roofed = 0;

  constructor(private track: Track) {}

  get camera(): THREE.PerspectiveCamera {
    return this.chasing ? this.chase.camera : this.free;
  }

  /** Centre of the shadows. */
  get target(): { x: number; y: number } {
    return this.chasing ? this.chase.target : this.look;
  }

  resize(w: number, h: number): void {
    this.chase.resize(w, h);
    this.free.aspect = w / h;
    this.free.updateProjectionMatrix();
  }

  /** Moves the picture to the left, to make room for the results on the right. */
  makeRoom(): void {
    const { aspect, view } = this.free;
    if (!view?.enabled) this.free.setViewOffset(aspect, 1, 0.24 * aspect, 0, aspect, 1);
  }

  update(shot: Shot, cars: Pose[], dt: number): void {
    const cut = shot.id !== this.shotId;
    this.shotId = shot.id;
    const first = cars[shot.cars[0]] ?? cars[0];
    this.focus = { x: first.x, y: first.y };

    const air = shot.kind === "field" || ((shot.kind === "duel" || shot.kind === "solo") && shot.angle === "air");
    let chasing = (shot.kind === "duel" || shot.kind === "solo") && shot.angle === "chase";
    if (air) {
      this.roofed = this.ceilings.some((c) => Math.hypot(c.x - first.x, c.y - first.y) < ROOF_REACH) ? ROOF_HOLD : Math.max(0, this.roofed - dt);
      if (cut && this.roofed < ROOF_HOLD) this.roofed = 0;
      chasing = this.roofed > 0;
    }
    if (chasing) {
      if (cut || !this.chasing) this.chase.cut();
      this.chase.ceilings = this.ceilings;
      this.chase.zoom = shot.kind === "duel" ? 1.15 : 1;
      this.chase.update(first, dt);
      this.chasing = true;
      return;
    }
    const fresh = cut || this.chasing;
    this.chasing = false;
    if (air) this.fly(shot, cars, first, fresh, dt);
    else if (shot.kind === "grid") this.grid(shot, cars.length);
    else if (shot.kind === "winner") this.orbit(shot, first, fresh, dt);
    else this.line(shot, cars, fresh, dt);
  }

  /** From above and to the side, everybody in the picture. */
  private fly(shot: Shot, cars: Pose[], first: Pose, fresh: boolean, dt: number): void {
    const group = shot.cars.map((id) => cars[id]).filter((c) => c && Math.hypot(c.x - first.x, c.y - first.y) < FIELD);
    const xs = group.map((c) => c.x);
    const ys = group.map((c) => c.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const spread = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const t = this.track;
    const course = Math.atan2(t.ty[first.nearest], t.tx[first.nearest]);
    if (fresh) {
      this.side = shot.id % 2 ? 1 : -1;
      this.yaw = course + this.side * 0.7;
    }
    this.yaw += angleDiff(course + this.side * 0.7, this.yaw) * (1 - Math.exp(-0.9 * dt));
    const goal = clamp(20 + spread * 1.05, 22, 75);
    this.distance = fresh ? goal : this.distance + (goal - this.distance) * (1 - Math.exp(-1.6 * dt));
    const k = fresh ? 1 : 1 - Math.exp(-7 * dt);
    this.look = { x: lerp(this.look.x, cx, k), y: lerp(this.look.y, cy, k) };
    // The smoothed picture trails behind fast cars; look where they are going.
    const lead = fresh ? 0 : 1 / 7;
    this.aim(
      this.look.x + first.vx * lead - Math.cos(this.yaw) * this.distance,
      this.look.y + first.vy * lead - Math.sin(this.yaw) * this.distance,
      this.distance * 0.62,
      { x: this.look.x + first.vx * lead, y: this.look.y + first.vy * lead },
      0.8,
      45,
    );
  }

  /** Slowly towards the cars waiting for the start. */
  private grid(shot: Shot, count: number): void {
    const slots = gridSlots(this.track, Math.max(1, count));
    const [pole] = slots;
    const last = slots[slots.length - 1];
    const u = THREE.MathUtils.smoothstep(shot.age, 0, 6);
    const ahead = lerp(17, 10, u);
    const aside = lerp(-2, 3, u);
    this.look = { x: (pole.x * 2 + last.x) / 3, y: (pole.y * 2 + last.y) / 3 };
    this.aim(pole.x + pole.tx * ahead - pole.nx * aside, pole.y + pole.ty * ahead - pole.ny * aside, lerp(6.5, 3.2, u), this.look, 0.6, 45);
  }

  /** Behind the finish line, looking at who comes in, close up like a sports camera. */
  private line(shot: Shot, cars: Pose[], fresh: boolean, dt: number): void {
    const t = this.track;
    const i = t.gates[0].sample;
    const c = cars[shot.cars[0]];
    const k = fresh ? 1 : 1 - Math.exp(-9 * dt);
    this.look = { x: lerp(this.look.x, c.x, k), y: lerp(this.look.y, c.y, k) };
    const off = Math.min(t.hw[i] * 0.55, 5);
    const x = t.xs[i] + t.tx[i] * 15 + t.nx[i] * off;
    const y = t.ys[i] + t.ty[i] * 15 + t.ny[i] * off;
    const d = Math.hypot(this.look.x - x, this.look.y - y);
    const fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(7 / Math.max(1, d))), 16, 55);
    this.fov = fresh ? fov : this.fov + (fov - this.fov) * (1 - Math.exp(-5 * dt));
    this.aim(x, y, 4.6, this.look, 0.8, this.fov);
  }

  /** Drives ahead of the winner and swings from side to side: up there is always road, beside it fences and walls. */
  private orbit(shot: Shot, c: Pose, fresh: boolean, dt: number): void {
    const k = fresh ? 1 : 1 - Math.exp(-14 * dt);
    this.look = { x: lerp(this.look.x, c.x, k), y: lerp(this.look.y, c.y, k) };
    this.yaw = fresh ? c.heading : this.yaw + angleDiff(c.heading, this.yaw) * (1 - Math.exp(-3 * dt));
    const a = this.yaw + 0.6 * Math.cos(shot.age * 0.6);
    this.aim(this.look.x + Math.cos(a) * 9.5, this.look.y + Math.sin(a) * 9.5, 3.2, this.look, 0.9, 45);
  }

  private aim(x: number, y: number, height: number, look: { x: number; y: number }, lookHeight: number, fov: number): void {
    this.free.position.set(x, Math.max(2, Math.min(height, ceilingAt(this.ceilings, x, y))), -y);
    this.free.lookAt(look.x, lookHeight, -look.y);
    if (Math.abs(this.free.fov - fov) > 0.01) {
      this.free.fov = fov;
      this.free.updateProjectionMatrix();
    }
  }
}
