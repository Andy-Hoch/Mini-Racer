import { closestOnSegment } from "./math";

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

/** Anything that moves and collides: a circle with velocity and mass. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
}

export interface CollisionTuning {
  /** Restitution against walls and props (1 = perfect bounce). */
  bounce: number;
  /** Restitution between cars. */
  carBounce: number;
  /** Fraction of tangential speed lost when scraping along something. */
  scrape: number;
}

export const collisionTuning: CollisionTuning = {
  bounce: 0.6,
  carBounce: 0.75,
  scrape: 0.08,
};

/**
 * Pushes the body out along normal (nx, ny) by `pen` and reflects the
 * velocity part that points into the obstacle. Never touches orientation:
 * the heading lives on the car, not the body.
 * Returns the impact speed (0 if the body was already moving away).
 */
function resolveAgainstNormal(
  b: Body,
  nx: number,
  ny: number,
  pen: number,
): number {
  b.x += nx * pen;
  b.y += ny * pen;
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return 0;
  // Remove the normal component, add it back reflected.
  const e = collisionTuning.bounce;
  let vx = b.vx - (1 + e) * vn * nx;
  let vy = b.vy - (1 + e) * vn * ny;
  // Light scraping friction on the tangential part.
  const vn2 = vx * nx + vy * ny;
  const tx = vx - vn2 * nx;
  const ty = vy - vn2 * ny;
  const s = collisionTuning.scrape;
  vx -= tx * s;
  vy -= ty * s;
  b.vx = vx;
  b.vy = vy;
  return -vn;
}

export function collideCircle(b: Body, c: StaticCircle): number {
  const dx = b.x - c.x;
  const dy = b.y - c.y;
  const R = b.radius + c.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2);
  const nx = d > 1e-6 ? dx / d : 1;
  const ny = d > 1e-6 ? dy / d : 0;
  return resolveAgainstNormal(b, nx, ny, R - d);
}

export function collideSegment(b: Body, w: WallSegment): number {
  const p = closestOnSegment(b.x, b.y, w.ax, w.ay, w.bx, w.by);
  const dx = b.x - p.x;
  const dy = b.y - p.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= b.radius * b.radius) return 0;
  const d = Math.sqrt(d2);
  let nx: number;
  let ny: number;
  if (d > 1e-6) {
    nx = dx / d;
    ny = dy / d;
  } else {
    // Centre exactly on the wall line: use the segment's normal.
    const lx = w.bx - w.ax;
    const ly = w.by - w.ay;
    const l = Math.hypot(lx, ly) || 1;
    nx = -ly / l;
    ny = lx / l;
  }
  return resolveAgainstNormal(b, nx, ny, b.radius - d);
}

/** Elastic-ish collision between two moving bodies, split by mass. */
export function collideBodies(a: Body, b: Body): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const R = a.radius + b.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2);
  const nx = d > 1e-6 ? dx / d : 1;
  const ny = d > 1e-6 ? dy / d : 0;
  const pen = R - d;
  const ia = 1 / a.mass;
  const ib = 1 / b.mass;
  const sum = ia + ib;
  a.x += nx * pen * (ia / sum);
  a.y += ny * pen * (ia / sum);
  b.x -= nx * pen * (ib / sum);
  b.y -= ny * pen * (ib / sum);
  const vrel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (vrel >= 0) return 0;
  const j = (-(1 + collisionTuning.carBounce) * vrel) / sum;
  a.vx += j * ia * nx;
  a.vy += j * ia * ny;
  b.vx -= j * ib * nx;
  b.vy -= j * ib * ny;
  return -vrel;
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
