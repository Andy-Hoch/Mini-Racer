import { dcos, dhypot, dsin } from "./dmath";

export interface StaticCircle {
  x: number;
  y: number;
  r: number;
}

export interface WallSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/** Anything that moves and collides: position, velocity, mass and a bounding circle. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Bounding circle, only used to find nearby things quickly. */
  radius: number;
  mass: number;
}

/**
 * A body that collides as a rotated box (a car seen from above). The box is
 * `halfL` long and `halfW` wide around a centre `offX` ahead of (x, y), along
 * `heading`. `spin` is extra turning speed from knocks (rad/s).
 */
export interface BoxBody extends Body {
  heading: number;
  spin: number;
  halfL: number;
  halfW: number;
  offX: number;
  /** Rotational inertia around (x, y). */
  inertia: number;
}

export interface CollisionTuning {
  /** Restitution against walls and props (1 = perfect bounce). */
  bounce: number;
  /** Restitution between cars. */
  carBounce: number;
  /** Fraction of tangential speed lost when scraping along something. */
  scrape: number;
  /** How much of a knock's turning effect a car really gets (0 = never turns). */
  spinGain: number;
}

export const collisionTuning: CollisionTuning = {
  bounce: 0.6,
  carBounce: 0.75,
  scrape: 0.08,
  spinGain: 0.2,
};

/** Bounding radius and inertia for a box body of mass m. */
export function boxShape(halfL: number, halfW: number, offX: number, mass: number): { radius: number; inertia: number } {
  return {
    radius: dhypot(halfL + Math.abs(offX), halfW),
    // Box inertia about its centre, moved to (x, y) by the parallel axis rule.
    inertia: (mass * (4 * halfL * halfL + 4 * halfW * halfW)) / 12 + mass * offX * offX,
  };
}

interface Frame {
  cx: number;
  cy: number;
  fx: number;
  fy: number;
  lx: number;
  ly: number;
}

function frame(b: BoxBody): Frame {
  const fx = dcos(b.heading);
  const fy = dsin(b.heading);
  return { cx: b.x + fx * b.offX, cy: b.y + fy * b.offX, fx, fy, lx: -fy, ly: fx };
}

/** The four corners of a box body, in world space. */
export function boxCorners(b: BoxBody): { x: number; y: number }[] {
  const f = frame(b);
  const out: { x: number; y: number }[] = [];
  for (const [a, c] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    out.push({
      x: f.cx + f.fx * a * b.halfL + f.lx * c * b.halfW,
      y: f.cy + f.fy * a * b.halfL + f.ly * c * b.halfW,
    });
  }
  return out;
}

/**
 * Contact point of a box pressing along -n: the deepest corner, or the middle
 * of a flat face when two corners are (almost) equally deep.
 */
function deepestPoint(corners: { x: number; y: number }[], nx: number, ny: number): { x: number; y: number } {
  let m = Infinity;
  for (const c of corners) m = Math.min(m, c.x * nx + c.y * ny);
  let x = 0;
  let y = 0;
  let n = 0;
  for (const c of corners) {
    if (c.x * nx + c.y * ny > m + 0.05) continue;
    x += c.x;
    y += c.y;
    n++;
  }
  return { x: x / n, y: y / n };
}

/** Half-extent of a box body projected on axis (nx, ny). */
function projRadius(b: BoxBody, f: Frame, nx: number, ny: number): number {
  return b.halfL * Math.abs(f.fx * nx + f.fy * ny) + b.halfW * Math.abs(f.lx * nx + f.ly * ny);
}

/** Anything a box can be pushed by: another body (with spin) or nothing (static, infinite mass). */
interface Rigid {
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  inertia: number;
  spin: number;
}

/**
 * Resolves one contact at point (px, py) with normal (nx, ny) pointing from
 * `b` to `a`: separates by `pen` (split by mass) and applies an impulse at
 * the contact point, which also gives both a little spin. `b = null` is a
 * static obstacle. Returns the impact speed (0 if already separating).
 */
