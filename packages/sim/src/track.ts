import { SpatialGrid, type StaticCircle, type WallSegment } from "./collision";
import { mulberry32, type Vec2 } from "./math";
import type { SurfaceId } from "./physics";
import { PROP_SHAPES, propExtent, type PropKind } from "./props";

/**
 * Where something sits: either absolute (x, y) or relative to the track:
 * `t` = fraction of the lap (0..1), `off` = metres left of the centreline.
 */
export interface Placement {
  x?: number;
  y?: number;
  t?: number;
  off?: number;
}

export interface PropDef extends Placement {
  kind: PropKind;
  /** Rotation in radians. For track-relative props it's added to the road direction. */
  yaw?: number;
  scale?: number;
}

export type ZoneLook = "milk" | "coffee" | "water" | "soap" | "flour";

export interface ZoneDef extends Placement {
  surface: SurfaceId;
  look: ZoneLook;
  rx: number;
  ry?: number;
  rot?: number;
}

export interface Zone {
  surface: SurfaceId;
  look: ZoneLook;
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
}

export type GroundStyle = "grass" | "carpet" | "checker" | "smallTiles" | "wood" | "parquet";
export type RoadStyle = "asphalt" | "painted" | "tape";
export type BarrierStyle = "kerb" | "blocks" | "planks" | "books" | "tileEdge" | "presents";
export type Lighting = "outdoor" | "indoor" | "cozy";

export interface TrackTheme {
  grass: number;
  grassPatch: number;
  road: number;
  curbA: number;
  curbB: number;
  barrierA: number;
  barrierB: number;
  // Optional styling for the indoor tracks (defaults = outdoor look).
  groundStyle?: GroundStyle;
  /** Two colours used by the ground texture. */
  ground?: [number, number];
  /** Colour of the strip between road and barrier; omit to show the ground. */
  runoff?: number;
  roadStyle?: RoadStyle;
  /** Centre dashes. */
  lineColor?: number;
  /** Edge lines (painted) or tape colour (tape). */
  edgeColor?: number;
  barrierStyle?: BarrierStyle;
  barrierColors?: number[];
  lighting?: Lighting;
  fairyLights?: boolean;
}

export interface TrackDef {
  id: string;
  name: string;
  description: string;
  /** Closed loop of control points [x, y] or [x, y, halfWidth]. */
  points: Array<[number, number] | [number, number, number]>;
  halfWidth: number;
  /** Space between road edge and barrier. */
  runoff: number;
  /** What you drive on next to the road. Default: grass. */
  offroad?: SurfaceId;
  checkpointCount: number;
  defaultLaps: number;
  theme: TrackTheme;
  /** Hand-placed obstacles and decoration. */
  props?: PropDef[];
  /** Puddles, soap, flour… */
  zones?: ZoneDef[];
  /** Procedural decoration. */
  scatter?: {
    seed: number;
    /** Decoration outside the barriers. */
    outside: number;
    /** Obstacles between road and barrier. */
    runoffObstacles: number;
    /** Obstacle kinds (also used outside unless decorKinds is set). */
    kinds: PropKind[];
    decorKinds?: PropKind[];
    margin: number;
    /** Size range for scattered props. */
    scale?: [number, number];
  };
}

export interface Gate {
  sample: number;
  a: Vec2;
  b: Vec2;
}

export interface PlacedProp {
  kind: PropKind;
  x: number;
  y: number;
  yaw: number;
  scale: number;
  colliders: StaticCircle[];
  /** False for flat decoration you drive over. */
  solid: boolean;
  /** True if a car can reach it (inside the barriers). */
  reachable: boolean;
}

