import { datan2, dcos, dexp, dhypot, dsin } from "./dmath";
import { boxCircleContact, collideCircle, collisionTuning, resolveContact, type BoxBody, type SpatialGrid, type StaticCircle, type WallSegment } from "./collision";
import { closestOnSegment } from "./math";
import { PROP_SHAPES, type PropKind } from "./props";
import type { PlacedProp, Track } from "./track";
import type { Walk } from "./walk";

/**
 * How a loose object behaves when a car (or another object) hits it.
 * Masses are relative to the cars (about 1 to 2). Friction is how fast it
 * slows down on the floor (m/s²).
 */
export interface PropDynamics {
  mass: number;
  friction: number;
  /** How bouncy it is against walls and other things. */
  bounce: number;
  /** How fast its own spinning dies off (1/s). */
  spinDamp: number;
  /** "ball" rolls any way; "log" rolls across its long axis and slides badly along it. */
  rolls?: "ball" | "log";
  /** Closing speed (m/s) that knocks it over. */
  tipSpeed?: number;
  /** Friction once it lies on its side (a tipped mug or bottle rolls). */
  tippedFriction?: number;
  /** Alive: walks around by itself (see walk.ts). */
  walks?: Walk;
}

export const PROP_DYNAMICS: Partial<Record<PropKind, PropDynamics>> = {
  marble: { mass: 0.08, friction: 2.2, bounce: 0.75, spinDamp: 1, rolls: "ball" },
  ornament: { mass: 0.12, friction: 3, bounce: 0.55, spinDamp: 1, rolls: "ball" },
  block: { mass: 0.9, friction: 14, bounce: 0.3, spinDamp: 4, tipSpeed: 9, tippedFriction: 16 },
  lego: { mass: 0.25, friction: 10, bounce: 0.3, spinDamp: 3 },
  toyCar: { mass: 0.4, friction: 4, bounce: 0.4, spinDamp: 2.5 },
  eraser: { mass: 0.2, friction: 12, bounce: 0.55, spinDamp: 3 },
  spoon: { mass: 0.2, friction: 7, bounce: 0.35, spinDamp: 2 },
  pencil: { mass: 0.15, friction: 9, bounce: 0.4, spinDamp: 2, rolls: "log" },
  tapeRoll: { mass: 0.3, friction: 8, bounce: 0.45, spinDamp: 2 },
  duck: { mass: 0.2, friction: 3, bounce: 0.5, spinDamp: 1.5 },
  soap: { mass: 0.3, friction: 0.9, bounce: 0.4, spinDamp: 0.8 },
  shampoo: { mass: 0.5, friction: 9, bounce: 0.35, spinDamp: 3, tipSpeed: 6, tippedFriction: 3 },
  mug: { mass: 1.2, friction: 12, bounce: 0.3, spinDamp: 3, tipSpeed: 10, tippedFriction: 4 },
  mugTipped: { mass: 0.8, friction: 4, bounce: 0.3, spinDamp: 2.5 },
  catBowl: { mass: 1.4, friction: 12, bounce: 0.3, spinDamp: 3 },
  nutcracker: { mass: 0.6, friction: 10, bounce: 0.3, spinDamp: 3, tipSpeed: 6, tippedFriction: 8 },
  present: { mass: 1.6, friction: 16, bounce: 0.25, spinDamp: 4 },
  sandMould: { mass: 0.15, friction: 8, bounce: 0.45, spinDamp: 2 },
  bucket: { mass: 0.5, friction: 9, bounce: 0.35, spinDamp: 2.5, tipSpeed: 6, tippedFriction: 4 },
  hen: { mass: 0.4, friction: 7, bounce: 0.5, spinDamp: 1.5, walks: { speed: [1, 5], rest: 0.3, range: 25, mood: [1, 2.5] } },
  hayBale: { mass: 2, friction: 9, bounce: 0.25, spinDamp: 4, rolls: "log" },
  milkCan: { mass: 0.7, friction: 11, bounce: 0.35, spinDamp: 3, tipSpeed: 6, tippedFriction: 3 },
  pumpkin: { mass: 0.5, friction: 4.5, bounce: 0.35, spinDamp: 1.5, rolls: "ball" },
  tires: { mass: 2.5, friction: 18, bounce: 0.35, spinDamp: 4 },
};

/** Never faster than this, however hard the hit. */
const MAX_SPEED = 30;