export function resolveContact(
  a: Rigid,
  b: Rigid | null,
  nx: number,
  ny: number,
  pen: number,
  px: number,
  py: number,
  e: number,
  spinGainA = collisionTuning.spinGain,
  spinGainB = collisionTuning.spinGain,
): number {
  const ia = 1 / a.mass;
  const ib = b ? 1 / b.mass : 0;
  const sum = ia + ib;
  a.x += nx * pen * (ia / sum);
  a.y += ny * pen * (ia / sum);
  if (b) {
    b.x -= nx * pen * (ib / sum);
    b.y -= ny * pen * (ib / sum);
  }
  const rax = px - a.x;
  const ray = py - a.y;
  let vrx = a.vx - a.spin * ray;
  let vry = a.vy + a.spin * rax;
  let rbx = 0;
  let rby = 0;
  if (b) {
    rbx = px - b.x;
    rby = py - b.y;
    vrx -= b.vx - b.spin * rby;
    vry -= b.vy + b.spin * rbx;
  }
  const vn = vrx * nx + vry * ny;
  if (vn >= 0) return 0;
  const raXn = rax * ny - ray * nx;
  const rbXn = rbx * ny - rby * nx;
  // Spin gain < 1 makes a body act rotationally heavier: knocks turn it less, push it more.
  const k = sum + (raXn * raXn * spinGainA) / a.inertia + (b ? (rbXn * rbXn * spinGainB) / b.inertia : 0);
  const j = (-(1 + e) * vn) / k;
  a.vx += j * ia * nx;
  a.vy += j * ia * ny;
  a.spin += ((raXn * j) / a.inertia) * spinGainA;
  if (b) {
    b.vx -= j * ib * nx;
    b.vy -= j * ib * ny;
    b.spin -= ((rbXn * j) / b.inertia) * spinGainB;
  } else {
    // Light scraping friction along a static obstacle.
    const v2 = a.vx * nx + a.vy * ny;
    const s = collisionTuning.scrape;
    a.vx -= (a.vx - v2 * nx) * s;
    a.vy -= (a.vy - v2 * ny) * s;
  }
  return -vn;
}

/** Closest point of box `b` to (px, py); `inside` when the point lies within the box. */
function closestOnBox(b: BoxBody, f: Frame, px: number, py: number) {
  const dx = px - f.cx;
  const dy = py - f.cy;
  const u = dx * f.fx + dy * f.fy;
  const v = dx * f.lx + dy * f.ly;
  const cu = Math.max(-b.halfL, Math.min(b.halfL, u));
  const cv = Math.max(-b.halfW, Math.min(b.halfW, v));
  return { x: f.cx + f.fx * cu + f.lx * cv, y: f.cy + f.fy * cu + f.ly * cv, u, v, inside: cu === u && cv === v };
}

/**
 * Overlap of box `b` with circle (cx, cy, r): normal pointing from the circle
 * to the box, depth and contact point, or null.
 */
export function boxCircleContact(b: BoxBody, cx: number, cy: number, r: number) {
  const f = frame(b);
  const q = closestOnBox(b, f, cx, cy);
  if (!q.inside) {
    const dx = q.x - cx;
    const dy = q.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return null;
    const d = Math.sqrt(d2) || 1e-6;
    return { nx: dx / d, ny: dy / d, pen: r - d, px: q.x, py: q.y };
  }
  // Circle centre inside the box: push out through the nearest side.
  const du = b.halfL - Math.abs(q.u);
  const dv = b.halfW - Math.abs(q.v);
  if (du < dv) {
    const s = q.u > 0 ? -1 : 1;
    return { nx: f.fx * s, ny: f.fy * s, pen: du + r, px: cx, py: cy };
  }
  const s = q.v > 0 ? -1 : 1;
  return { nx: f.lx * s, ny: f.ly * s, pen: dv + r, px: cx, py: cy };
}

export function collideCircle(b: BoxBody, c: StaticCircle): number {
  const k = boxCircleContact(b, c.x, c.y, c.r);
  if (!k) return 0;
  return resolveContact(b, null, k.nx, k.ny, k.pen, k.px, k.py, collisionTuning.bounce);
}