export interface Track {
  def: TrackDef;
  /** Centreline samples, spaced ~SAMPLE_SPACING metres apart. */
  xs: Float64Array;
  ys: Float64Array;
  /** Unit tangent (driving direction). */
  tx: Float64Array;
  ty: Float64Array;
  /** Unit left normal. */
  nx: Float64Array;
  ny: Float64Array;
  hw: Float64Array;
  /** Cumulative distance along the centreline. */
  s: Float64Array;
  count: number;
  length: number;
  spacing: number;
  gates: Gate[];
  walls: WallSegment[];
  leftWall: Vec2[];
  rightWall: Vec2[];
  /** Which barrier runs around the outside of the loop. */
  outerWall: "left" | "right";
  props: PlacedProp[];
  zones: Zone[];
  grid: SpatialGrid;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export const SAMPLE_SPACING = 2;

/**
 * Turns a polygon of corners into control points with round corners of
 * radius `r`: straight sides, proper arcs. Starts in the middle of the
 * first side so the start line sits on a straight.
 */
export function roundCorners(corners: [number, number][], r: number): [number, number][] {
  const n = corners.length;
  const out: [number, number][] = [];
  const [ax, ay] = corners[0];
  const [bx, by] = corners[1];
  out.push([(ax + bx) / 2, (ay + by) / 2]);
  for (let k = 1; k <= n; k++) {
    const P = corners[k % n];
    const A = corners[(k - 1) % n];
    const B = corners[(k + 1) % n];
    let d1x = P[0] - A[0];
    let d1y = P[1] - A[1];
    let d2x = B[0] - P[0];
    let d2y = B[1] - P[1];
    const l1 = Math.hypot(d1x, d1y);
    const l2 = Math.hypot(d2x, d2y);
    d1x /= l1;
    d1y /= l1;
    d2x /= l2;
    d2y /= l2;
    const cross = d1x * d2y - d1y * d2x;
    const dot = d1x * d2x + d1y * d2y;
    const theta = Math.atan2(Math.abs(cross), dot);
    if (theta < 0.01) {
      out.push([P[0], P[1]]);
      continue;
    }
    const tLen = Math.min(r * Math.tan(theta / 2), l1 * 0.48, l2 * 0.48);
    const R = tLen / Math.tan(theta / 2);
    const sx = P[0] - d1x * tLen;
    const sy = P[1] - d1y * tLen;
    const side = cross > 0 ? 1 : -1;
    const cx = sx - d1y * R * side;
    const cy = sy + d1x * R * side;
    const a0 = Math.atan2(sy - cy, sx - cx);
    const steps = Math.max(2, Math.ceil(theta / (Math.PI / 10)));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + side * theta * (i / steps);
      out.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    }
  }
  // The loop closes back on the first midpoint; drop a duplicate if the last corner ended there.
  return out;
}

/** Centripetal Catmull-Rom on a closed loop, then resampled by arc length. */
function sampleSpline(def: TrackDef): { pts: Vec2[]; widths: number[] } {
  const P = def.points.map((p) => ({ x: p[0], y: p[1], w: p[2] ?? def.halfWidth }));
  const n = P.length;
  const dense: { x: number; y: number; w: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n];
    const p1 = P[i];
    const p2 = P[(i + 1) % n];
    const p3 = P[(i + 2) % n];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const STEPS = Math.max(8, Math.ceil(segLen * 2));
    const t0 = 0;
    const t1 = t0 + (Math.sqrt(Math.hypot(p1.x - p0.x, p1.y - p0.y)) || 1e-4);
    const t2 = t1 + (Math.sqrt(segLen) || 1e-4);
    const t3 = t2 + (Math.sqrt(Math.hypot(p3.x - p2.x, p3.y - p2.y)) || 1e-4);
    for (let k = 0; k < STEPS; k++) {
      const t = t1 + ((t2 - t1) * k) / STEPS;
      const a1x = ((t1 - t) / (t1 - t0)) * p0.x + ((t - t0) / (t1 - t0)) * p1.x;
      const a1y = ((t1 - t) / (t1 - t0)) * p0.y + ((t - t0) / (t1 - t0)) * p1.y;
      const a2x = ((t2 - t) / (t2 - t1)) * p1.x + ((t - t1) / (t2 - t1)) * p2.x;
      const a2y = ((t2 - t) / (t2 - t1)) * p1.y + ((t - t1) / (t2 - t1)) * p2.y;
      const a3x = ((t3 - t) / (t3 - t2)) * p2.x + ((t - t2) / (t3 - t2)) * p3.x;
      const a3y = ((t3 - t) / (t3 - t2)) * p2.y + ((t - t2) / (t3 - t2)) * p3.y;
      const b1x = ((t2 - t) / (t2 - t0)) * a1x + ((t - t0) / (t2 - t0)) * a2x;
      const b1y = ((t2 - t) / (t2 - t0)) * a1y + ((t - t0) / (t2 - t0)) * a2y;
      const b2x = ((t3 - t) / (t3 - t1)) * a2x + ((t - t1) / (t3 - t1)) * a3x;
      const b2y = ((t3 - t) / (t3 - t1)) * a2y + ((t - t1) / (t3 - t1)) * a3y;
      const cx = ((t2 - t) / (t2 - t1)) * b1x + ((t - t1) / (t2 - t1)) * b2x;
      const cy = ((t2 - t) / (t2 - t1)) * b1y + ((t - t1) / (t2 - t1)) * b2y;
      const u = k / STEPS;
      dense.push({ x: cx, y: cy, w: p1.w + (p2.w - p1.w) * u });
    }
  }
  // Resample evenly by arc length.
  let total = 0;
  const cum: number[] = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i % dense.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }
  const count = Math.max(16, Math.round(total / SAMPLE_SPACING));
  const step = total / count;
  const pts: Vec2[] = [];
  const widths: number[] = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (cum[j + 1] < target) j++;
    const a = dense[j];
    const b = dense[(j + 1) % dense.length];
    const seg = cum[j + 1] - cum[j] || 1;
    const u = (target - cum[j]) / seg;
    pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
    widths.push(a.w + (b.w - a.w) * u);
  }
  return { pts, widths };
}