/** A loose object during a race. */
export interface DynProp {
  /** Index into `track.props`. */
  index: number;
  kind: PropKind;
  spec: PropDynamics;
  x: number;
  y: number;
  yaw: number;
  vx: number;
  vy: number;
  spin: number;
  mass: number;
  inertia: number;
  /** Bounding radius around (x, y). */
  radius: number;
  /** Collision circles in the object's own frame (already scaled). */
  shape: [number, number, number][];
  /** Previous tick, for render interpolation. */
  prev: { x: number; y: number; yaw: number };
  tipped: boolean;
  /** World direction it fell towards (radians), set when tipped. */
  tipDir: number;
  /** Distance travelled (rolling balls turn by this in the client). */
  rolled: number;
  asleep: boolean;
}

export function isDynamic(p: Pick<PlacedProp, "kind" | "reachable" | "solid">): boolean {
  return p.reachable && p.solid && PROP_DYNAMICS[p.kind] !== undefined;
}

/** Fresh loose objects for a new race, all where the track puts them. */
export function createDynProps(t: Track): DynProp[] {
  const out: DynProp[] = [];
  t.props.forEach((p, index) => {
    if (!p.dynamic) return;
    const spec = PROP_DYNAMICS[p.kind]!;
    const shape = PROP_SHAPES[p.kind].map(([x, y, r]) => [x * p.scale, y * p.scale, r * p.scale] as [number, number, number]);
    const radius = Math.max(...shape.map(([x, y, r]) => dhypot(x, y) + r));
    // Inertia of a disc covering the shape: enough for a convincing spin.
    const inertia = 0.5 * spec.mass * radius * radius;
    out.push({
      index,
      kind: p.kind,
      spec,
      x: p.x,
      y: p.y,
      yaw: p.yaw,
      vx: 0,
      vy: 0,
      spin: 0,
      mass: spec.mass,
      inertia,
      radius,
      shape,
      prev: { x: p.x, y: p.y, yaw: p.yaw },
      tipped: false,
      tipDir: 0,
      rolled: 0,
      asleep: true,
    });
  });
  return out;
}

/** The object's collision circles in world space. */
export function dynCircles(d: DynProp): StaticCircle[] {
  const c = dcos(d.yaw);
  const s = dsin(d.yaw);
  return d.shape.map(([lx, ly, r]) => ({ x: d.x + lx * c - ly * s, y: d.y + lx * s + ly * c, r }));
}

function maybeTip(d: DynProp, impact: number, nx: number, ny: number): void {
  if (d.tipped || !d.spec.tipSpeed || impact < d.spec.tipSpeed) return;
  d.tipped = true;
  // It falls the way it is pushed: n points from the pusher to the object.
  d.tipDir = datan2(ny, nx);
}

/** Moves one object for a tick: sliding friction, rolling, spin. */
export function stepDynProp(d: DynProp, dt: number): void {
  d.prev.x = d.x;
  d.prev.y = d.y;
  d.prev.yaw = d.yaw;
  if (d.asleep) return;
  const spec = d.spec;
  const fr = d.tipped && spec.tippedFriction !== undefined ? spec.tippedFriction : spec.friction;
  let speed = dhypot(d.vx, d.vy);
  if (speed > MAX_SPEED) {
    d.vx *= MAX_SPEED / speed;
    d.vy *= MAX_SPEED / speed;
    speed = MAX_SPEED;
  }
  if (spec.rolls === "log" && !d.tipped) {
    // Rolls easily across its axis, slides badly along it.
    const ax = dcos(d.yaw);
    const ay = dsin(d.yaw);
    let along = d.vx * ax + d.vy * ay;
    let across = -d.vx * ay + d.vy * ax;
    along -= Math.sign(along) * Math.min(Math.abs(along), fr * 1.6 * dt);
    across -= Math.sign(across) * Math.min(Math.abs(across), fr * 0.25 * dt);
    d.vx = ax * along - ay * across;
    d.vy = ay * along + ax * across;
  } else if (speed > 0) {
    const k = Math.max(0, speed - fr * dt) / speed;
    d.vx *= k;
    d.vy *= k;
  }
  d.spin *= dexp(-spec.spinDamp * dt);
  d.x += d.vx * dt;
  d.y += d.vy * dt;
  d.yaw += d.spin * dt;
  d.rolled += dhypot(d.vx, d.vy) * dt;
  if (dhypot(d.vx, d.vy) < 0.05 && Math.abs(d.spin) < 0.05) {
    d.vx = 0;
    d.vy = 0;
    d.spin = 0;
    d.asleep = true;
  }
}