/** Overlap of a box with a wall segment (separating axis test), pushing the box to the side its centre is on. */
export function boxSegmentContact(b: BoxBody, w: WallSegment) {
  const f = frame(b);
  const sx = w.bx - w.ax;
  const sy = w.by - w.ay;
  const sl = dhypot(sx, sy) || 1;
  const wnx = -sy / sl;
  const wny = sx / sl;
  const axes: [number, number, boolean][] = [
    [wnx, wny, true],
    [f.fx, f.fy, false],
    [f.lx, f.ly, false],
  ];
  let best = Infinity;
  let bnx = 0;
  let bny = 0;
  let wallAxis = false;
  for (const [nx, ny, isWall] of axes) {
    const c = f.cx * nx + f.cy * ny;
    const r = projRadius(b, f, nx, ny);
    const pa = w.ax * nx + w.ay * ny;
    const pb = w.bx * nx + w.by * ny;
    const lo = Math.min(pa, pb);
    const hi = Math.max(pa, pb);
    const overA = c + r - lo; // push towards -n
    const overB = hi - (c - r); // push towards +n
    if (overA <= 0 || overB <= 0) return null;
    let pen: number;
    let s: number;
    if (isWall) {
      // Always back to the side the car's centre is on.
      s = (b.x - w.ax) * nx + (b.y - w.ay) * ny >= 0 ? 1 : -1;
      pen = s > 0 ? overB : overA;
    } else if (overA < overB) {
      s = -1;
      pen = overA;
    } else {
      s = 1;
      pen = overB;
    }
    if (pen < best) {
      best = pen;
      bnx = nx * s;
      bny = ny * s;
      wallAxis = isWall;
    }
  }
  let px: number;
  let py: number;
  if (wallAxis) {
    // The box corner (or flat side) deepest into the wall.
    ({ x: px, y: py } = deepestPoint(boxCorners(b), bnx, bny));
  } else {
    // A wall end poking into the side of the box.
    const da = w.ax * bnx + w.ay * bny;
    const db = w.bx * bnx + w.by * bny;
    px = da > db ? w.ax : w.bx;
    py = da > db ? w.ay : w.by;
  }
  return { nx: bnx, ny: bny, pen: best, px, py };
}

export function collideSegment(b: BoxBody, w: WallSegment): number {
  const k = boxSegmentContact(b, w);
  if (!k) return 0;
  return resolveContact(b, null, k.nx, k.ny, k.pen, k.px, k.py, collisionTuning.bounce);
}

/** Overlap of two boxes (separating axis test): normal from b to a, depth and contact point. */
export function boxBoxContact(a: BoxBody, b: BoxBody) {
  const fa = frame(a);
  const fb = frame(b);
  const dx = fb.cx - fa.cx;
  const dy = fb.cy - fa.cy;
  let best = Infinity;
  let nx = 0;
  let ny = 0;
  let ofA = false;
  for (const [ax, ay, isA] of [
    [fa.fx, fa.fy, true],
    [fa.lx, fa.ly, true],
    [fb.fx, fb.fy, false],
    [fb.lx, fb.ly, false],
  ] as [number, number, boolean][]) {
    const d = dx * ax + dy * ay;
    const over = projRadius(a, fa, ax, ay) + projRadius(b, fb, ax, ay) - Math.abs(d);
    if (over <= 0) return null;
    if (over < best) {
      best = over;
      // Pointing from b to a.
      nx = d > 0 ? -ax : ax;
      ny = d > 0 ? -ay : ay;
      ofA = isA;
    }
  }
  // Contact: on a face of A, the corner of B deepest into A; on a face of B, the corner of A deepest into B.
  const p = ofA ? deepestPoint(boxCorners(b), -nx, -ny) : deepestPoint(boxCorners(a), nx, ny);
  return { nx, ny, pen: best, px: p.x, py: p.y };
}

/** Two cars bumping: separated by mass, impulse at the touching corner, a little spin for both. */
export function collideBodies(a: BoxBody, b: BoxBody): number {
  const R = a.radius + b.radius;
  const ddx = a.x - b.x;
  const ddy = a.y - b.y;
  if (ddx * ddx + ddy * ddy >= R * R) return 0;
  const k = boxBoxContact(a, b);
  if (!k) return 0;
  return resolveContact(a, b, k.nx, k.ny, k.pen, k.px, k.py, collisionTuning.carBounce);
}

/** Overlap (m) the normal collision rounds may leave between two cars before `unwedge` steps in. */
const WEDGE_SLOP = 0.05;
const WEDGE_ROUNDS = 24;