export function buildTrack(def: TrackDef): Track {
  const { pts, widths } = sampleSpline(def);
  const count = pts.length;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  const tx = new Float64Array(count);
  const ty = new Float64Array(count);
  const nx = new Float64Array(count);
  const ny = new Float64Array(count);
  const hw = new Float64Array(count);
  const s = new Float64Array(count);
  let length = 0;
  for (let i = 0; i < count; i++) {
    xs[i] = pts[i].x;
    ys[i] = pts[i].y;
    hw[i] = widths[i];
  }
  let area = 0;
  for (let i = 0; i < count; i++) {
    const prev = (i - 1 + count) % count;
    const next = (i + 1) % count;
    const dx = xs[next] - xs[prev];
    const dy = ys[next] - ys[prev];
    const l = Math.hypot(dx, dy) || 1;
    tx[i] = dx / l;
    ty[i] = dy / l;
    nx[i] = -ty[i];
    ny[i] = tx[i];
    s[i] = length;
    length += Math.hypot(xs[next] - xs[i], ys[next] - ys[i]);
    area += xs[i] * ys[next] - xs[next] * ys[i];
  }

  // Barriers: offset polylines on both sides.
  const leftWall: Vec2[] = [];
  const rightWall: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const off = hw[i] + def.runoff;
    leftWall.push({ x: xs[i] + nx[i] * off, y: ys[i] + ny[i] * off });
    rightWall.push({ x: xs[i] - nx[i] * off, y: ys[i] - ny[i] * off });
  }
  const walls: WallSegment[] = [];
  for (const line of [leftWall, rightWall]) {
    for (let i = 0; i < count; i++) {
      const a = line[i];
      const b = line[(i + 1) % count];
      walls.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
    }
  }

  // Checkpoint gates span barrier to barrier.
  const gates: Gate[] = [];
  for (let k = 0; k < def.checkpointCount; k++) {
    const i = Math.floor((k * count) / def.checkpointCount);
    const off = hw[i] + def.runoff + 1;
    gates.push({
      sample: i,
      a: { x: xs[i] + nx[i] * off, y: ys[i] + ny[i] * off },
      b: { x: xs[i] - nx[i] * off, y: ys[i] - ny[i] * off },
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of [...leftWall, ...rightWall]) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  const track: Track = {
    def,
    xs,
    ys,
    tx,
    ty,
    nx,
    ny,
    hw,
    s,
    count,
    length,
    spacing: length / count,
    gates,
    walls,
    leftWall,
    rightWall,
    // Counter-clockwise loop: the outside is on the right.
    outerWall: area > 0 ? "right" : "left",
    props: [],
    zones: [],
    grid: new SpatialGrid(8),
    bounds: { minX, minY, maxX, maxY },
  };

  track.zones = (def.zones ?? []).map((z) => {
    const p = resolvePlacement(track, z);
    return { surface: z.surface, look: z.look, x: p.x, y: p.y, rx: z.rx, ry: z.ry ?? z.rx, rot: (z.rot ?? 0) + p.baseYaw };
  });
  track.props = placeProps(track);
  for (const w of walls) track.grid.addWall(w);
  for (const p of track.props) for (const c of p.colliders) track.grid.addCircle(c);
  return track;
}

/** Absolute position for a placement, plus the road direction there (for relative ones). */
export function resolvePlacement(t: Track, p: Placement): { x: number; y: number; baseYaw: number } {
  if (p.t !== undefined) {
    const i = Math.floor((((p.t % 1) + 1) % 1) * t.count) % t.count;
    const off = p.off ?? 0;
    return {
      x: t.xs[i] + t.nx[i] * off,
      y: t.ys[i] + t.ny[i] * off,
      baseYaw: Math.atan2(t.ty[i], t.tx[i]),
    };
  }
  return { x: p.x ?? 0, y: p.y ?? 0, baseYaw: 0 };
}

/** Distance from a point to the centreline (brute force, build time only). */
export function distanceToCentreline(t: Track, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < t.count; i++) {
    const d = (t.xs[i] - x) ** 2 + (t.ys[i] - y) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function makeProp(kind: PropKind, x: number, y: number, yaw: number, scale: number, reachable: boolean): PlacedProp {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const colliders = PROP_SHAPES[kind].map(([lx, ly, r]) => ({
    x: x + (lx * c - ly * s) * scale,
    y: y + (lx * s + ly * c) * scale,
    r: r * scale,
  }));
  return { kind, x, y, yaw, scale, colliders, solid: colliders.length > 0, reachable };
}

function placeProps(t: Track): PlacedProp[] {
  const def = t.def;
  const out: PlacedProp[] = [];
  const barrierDist = (i: number) => t.hw[i] + def.runoff;
  for (const p of def.props ?? []) {
    const pos = resolvePlacement(t, p);
    const yaw = (p.yaw ?? 0) + pos.baseYaw;
    const reachable = distanceToCentreline(t, pos.x, pos.y) < def.halfWidth + def.runoff;
    out.push(makeProp(p.kind, pos.x, pos.y, yaw, p.scale ?? 1, reachable));
  }
  const sc = def.scatter;
  if (!sc) return out;
  const rng = mulberry32(sc.seed);
  const [smin, smax] = sc.scale ?? [0.8, 1.3];
  const pick = (kinds: PropKind[]) => kinds[Math.floor(rng() * kinds.length)];
  const clearOf = (x: number, y: number, ext: number) =>
    !out.some((o) => o.solid && Math.hypot(o.x - x, o.y - y) < ext + propExtent(o.kind, o.scale) + 1.2);

  // Obstacles in the runoff zone, never on the road itself, kept away from the start grid.
  let placed = 0;
  let guard = 0;
  while (placed < sc.runoffObstacles && guard++ < 5000) {
    const i = Math.floor(rng() * t.count);
    if (i < 12 || i > t.count - 25) continue;
    const kind = pick(sc.kinds);
    const scale = smin + rng() * (smax - smin);
    const ext = propExtent(kind, scale);
    const side = rng() < 0.5 ? 1 : -1;
    const lo = t.hw[i] + 1.2 + ext;
    const hi = barrierDist(i) - ext - 0.3;
    if (hi <= lo) continue;
    const off = lo + rng() * (hi - lo);
    const x = t.xs[i] + t.nx[i] * off * side;
    const y = t.ys[i] + t.ny[i] * off * side;
    // Must not reach the road anywhere (tight curves) or other props.
    if (distanceToCentreline(t, x, y) < t.hw[i] + 1 + ext) continue;
    if (!clearOf(x, y, ext)) continue;
    const yaw = Math.atan2(t.ty[i], t.tx[i]) + (rng() - 0.5) * 0.6;
    out.push(makeProp(kind, x, y, yaw, scale, true));
    placed++;
  }

  // Decoration outside the barriers.
  const decor = sc.decorKinds ?? sc.kinds;
  const pad = 70;
  placed = 0;
  guard = 0;
  while (placed < sc.outside && guard++ < sc.outside * 30) {
    const x = t.bounds.minX - pad + rng() * (t.bounds.maxX - t.bounds.minX + pad * 2);
    const y = t.bounds.minY - pad + rng() * (t.bounds.maxY - t.bounds.minY + pad * 2);
    const kind = pick(decor);
    const scale = smin + rng() * (smax - smin) * 1.4;
    const ext = propExtent(kind, scale);
    if (distanceToCentreline(t, x, y) < def.halfWidth + def.runoff + sc.margin + ext) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < ext + propExtent(o.kind, o.scale) + 0.6)) continue;
    out.push(makeProp(kind, x, y, rng() * Math.PI * 2, scale, false));
    placed++;
  }
  return out;
}