/** A car against a loose object: both get pushed by mass. Returns the impact speed. */
export function collideCarProp(car: BoxBody, d: DynProp): number {
  const R = car.radius + d.radius;
  const dx = car.x - d.x;
  const dy = car.y - d.y;
  if (dx * dx + dy * dy >= R * R) return 0;
  let impact = 0;
  for (const c of dynCircles(d)) {
    const k = boxCircleContact(car, c.x, c.y, c.r);
    if (!k) continue;
    d.asleep = false;
    const hit = resolveContact(car, d, k.nx, k.ny, k.pen, k.px, k.py, d.spec.bounce, collisionTuning.spinGain, 1);
    // The normal points from the object to the car; it falls away from the car.
    maybeTip(d, hit, -k.nx, -k.ny);
    impact = Math.max(impact, hit);
  }
  return impact;
}

function circleVsCircle(ax: number, ay: number, ar: number, bx: number, by: number, br: number) {
  const dx = ax - bx;
  const dy = ay - by;
  const R = ar + br;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return null;
  const d = Math.sqrt(d2);
  const nx = d > 1e-6 ? dx / d : 1;
  const ny = d > 1e-6 ? dy / d : 0;
  // Contact on the surface of b, towards a.
  return { nx, ny, pen: R - d, px: bx + nx * br, py: by + ny * br };
}

/** Lighter things (marbles, pencils, spoons) slip away under a car instead of blocking it. */
const PINNED_MIN_MASS = 0.25;

/**
 * A sturdy object pressed against a barrier cannot give way any further: the
 * car stops at it as at a wall instead of driving through it.
 */
export function collideCarPinned(car: BoxBody, d: DynProp): number {
  if (d.mass < PINNED_MIN_MASS || dhypot(car.x - d.x, car.y - d.y) >= car.radius + d.radius) return 0;
  let impact = 0;
  for (const c of dynCircles(d)) impact = Math.max(impact, collideCircle(car, c));
  return impact;
}

/** A loose object against barriers and fixed props (from the track's grid). True if it touches one. */
export function collideDynStatic(grid: SpatialGrid, d: DynProp): boolean {
  if (d.asleep) return false;
  let touching = false;
  const near = grid.query(d.x, d.y, d.radius + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (const c of dynCircles(d)) {
      for (const s of near.circles) {
        const k = circleVsCircle(c.x, c.y, c.r, s.x, s.y, s.r);
        if (!k) continue;
        touching = true;
        resolveContact(d, null, k.nx, k.ny, k.pen, k.px, k.py, d.spec.bounce, 1);
      }
      for (const w of near.walls) {
        const k = circleVsWall(c, w);
        if (!k) continue;
        touching = true;
        resolveContact(d, null, k.nx, k.ny, k.pen, k.px, k.py, d.spec.bounce, 1);
      }
    }
  }
  return touching;
}

function circleVsWall(c: StaticCircle, w: WallSegment) {
  const p = closestOnSegment(c.x, c.y, w.ax, w.ay, w.bx, w.by);
  const dx = c.x - p.x;
  const dy = c.y - p.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= c.r * c.r) return null;
  const d = Math.sqrt(d2);
  let nx: number;
  let ny: number;
  if (d > 1e-6) {
    nx = dx / d;
    ny = dy / d;
  } else {
    const lx = w.bx - w.ax;
    const ly = w.by - w.ay;
    const l = dhypot(lx, ly) || 1;
    nx = -ly / l;
    ny = lx / l;
  }
  return { nx, ny, pen: c.r - d, px: p.x, py: p.y };
}

/** Two loose objects bumping into each other (a marble hitting a block). */
export function collideDynPair(a: DynProp, b: DynProp): void {
  if (a.asleep && b.asleep) return;
  const R = a.radius + b.radius;
  if (Math.abs(a.x - b.x) > R || Math.abs(a.y - b.y) > R) return;
  for (const ca of dynCircles(a)) {
    for (const cb of dynCircles(b)) {
      const k = circleVsCircle(ca.x, ca.y, ca.r, cb.x, cb.y, cb.r);
      if (!k) continue;
      a.asleep = false;
      b.asleep = false;
      const hit = resolveContact(a, b, k.nx, k.ny, k.pen, k.px, k.py, Math.min(a.spec.bounce, b.spec.bounce), 1, 1);
      maybeTip(a, hit, k.nx, k.ny);
      maybeTip(b, hit, -k.nx, -k.ny);
    }
  }
}