/** Pushes `a` (and `b`, unless static) out of a contact by moving and turning it, whichever is easier. Speeds stay as they are. */
function pushAndTurn(a: BoxBody, b: BoxBody | null, k: { nx: number; ny: number; pen: number; px: number; py: number }): void {
  const ta = (k.px - a.x) * k.ny - (k.py - a.y) * k.nx;
  const tb = b ? (k.px - b.x) * k.ny - (k.py - b.y) * k.nx : 0;
  const push = k.pen / (1 / a.mass + (ta * ta) / a.inertia + (b ? 1 / b.mass + (tb * tb) / b.inertia : 0));
  a.x += (k.nx * push) / a.mass;
  a.y += (k.ny * push) / a.mass;
  a.heading += (ta * push) / a.inertia;
  if (!b) return;
  b.x -= (k.nx * push) / b.mass;
  b.y -= (k.ny * push) / b.mass;
  b.heading -= (tb * push) / b.inertia;
}

/**
 * Frees cars that are stuck inside each other because barriers leave them no
 * room to move apart: two cars side by side in a narrow lane, steering across
 * it, are wider than the lane. Moving them can't solve that, so here they are
 * also turned until they fit. `near` holds the fixed things around each car.
 * Does nothing at all unless a real overlap is left over.
 */
export function unwedge(cars: BoxBody[], near: { circles: Iterable<StaticCircle>; walls: Iterable<WallSegment> }[]): void {
  const moved = new Set<number>();
  for (let round = 0; round < WEDGE_ROUNDS; round++) {
    let stuck = false;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        const R = a.radius + b.radius;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx * dx + dy * dy >= R * R) continue;
        const k = boxBoxContact(a, b);
        if (!k || k.pen <= WEDGE_SLOP) continue;
        stuck = true;
        moved.add(i).add(j);
        pushAndTurn(a, b, k);
      }
    }
    if (!stuck) return;
    // Barriers have the last word: first turning along them, then a plain push for what is left.
    for (const turn of [true, false]) {
      for (const i of moved) {
        const car = cars[i];
        const settle = (k: ReturnType<typeof boxSegmentContact>) => {
          if (!k) return;
          if (turn) pushAndTurn(car, null, k);
          else {
            car.x += k.nx * k.pen;
            car.y += k.ny * k.pen;
          }
        };
        for (const c of near[i].circles) settle(boxCircleContact(car, c.x, c.y, c.r));
        for (const w of near[i].walls) settle(boxSegmentContact(car, w));
      }
    }
  }
}

/** Uniform grid so each car only tests nearby walls and props. */
export class SpatialGrid {
  private cells = new Map<number, { circles: StaticCircle[]; walls: WallSegment[] }>();

  constructor(private cellSize: number) {}

  private key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  private cell(cx: number, cy: number) {
    const k = this.key(cx, cy);
    let c = this.cells.get(k);
    if (!c) {
      c = { circles: [], walls: [] };
      this.cells.set(k, c);
    }
    return c;
  }

  private forRange(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    fn: (cx: number, cy: number) => void,
  ) {
    const s = this.cellSize;
    const x0 = Math.floor(minX / s);
    const y0 = Math.floor(minY / s);
    const x1 = Math.floor(maxX / s);
    const y1 = Math.floor(maxY / s);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) fn(cx, cy);
  }

  addCircle(c: StaticCircle) {
    this.forRange(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r, (cx, cy) =>
      this.cell(cx, cy).circles.push(c),
    );
  }

  addWall(w: WallSegment) {
    this.forRange(
      Math.min(w.ax, w.bx),
      Math.min(w.ay, w.by),
      Math.max(w.ax, w.bx),
      Math.max(w.ay, w.by),
      (cx, cy) => this.cell(cx, cy).walls.push(w),
    );
  }

  query(x: number, y: number, r: number): { circles: Set<StaticCircle>; walls: Set<WallSegment> } {
    const circles = new Set<StaticCircle>();
    const walls = new Set<WallSegment>();
    this.forRange(x - r, y - r, x + r, y + r, (cx, cy) => {
      const c = this.cells.get(this.key(cx, cy));
      if (!c) return;
      for (const o of c.circles) circles.add(o);
      for (const w of c.walls) walls.add(w);
    });
    return { circles, walls };
  }
}