/** The zone (puddle, soap…) at a point, if any. Later zones win. */
export function zoneAt(t: Track, x: number, y: number): Zone | null {
  let hit: Zone | null = null;
  for (const z of t.zones) {
    const dx = x - z.x;
    const dy = y - z.y;
    const c = Math.cos(-z.rot);
    const s = Math.sin(-z.rot);
    const lx = (dx * c - dy * s) / z.rx;
    const ly = (dx * s + dy * c) / z.ry;
    if (lx * lx + ly * ly <= 1) hit = z;
  }
  return hit;
}

/** Nearest centreline sample, searched locally around a hint index (cheap per tick). */
export function nearestSample(t: Track, x: number, y: number, hint = -1): number {
  if (hint < 0) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < t.count; i++) {
      const d = (t.xs[i] - x) ** 2 + (t.ys[i] - y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  let best = hint;
  let bd = (t.xs[hint] - x) ** 2 + (t.ys[hint] - y) ** 2;
  const R = 24;
  for (let k = -R; k <= R; k++) {
    const i = (hint + k + t.count) % t.count;
    const d = (t.xs[i] - x) ** 2 + (t.ys[i] - y) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Signed lateral offset from the centreline (positive = left). */
export function lateralOffset(t: Track, i: number, x: number, y: number): number {
  return (x - t.xs[i]) * t.nx[i] + (y - t.ys[i]) * t.ny[i];
}

export function headingAt(t: Track, i: number): number {
  return Math.atan2(t.ty[i], t.tx[i]);
}
