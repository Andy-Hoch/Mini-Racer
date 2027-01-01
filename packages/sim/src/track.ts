import { datan2, dcos, dhypot, dsin, dtan } from "./dmath";
import { SpatialGrid, type StaticCircle, type WallSegment } from "./collision";
import { mulberry32, sq, type Vec2 } from "./math";
import type { SurfaceId } from "./physics";
import { isDynamic } from "./dynamics";
import { PROP_SHAPES, propExtent, propScale, type PropKind } from "./props";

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
  /** Deliberately on the road: you drive around it (the road should be wide enough there). */
  island?: boolean;
}

/**
 * A control point: [x, y], optionally with the road half-width there and the
 * runoff (space between road edge and barrier). Both are interpolated.
 */
export type TrackPoint = [number, number] | [number, number, number] | [number, number, number, number];

/**
 * A narrow side road that leaves the main road at `from` and rejoins it at
 * `to` (each a lap fraction or the [x, y] of the nearest main-road point),
 * through the given interior points.
 */
export interface ShortcutDef {
  id: string;
  from: number | [number, number];
  to: number | [number, number];
  points: TrackPoint[];
  halfWidth: number;
  /** Space between road and barrier (default 0.4). */
  runoff?: number;
  /** What the side road is made of (default: road). */
  surface?: SurfaceId;
  /**
   * Metres to cut off the barrier corners where the side road forks off and
   * rejoins. Separate pieces (blocks, books…) do not fit into the pointed
   * corners, so without it the invisible wall sticks out there. Very pointed
   * corners lose more, until the blunt end is BLUNT_END wide.
   */
  cutCorners?: number;
  /**
   * A pit lane: it runs beside the start line, so laps count in it, too. Cars
   * are braked to `speedLimit` (m/s) as hard as possible. Computer drivers
   * never choose it. Closed off with pylons unless the race has a fuel stop
   * (see WorldOptions.fuelStop).
   */
  pit?: { speedLimit: number };
  /**
   * Much longer than what it skips: a way round for the fun of it. Computer
   * drivers never choose it. No checkpoint lies on the stretch it skips, so
   * the ranking goes by the distance driven instead (see raceProgress).
   */
  detour?: boolean;
  /** Along it stands a rotting wooden fence instead of the theme's barriers. Only the look: the wall behind it holds as well as any other. */
  oldFence?: boolean;
}

/**
 * A blind alley off a side road: a gap in the barrier that leads nowhere. There
 * is no road in it, only what grows beside the track, and the walls that keep
 * the cars in cannot be seen. It does not count as part of the race: whoever is in it is still where it branches off. Computer
 * drivers do not know it, and neither does the map.
 */
export interface DeadEndDef {
  /** Id of the side road it branches off. */
  side: string;
  /** Where: the point of that side road nearest to this one. */
  from: [number, number];
  /** From there to its end: x, y and, where it differs from `halfWidth`, the width there. The first one counts for the way in. */
  points: ([number, number] | [number, number, number])[];
  /** From the middle to the walls. */
  halfWidth: number;
  /** Something to find, once per driver and only in a grand prix (see Racer.treasure). */
  treasure: [number, number];
  /** Trees that hide it. Placed last, so the rest of the scenery stays as it is. */
  screen: PropDef[];
}

/** A covered stretch of the main road, between the road points nearest to `from` and `to`. */
export interface TunnelDef {
  from: [number, number];
  to: [number, number];
}

/** A banked corner of the main road, between the road points nearest to `from` and `to`. */
export interface BankDef {
  from: [number, number];
  to: [number, number];
}

export type ZoneLook = "milk" | "coffee" | "water" | "soap" | "flour" | "mud" | "sand";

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
export type BarrierStyle = "kerb" | "blocks" | "planks" | "books" | "tileEdge" | "presents" | "stones" | "armco" | "sandWall" | "fence";
export type Lighting = "outdoor" | "indoor" | "cozy" | "riviera" | "beach" | "eifel" | "kurpfalz" | "sachsen" | "erft" | "sandpit" | "farm";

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
  /** Centre dashes (null: none). */
  lineColor?: number | null;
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
  /** Bump when the layout changes. Records on earlier layouts stay valid; this only notes which one they were driven on. */
  version?: number;
  /** Laps of a race (default: RACE_LAPS). A race pays the same whatever their number. */
  laps?: number;
  /** The only car allowed here (its id); everybody drives their own one of these. Default: any. Ask carsOn and carOn (data/cars.ts). */
  car?: string;
  /** Closed loop of control points. */
  points: TrackPoint[];
  halfWidth: number;
  /** Default space between road edge and barrier. */
  runoff: number;
  /** What you drive on next to the road. Default: grass. */
  offroad?: SurfaceId;
  checkpointCount: number;
  theme: TrackTheme;
  /** Hand-placed obstacles and decoration. */
  props?: PropDef[];
  /** Puddles, soap, flour… */
  zones?: ZoneDef[];
  /** Narrow side roads (shortcuts). */
  shortcuts?: ShortcutDef[];
  /** Blind alleys off the side roads. */
  deadEnds?: DeadEndDef[];
  /** Covered stretches. Only the look: the barriers hold the cars. */
  tunnels?: TunnelDef[];
  /** Banked corners. Only the look: cars drive on the flat. */
  banks?: BankDef[];
  /** Procedural decoration. */
  scatter?: {
    seed: number;
    /** Decoration outside the barriers. */
    outside: number;
    /** Only this near to the barriers (metres), most of it right behind them. Default: all over the place, which is wasted on a very long track. */
    band?: number;
    /** Obstacles between road and barrier. */
    runoffObstacles: number;
    /** Obstacle kinds (also used outside unless decorKinds is set). */
    kinds: PropKind[];
    decorKinds?: PropKind[];
    margin: number;
    /** Size range for scattered props. */
    scale?: [number, number];
    /**
     * Extra loose things cars can push around: in the runoff, or (`onRoad`)
     * lying at the road edge where the runoff is too narrow. Several groups
     * are placed one after the other, so adding one leaves the others in place.
     */
    loose?: LooseGroup | LooseGroup[];
  };
}

export interface LooseGroup {
  kinds: PropKind[];
  count: number;
  onRoad?: boolean;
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
  /** Stands on the road on purpose. */
  island: boolean;
  /** Loose: cars can push it around (marbles, blocks, ...). Lives in the world, not in the grid. */
  dynamic: boolean;
}

/** A sampled centreline with widths: the main loop or a side road. */
export interface Path {
  xs: Float64Array;
  ys: Float64Array;
  /** Unit tangent (driving direction). */
  tx: Float64Array;
  ty: Float64Array;
  /** Unit left normal. */
  nx: Float64Array;
  ny: Float64Array;
  /** Road half-width. */
  hw: Float64Array;
  /** Runoff between road edge and barrier. */
  ro: Float64Array;
  /** Cumulative distance along the centreline. */
  s: Float64Array;
  count: number;
  length: number;
  closed: boolean;
}

export interface Shortcut extends Path {
  def: ShortcutDef;
  index: number;
  /** Main-loop samples where the side road leaves and rejoins. */
  from: number;
  to: number;
  /** Main-loop samples skipped (to − from, wrapped). */
  span: number;
  surface: SurfaceId;
  /** Detours only: how far along (0..1) it runs into the main road's corridor again, and the main sample there. */
  exit?: { u: number; sample: number };
}

export interface DeadEnd extends Path {
  def: DeadEndDef;
  /** Index of the side road it branches off, and the sample there. */
  side: number;
  sample: number;
}

/** A continuous piece of barrier (barriers are cut where side roads pass). */
export interface WallRun {
  points: Vec2[];
  closed: boolean;
  /** The road lies to the right of the run's direction (barrier faces left-out). */
  outwardLeft: boolean;
  /** Part of the barrier around the outside of the loop. */
  outer: boolean;
  /** Short piece across a cut-off corner at a fork (see ShortcutDef.cutCorners). */
  corner?: boolean;
  /** Holds the cars, but is not drawn. */
  hidden?: boolean;
  /** See ShortcutDef.oldFence. */
  oldFence?: boolean;
}

export interface Track extends Path {
  def: TrackDef;
  spacing: number;
  gates: Gate[];
  walls: WallSegment[];
  wallRuns: WallRun[];
  /** Uncut barrier lines of the main loop (reference). */
  leftWall: Vec2[];
  rightWall: Vec2[];
  /** Which barrier runs around the outside of the loop. */
  outerWall: "left" | "right";
  shortcuts: Shortcut[];
  deadEnds: DeadEnd[];
  /** Where the pit lane leaves the main road and comes back: the pieces of the main road's barrier line that close it. Empty without one. */
  pitGates: Vec2[][];
  /** Outlines of the cut-off corners: drivable, though outside every corridor. */
  cutCorners: Vec2[][];
  props: PlacedProp[];
  /** Per main sample: lateral ranges [min, max] taken by islands (null if free). */
  blocked: ([number, number][] | null)[];
  /** Collision circles of all islands. */
  islands: StaticCircle[];
  zones: Zone[];
  grid: SpatialGrid;
  /** The same with the pit lane closed. */
  closedGrid: SpatialGrid;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export const SAMPLE_SPACING = 2;

/** From this length on (metres) a track counts as extremely long. */
export const EXTREME_LENGTH = 4000;

/** Whether there is so much road, detours included, that drawing and waiting have to allow for it. */
export function isVast(t: Track): boolean {
  return t.shortcuts.reduce((sum, sc) => sum + (sc.def.detour ? sc.length : 0), t.length) >= EXTREME_LENGTH;
}

/**
 * Turns a polygon of corners into control points with round corners of
 * radius `r`: straight sides, proper arcs. Starts in the middle of the
 * first side so the start line sits on a straight. `wide` gives single
 * corners (by index) their own radius; those may use up the straight ahead.
 */
export function roundCorners(corners: [number, number][], r: number, wide: Record<number, number> = {}): [number, number][] {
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
    const l1 = dhypot(d1x, d1y);
    const l2 = dhypot(d2x, d2y);
    d1x /= l1;
    d1y /= l1;
    d2x /= l2;
    d2y /= l2;
    const cross = d1x * d2y - d1y * d2x;
    const dot = d1x * d2x + d1y * d2y;
    const theta = datan2(Math.abs(cross), dot);
    if (theta < 0.01) {
      out.push([P[0], P[1]]);
      continue;
    }
    const own = wide[k % n];
    const share = own ? 0.9 : 0.48;
    const tLen = Math.min((own ?? r) * dtan(theta / 2), l1 * share, l2 * share);
    const R = tLen / dtan(theta / 2);
    const sx = P[0] - d1x * tLen;
    const sy = P[1] - d1y * tLen;
    const side = cross > 0 ? 1 : -1;
    const cx = sx - d1y * R * side;
    const cy = sy + d1x * R * side;
    const a0 = datan2(sy - cy, sx - cx);
    const steps = Math.max(2, Math.ceil(theta / (Math.PI / 10)));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + side * theta * (i / steps);
      out.push([cx + dcos(a) * R, cy + dsin(a) * R]);
    }
  }
  return out;
}

/**
 * Like roundCorners, but every corner can carry its own [hw, runoff] which is
 * copied onto the generated points (for square tracks with narrow sections).
 */
export function roundCornersW(corners: TrackPoint[], r: number, hw: number, ro: number, wide: Record<number, number> = {}): TrackPoint[] {
  const pts = roundCorners(
    corners.map((c) => [c[0], c[1]]),
    r,
    wide,
  );
  const n = corners.length;
  // Width of each generated point: from the nearest corner.
  return pts.map(([x, y]) => {
    let best = 0;
    let bd = Infinity;
    for (let k = 0; k < n; k++) {
      const d = sq(corners[k][0] - x) + sq(corners[k][1] - y);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    // A wide bend keeps its width all the way round (no kink where the road narrows).
    for (const k in wide) if (dhypot(corners[k][0] - x, corners[k][1] - y) <= wide[k] * 1.01) best = Number(k);
    const c = corners[best];
    return [x, y, c[2] ?? hw, c[3] ?? ro] as TrackPoint;
  });
}

/** A corner with everything of its own: x, y, road half-width, runoff, radius. */
export type Corner = [number, number, number, number, number];

/** Like roundCornersW for tracks where no two corners are alike: each one brings its own radius. */
export function roundEachCorner(corners: Corner[]): TrackPoint[] {
  const radii = Object.fromEntries(corners.map((c, i) => [i, c[4]]));
  return roundCornersW(corners.map(([x, y, hw, ro]): TrackPoint => [x, y, hw, ro]), 0, 0, 0, radii);
}

interface CP {
  x: number;
  y: number;
  w: number;
  r: number;
}

/** Centripetal Catmull-Rom through the points (closed loop or open line), resampled by arc length. */
function samplePoints(points: CP[], closed: boolean): { pts: Vec2[]; hw: number[]; ro: number[] } {
  const P = points;
  const n = P.length;
  const at = (i: number): CP => {
    if (closed) return P[(i + n) % n];
    if (i < 0) return { ...P[0], x: 2 * P[0].x - P[1].x, y: 2 * P[0].y - P[1].y };
    if (i >= n) return { ...P[n - 1], x: 2 * P[n - 1].x - P[n - 2].x, y: 2 * P[n - 1].y - P[n - 2].y };
    return P[i];
  };
  const dense: CP[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const segLen = dhypot(p2.x - p1.x, p2.y - p1.y);
    const STEPS = Math.max(8, Math.ceil(segLen * 2));
    const t0 = 0;
    const t1 = t0 + (Math.sqrt(dhypot(p1.x - p0.x, p1.y - p0.y)) || 1e-4);
    const t2 = t1 + (Math.sqrt(segLen) || 1e-4);
    const t3 = t2 + (Math.sqrt(dhypot(p3.x - p2.x, p3.y - p2.y)) || 1e-4);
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
      dense.push({ x: cx, y: cy, w: p1.w + (p2.w - p1.w) * u, r: p1.r + (p2.r - p1.r) * u });
    }
  }
  if (!closed) dense.push({ ...P[n - 1] });
  // Resample evenly by arc length.
  const m = dense.length;
  const links = closed ? m : m - 1;
  let total = 0;
  const cum: number[] = [0];
  for (let i = 1; i <= links; i++) {
    const a = dense[i - 1];
    const b = dense[i % m];
    total += dhypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }
  const count = Math.max(closed ? 16 : 2, Math.round(total / SAMPLE_SPACING));
  const step = total / count;
  const pts: Vec2[] = [];
  const hw: number[] = [];
  const ro: number[] = [];
  let j = 0;
  const samples = closed ? count : count + 1;
  for (let i = 0; i < samples; i++) {
    const target = Math.min(total, i * step);
    while (j < links - 1 && cum[j + 1] < target) j++;
    const a = dense[j];
    const b = dense[(j + 1) % m];
    const seg = cum[j + 1] - cum[j] || 1;
    const u = Math.min(1, (target - cum[j]) / seg);
    pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
    hw.push(a.w + (b.w - a.w) * u);
    ro.push(a.r + (b.r - a.r) * u);
  }
  return { pts, hw, ro };
}

function makePath(pts: Vec2[], hwIn: number[], roIn: number[], closed: boolean): Path {
  const count = pts.length;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  const tx = new Float64Array(count);
  const ty = new Float64Array(count);
  const nx = new Float64Array(count);
  const ny = new Float64Array(count);
  const hw = new Float64Array(hwIn);
  const ro = new Float64Array(roIn);
  const s = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    xs[i] = pts[i].x;
    ys[i] = pts[i].y;
  }
  let length = 0;
  for (let i = 0; i < count; i++) {
    const prev = closed ? (i - 1 + count) % count : Math.max(0, i - 1);
    const next = closed ? (i + 1) % count : Math.min(count - 1, i + 1);
    const dx = xs[next] - xs[prev];
    const dy = ys[next] - ys[prev];
    const l = dhypot(dx, dy) || 1;
    tx[i] = dx / l;
    ty[i] = dy / l;
    nx[i] = -ty[i];
    ny[i] = tx[i];
    s[i] = length;
    if (closed || i < count - 1) {
      const k = (i + 1) % count;
      length += dhypot(xs[k] - xs[i], ys[k] - ys[i]);
    }
  }
  return { xs, ys, tx, ty, nx, ny, hw, ro, s, count, length, closed };
}

/** Segments per chunk of a path's index. */
const CHUNK = 32;

/** Circles around runs of CHUNK consecutive segments: x, y, radius. They say at a glance which ones are too far away. */
const chunksOf = new WeakMap<Float64Array, Float64Array>();

function pathChunks(p: Path): Float64Array {
  let c = chunksOf.get(p.xs);
  if (c) return c;
  const segs = p.closed ? p.count : p.count - 1;
  const n = Math.ceil(segs / CHUNK);
  c = new Float64Array(n * 3);
  for (let k = 0; k < n; k++) {
    const a = k * CHUNK;
    const b = Math.min(segs, a + CHUNK);
    const m = (a + b) >> 1;
    let r = 0;
    for (let i = a; i <= b; i++) r = Math.max(r, sq(p.xs[i % p.count] - p.xs[m]) + sq(p.ys[i % p.count] - p.ys[m]));
    c[k * 3] = p.xs[m];
    c[k * 3 + 1] = p.ys[m];
    c[k * 3 + 2] = Math.sqrt(r) + 1e-6;
  }
  chunksOf.set(p.xs, c);
  return c;
}

/** Closest point on a path: sample segment index, distance, signed lateral offset, distance along. */
export function projectOnPath(p: Path, x: number, y: number): { i: number; d: number; lat: number; along: number } {
  let best = { i: 0, d: Infinity, lat: 0, along: 0 };
  const segs = p.closed ? p.count : p.count - 1;
  const chunks = pathChunks(p);
  // The closest point is never further away than this. Skipping what is changes nothing about the result.
  let reach = Infinity;
  for (let k = 0; k < chunks.length; k += 3) reach = Math.min(reach, Math.sqrt(sq(chunks[k] - x) + sq(chunks[k + 1] - y)) + 1e-6);
  for (let k = 0; k < chunks.length; k += 3) {
    if (Math.sqrt(sq(chunks[k] - x) + sq(chunks[k + 1] - y)) - chunks[k + 2] > reach) continue;
    const end = Math.min(segs, (k / 3 + 1) * CHUNK);
    for (let i = (k / 3) * CHUNK; i < end; i++) {
      const j = (i + 1) % p.count;
      const ax = p.xs[i];
      const ay = p.ys[i];
      const dx = p.xs[j] - ax;
      const dy = p.ys[j] - ay;
      const L2 = dx * dx + dy * dy || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const cx = ax + dx * u;
      const cy = ay + dy * u;
      const d = dhypot(x - cx, y - cy);
      if (d < best.d) {
        const L = Math.sqrt(L2);
        const lat = ((x - ax) * -dy + (y - ay) * dx) / L;
        best = { i: u > 0.5 ? j : i, d, lat, along: p.s[i] + u * L };
      }
    }
    reach = Math.min(reach, best.d + 1e-6);
  }
  return best;
}

/** How far a point is inside a path's barrier corridor (> 0 = inside), using the local width. */
function insideCorridor(p: Path, x: number, y: number, extra = 0): boolean {
  const q = projectOnPath(p, x, y);
  return q.d < p.hw[q.i] + p.ro[q.i] + extra;
}

/**
 * Splits a barrier line into the runs outside `cut`. At each cut the run
 * ends exactly on the boundary (found by bisection), so barriers of the main
 * road and a side road meet without gaps.
 */
function cutLine(line: Vec2[], closed: boolean, cut: (p: Vec2) => boolean): Vec2[][] {
  const n = line.length;
  const inside = line.map(cut);
  if (!inside.some(Boolean)) return [line.slice()];
  const edge = (a: Vec2, b: Vec2): Vec2 => {
    // a is kept, b is cut.
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 24; k++) {
      const m = (lo + hi) / 2;
      const p = { x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m };
      if (cut(p)) hi = m;
      else lo = m;
    }
    return { x: a.x + (b.x - a.x) * lo, y: a.y + (b.y - a.y) * lo };
  };
  const runs: Vec2[][] = [];
  // Start right after a cut point so closed lines don't get split at index 0.
  const first = closed ? inside.findIndex(Boolean) : -1;
  const order: number[] = [];
  if (closed) for (let k = 1; k <= n; k++) order.push((first + k) % n);
  else for (let k = 0; k < n; k++) order.push(k);
  let cur: Vec2[] | null = null;
  let prev = closed ? first : -1;
  for (const i of order) {
    if (!inside[i]) {
      if (!cur) {
        cur = [];
        if (prev >= 0 && inside[prev]) cur.push(edge(line[i], line[prev]));
      }
      cur.push(line[i]);
    } else if (cur) {
      cur.push(edge(line[prev], line[i]));
      runs.push(cur);
      cur = null;
    }
    prev = i;
  }
  if (cur) runs.push(cur);
  return runs.filter((r) => r.length >= 2);
}

/** A cut-off corner is at least this wide, so a barrier piece fits right behind it. */
const BLUNT_END = 3.2;

/** Takes `d` metres off the end of a run. Returns the piece taken off, from the new end to the old one. */
function trimEnd(points: Vec2[], d: number): Vec2[] {
  const off = [points[points.length - 1]];
  let left = d;
  while (points.length > 1) {
    const a = points[points.length - 2];
    const b = points.pop()!;
    const l = dhypot(b.x - a.x, b.y - a.y);
    if (l > left) {
      const p = { x: b.x + ((a.x - b.x) * left) / l, y: b.y + ((a.y - b.y) * left) / l };
      points.push(p);
      off.unshift(p);
      break;
    }
    left -= l;
    off.unshift(a);
  }
  return off;
}

/** Cuts off the corner where barrier runs `a` and `b` meet, if they do. Returns the piece across and the outline cut off. */
function cutCorner(a: WallRun, b: WallRun, d: number): { across: WallRun; outline: Vec2[] } | null {
  for (const aStart of [false, true])
    for (const bStart of [false, true]) {
      const tip = a.points[aStart ? 0 : a.points.length - 1];
      const other = b.points[bStart ? 0 : b.points.length - 1];
      if (dhypot(tip.x - other.x, tip.y - other.y) > 0.5) continue;
      const trim = (run: WallRun, start: boolean, metres = d) => {
        if (start) run.points.reverse();
        const off = trimEnd(run.points, metres);
        if (start) run.points.reverse();
        return off;
      };
      let offA = trim(a, aStart);
      let offB = trim(b, bStart);
      let p = offA[0];
      let q = offB[0];
      while (dhypot(p.x - q.x, p.y - q.y) < BLUNT_END && a.points.length > 2 && b.points.length > 2) {
        const moreA = trim(a, aStart, 0.25);
        const moreB = trim(b, bStart, 0.25);
        offA = [...moreA, ...offA.slice(1)];
        offB = [...moreB, ...offB.slice(1)];
        p = offA[0];
        q = offB[0];
      }
      const outline = [...offA, ...offB.reverse()];
      // The road is where the tip was: always to the right of the new piece.
      if ((q.x - p.x) * (tip.y - p.y) - (q.y - p.y) * (tip.x - p.x) > 0) [p, q] = [q, p];
      return { across: { points: [p, q], closed: false, outwardLeft: true, outer: false, corner: true }, outline };
    }
  return null;
}

/** Distance from a point to the outline of a polygon, negative inside it. */
function polygonClearance(poly: Vec2[], x: number, y: number): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, dhypot(x - a.x - dx * u, y - a.y - dy * u));
    if (a.y > y !== b.y > y && x < a.x + (dx * (y - a.y)) / dy) inside = !inside;
  }
  return inside ? -best : best;
}

function offsetLine(p: Path, side: 1 | -1): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < p.count; i++) {
    const off = (p.hw[i] + p.ro[i]) * side;
    out.push({ x: p.xs[i] + p.nx[i] * off, y: p.ys[i] + p.ny[i] * off });
  }
  return out;
}

/** The wall of a blind alley: up its left side, round the end and back down the right side. */
function deadEndLine(p: Path): Vec2[] {
  const e = p.count - 1;
  const r = p.hw[e] + p.ro[e];
  const out = offsetLine(p, 1);
  const STEPS = 8;
  for (let k = 1; k < STEPS; k++) {
    const a = (Math.PI * k) / STEPS;
    const side = dcos(a) * r;
    const ahead = dsin(a) * r;
    out.push({ x: p.xs[e] + p.nx[e] * side + p.tx[e] * ahead, y: p.ys[e] + p.ny[e] * side + p.ty[e] * ahead });
  }
  return [...out, ...offsetLine(p, -1).reverse()];
}

/** The sample of a path closest to a point. */
export function closestSample(p: Path, x: number, y: number): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < p.count; i++) {
    const d = sq(p.xs[i] - x) + sq(p.ys[i] - y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** True if main sample i lies in the stretch a shortcut skips (exclusive of its ends). */
function inSpan(sc: Shortcut, i: number, count: number): boolean {
  const d = (i - sc.from + count) % count;
  return d > 0 && d < sc.span;
}

export function buildTrack(def: TrackDef): Track {
  const cp = (p: TrackPoint, hw: number, ro: number): CP => ({ x: p[0], y: p[1], w: p[2] ?? hw, r: p[3] ?? ro });
  const sampled = samplePoints(
    def.points.map((p) => cp(p, def.halfWidth, def.runoff)),
    true,
  );
  const main = makePath(sampled.pts, sampled.hw, sampled.ro, true);
  const { xs, ys, nx, ny, hw, ro, count } = main;

  let area = 0;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    area += xs[i] * ys[j] - xs[j] * ys[i];
  }
  const outerWall: "left" | "right" = area > 0 ? "right" : "left";

  // Side roads: from a main sample through the interior points back to a main sample.
  const at = (v: number | [number, number]) =>
    typeof v === "number" ? Math.floor((((v % 1) + 1) % 1) * count) % count : closestSample(main, v[0], v[1]);
  const shortcuts: Shortcut[] = (def.shortcuts ?? []).map((sd, index) => {
    const from = at(sd.from);
    const to = at(sd.to);
    const ro0 = sd.runoff ?? 0.4;
    // Leave and rejoin the main road tangentially, so the fork is drivable.
    const lead = 7;
    const pts: CP[] = [
      { x: xs[from], y: ys[from], w: sd.halfWidth, r: ro0 },
      { x: xs[from] + main.tx[from] * lead, y: ys[from] + main.ty[from] * lead, w: sd.halfWidth, r: ro0 },
      ...sd.points.map((p) => cp(p, sd.halfWidth, ro0)),
      { x: xs[to] - main.tx[to] * lead, y: ys[to] - main.ty[to] * lead, w: sd.halfWidth, r: ro0 },
      { x: xs[to], y: ys[to], w: sd.halfWidth, r: ro0 },
    ];
    const smp = samplePoints(pts, false);
    const path = makePath(smp.pts, smp.hw, smp.ro, false);
    const out: Shortcut = { ...path, def: sd, index, from, to, span: (to - from + count) % count, surface: sd.surface ?? "road" };
    if (sd.detour) {
      let k = path.count - 1;
      while (k > 0 && insideCorridor(main, path.xs[k], path.ys[k], 0.5)) k--;
      out.exit = { u: path.s[k] / path.length, sample: closestSample(main, path.xs[k], path.ys[k]) };
    }
    return out;
  });

  const deadEnds: DeadEnd[] = (def.deadEnds ?? []).map((d) => {
    const side = shortcuts.findIndex((sc) => sc.def.id === d.side);
    const parent = shortcuts[side];
    const sample = closestSample(parent, ...d.from);
    // All of it is runoff.
    const pts = d.points.map(([x, y, r]): CP => ({ x, y, w: 0, r: r ?? d.halfWidth }));
    const smp = samplePoints([{ ...pts[0], x: parent.xs[sample], y: parent.ys[sample] }, ...pts], false);
    return { ...makePath(smp.pts, smp.hw, smp.ro, false), def: d, side, sample };
  });

  // Barriers: offset lines on both sides, cut open where side roads pass.
  const leftWall = offsetLine(main, 1);
  const rightWall = offsetLine(main, -1);
  const wallRuns: WallRun[] = [];
  const inAnyShortcut = (p: Vec2) => shortcuts.some((sc) => insideCorridor(sc, p.x, p.y));
  for (const [line, left] of [
    [leftWall, true],
    [rightWall, false],
  ] as const) {
    const outer = (outerWall === "left") === left;
    const cutAny = shortcuts.length > 0 && line.some(inAnyShortcut);
    for (const pts of cutLine(line, true, inAnyShortcut)) {
      wallRuns.push({ points: pts, closed: !cutAny, outwardLeft: left, outer });
    }
  }
  const mainRuns = wallRuns.slice();
  const pits = shortcuts.filter((sc) => sc.def.pit);
  const besidePit = (p: Vec2) => !pits.some((sc) => insideCorridor(sc, p.x, p.y));
  const pitGates = pits.length ? [leftWall, rightWall].flatMap((line) => cutLine(line, true, besidePit)) : [];
  const cutCorners: Vec2[][] = [];
  for (const sc of shortcuts) {
    const inMain = (p: Vec2) => insideCorridor(main, p.x, p.y, -0.05);
    const others = (p: Vec2) => shortcuts.some((o) => o !== sc && insideCorridor(o, p.x, p.y)) || deadEnds.some((d) => insideCorridor(d, p.x, p.y));
    for (const [line, left] of [
      [offsetLine(sc, 1), true],
      [offsetLine(sc, -1), false],
    ] as const) {
      for (const pts of cutLine(line, false, (p) => inMain(p) || others(p))) {
        const run: WallRun = { points: pts, closed: false, outwardLeft: left, outer: false, oldFence: sc.def.oldFence };
        wallRuns.push(run);
        if (!sc.def.cutCorners) continue;
        for (const m of mainRuns) {
          // One corner at each end of the side road.
          for (let k = 0; k < 2 && !m.closed; k++) {
            const c = cutCorner(m, run, sc.def.cutCorners);
            if (!c) break;
            wallRuns.push(c.across);
            cutCorners.push(c.outline);
          }
        }
      }
    }
  }
  for (const d of deadEnds)
    for (const points of cutLine(deadEndLine(d), false, (p) => insideCorridor(shortcuts[d.side], p.x, p.y)))
      wallRuns.push({ points, closed: false, outwardLeft: true, outer: false, hidden: true });
  const walls: WallSegment[] = [];
  for (const run of wallRuns) {
    const n = run.points.length;
    const segs = run.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = run.points[i];
      const b = run.points[(i + 1) % n];
      walls.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
    }
  }

  // Checkpoint gates span barrier to barrier, never inside a stretch a shortcut skips.
  // Beside a pit lane they reach across that, too, so nothing is missed in it.
  const gates: Gate[] = [];
  for (let k = 0; k < def.checkpointCount; k++) {
    let i = Math.floor((k * count) / def.checkpointCount);
    for (const sc of shortcuts) if (!sc.def.pit && inSpan(sc, i, count)) i = (sc.to + 3) % count;
    if (gates.some((g) => g.sample === i)) continue;
    let left = hw[i] + ro[i] + 1;
    let right = left;
    for (const sc of shortcuts) {
      if (!sc.def.pit || !inSpan(sc, i, count)) continue;
      const q = projectOnPath(sc, xs[i], ys[i]);
      const lat = (sc.xs[q.i] - xs[i]) * nx[i] + (sc.ys[q.i] - ys[i]) * ny[i];
      const reach = Math.abs(lat) + sc.hw[q.i] + sc.ro[q.i] + 1;
      if (lat > 0) left = Math.max(left, reach);
      else right = Math.max(right, reach);
    }
    gates.push({
      sample: i,
      a: { x: xs[i] + nx[i] * left, y: ys[i] + ny[i] * left },
      b: { x: xs[i] - nx[i] * right, y: ys[i] - ny[i] * right },
    });
  }
  gates.sort((a, b) => a.sample - b.sample);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const run of wallRuns)
    for (const p of run.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }

  const grid = new SpatialGrid(8);
  const track: Track = {
    ...main,
    def,
    spacing: main.length / count,
    gates,
    walls,
    wallRuns,
    leftWall,
    rightWall,
    outerWall,
    shortcuts,
    deadEnds: [],
    pitGates,
    cutCorners,
    props: [],
    blocked: new Array(count).fill(null),
    islands: [],
    zones: [],
    grid,
    closedGrid: grid,
    bounds: { minX, minY, maxX, maxY },
  };

  track.zones = (def.zones ?? []).map((z) => {
    const p = resolvePlacement(track, z);
    return { surface: z.surface, look: z.look, x: p.x, y: p.y, rx: z.rx, ry: z.ry ?? z.rx, rot: (z.rot ?? 0) + p.baseYaw };
  });
  track.props = placeProps(track);
  if (deadEnds.length) {
    // Cut out of the finished scenery, so everything else stays where it is.
    track.deadEnds = deadEnds;
    const margin = def.scatter?.margin ?? 0;
    const clear = (p: PlacedProp) => deadEnds.every((d) => pathClearance(d, p.x, p.y) >= margin + propExtent(p.kind, p.scale));
    track.props = track.props.filter((p) => p.reachable || clear(p));
    for (const p of deadEnds.flatMap((d) => d.def.screen)) {
      const pos = resolvePlacement(track, p);
      track.props.push(makeProp(p.kind, pos.x, pos.y, (p.yaw ?? 0) + pos.baseYaw, propScale(p.kind, p.scale), false));
    }
  }
  // Fixed islands only: loose ones move, the world keeps track of those.
  track.islands = track.props.filter((p) => p.island && !p.dynamic).flatMap((p) => p.colliders);
  track.blocked = islandRanges(track, track.islands);
  if (pitGates.length) track.closedGrid = new SpatialGrid(8);
  for (const grid of new Set([track.grid, track.closedGrid])) {
    for (const w of walls) grid.addWall(w);
    for (const p of track.props) if (!p.dynamic) for (const c of p.colliders) grid.addCircle(c);
  }
  for (const line of pitGates) for (let i = 1; i < line.length; i++) track.closedGrid.addWall({ ax: line[i - 1].x, ay: line[i - 1].y, bx: line[i].x, by: line[i].y });
  return track;
}

/** Lateral ranges the given obstacles occupy near every main sample (for the computer drivers). */
export function islandRanges(t: Track, circles: StaticCircle[]): ([number, number][] | null)[] {
  const out: ([number, number][] | null)[] = new Array(t.count).fill(null);
  {
    for (const c of circles) {
      for (let i = 0; i < t.count; i++) {
        const vx = c.x - t.xs[i];
        const vy = c.y - t.ys[i];
        if (Math.abs(vx) > 30 || Math.abs(vy) > 30) continue;
        const along = vx * t.tx[i] + vy * t.ty[i];
        if (Math.abs(along) > c.r + 4) continue;
        const lat = vx * t.nx[i] + vy * t.ny[i];
        if (Math.abs(lat) > t.hw[i] + c.r + 2) continue;
        const pad = c.r + 2.4;
        (out[i] ??= []).push([lat - pad, lat + pad]);
      }
    }
  }
  // Merge overlapping ranges.
  return out.map((r) => {
    if (!r) return null;
    r.sort((a, b) => a[0] - b[0]);
    const m: [number, number][] = [];
    for (const x of r) {
      const last = m[m.length - 1];
      if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]);
      else m.push([x[0], x[1]]);
    }
    return m;
  });
}

/** Absolute position for a placement, plus the road direction there (for relative ones). */
export function resolvePlacement(t: Track, p: Placement): { x: number; y: number; baseYaw: number } {
  if (p.t !== undefined) {
    const i = Math.floor((((p.t % 1) + 1) % 1) * t.count) % t.count;
    const off = p.off ?? 0;
    return {
      x: t.xs[i] + t.nx[i] * off,
      y: t.ys[i] + t.ny[i] * off,
      baseYaw: datan2(t.ty[i], t.tx[i]),
    };
  }
  return { x: p.x ?? 0, y: p.y ?? 0, baseYaw: 0 };
}

/** Distance from a point to the centreline (brute force, build time only). */
export function distanceToCentreline(t: Track, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < t.count; i++) {
    const d = sq(t.xs[i] - x) + sq(t.ys[i] - y);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** How far a point is from the barriers of a path. Negative = inside them. */
function pathClearance(p: Path, x: number, y: number): number {
  const q = projectOnPath(p, x, y);
  return q.d - (p.hw[q.i] + p.ro[q.i]);
}

/**
 * How far a point is from the drivable area (road + runoff of the main loop
 * and all side roads, blind alleys and cut-off corners included). Negative = inside it.
 */
export function corridorClearance(t: Track, x: number, y: number): number {
  let best = Infinity;
  for (const p of [t as Path, ...t.shortcuts, ...t.deadEnds]) best = Math.min(best, pathClearance(p, x, y));
  for (const c of t.cutCorners) best = Math.min(best, polygonClearance(c, x, y));
  return best;
}

/** How far a point is from any road surface (main or side road). Negative = on a road. */
export function roadClearance(t: Track, x: number, y: number): number {
  let best = Infinity;
  for (const p of [t as Path, ...t.shortcuts]) {
    const q = projectOnPath(p, x, y);
    best = Math.min(best, q.d - p.hw[q.i]);
  }
  return best;
}

function makeProp(
  kind: PropKind,
  x: number,
  y: number,
  yaw: number,
  scale: number,
  reachable: boolean,
  island = false,
): PlacedProp {
  const c = dcos(yaw);
  const s = dsin(yaw);
  const colliders = PROP_SHAPES[kind].map(([lx, ly, r]) => ({
    x: x + (lx * c - ly * s) * scale,
    y: y + (lx * s + ly * c) * scale,
    r: r * scale,
  }));
  const solid = colliders.length > 0;
  return { kind, x, y, yaw, scale, colliders, solid, reachable, island, dynamic: isDynamic({ kind, reachable, solid }) };
}

function placeProps(t: Track): PlacedProp[] {
  const def = t.def;
  const out: PlacedProp[] = [];
  for (const p of def.props ?? []) {
    const pos = resolvePlacement(t, p);
    const yaw = (p.yaw ?? 0) + pos.baseYaw;
    const scale = propScale(p.kind, p.scale);
    const reachable = corridorClearance(t, pos.x, pos.y) < propExtent(p.kind, scale) + 0.5;
    out.push(makeProp(p.kind, pos.x, pos.y, yaw, scale, reachable, p.island ?? false));
  }
  const sc = def.scatter;
  if (!sc) return out;
  const rng = mulberry32(sc.seed);
  const [smin, smax] = sc.scale ?? [0.8, 1.3];
  const pick = (kinds: PropKind[]) => kinds[Math.floor(rng() * kinds.length)];
  const clearOf = (x: number, y: number, ext: number) =>
    !out.some((o) => o.solid && dhypot(o.x - x, o.y - y) < ext + propExtent(o.kind, o.scale) + 1.2);

  // Obstacles in the runoff zone, never on a road, kept away from the start grid and side roads.
  const placeRunoff = (kinds: PropKind[], count: number, rnd: () => number) => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < 5000) {
      const i = Math.floor(rnd() * t.count);
      if (i < 12 || i > t.count - 25) continue;
      const kind = kinds[Math.floor(rnd() * kinds.length)];
      const scale = propScale(kind, smin + rnd() * (smax - smin));
      const ext = propExtent(kind, scale);
      const side = rnd() < 0.5 ? 1 : -1;
      const lo = t.hw[i] + 1.2 + ext;
      const hi = t.hw[i] + t.ro[i] - ext - 0.3;
      if (hi <= lo) continue;
      const off = lo + rnd() * (hi - lo);
      const x = t.xs[i] + t.nx[i] * off * side;
      const y = t.ys[i] + t.ny[i] * off * side;
      // Must not reach any road (tight curves, side roads) or other props.
      if (roadClearance(t, x, y) < 1 + ext) continue;
      if (t.shortcuts.some((s) => projectOnPath(s, x, y).d < s.hw[0] + s.ro[0] + ext + 2)) continue;
      if (!clearOf(x, y, ext)) continue;
      const yaw = datan2(t.ty[i], t.tx[i]) + (rnd() - 0.5) * 0.6;
      out.push(makeProp(kind, x, y, yaw, scale, true));
      placed++;
    }
  };
  placeRunoff(sc.kinds, sc.runoffObstacles, rng);

  // Decoration outside the barriers.
  const decor = sc.decorKinds ?? sc.kinds;
  const pad = 70;
  // Everything placed so far by square, so thousands of trees do not all have to be compared with each other.
  const CELL = 24;
  const cells = new Map<string, PlacedProp[]>();
  let widest = 0;
  const cell = (v: number) => Math.floor(v / CELL);
  const note = (o: PlacedProp) => {
    const key = `${cell(o.x)}:${cell(o.y)}`;
    const list = cells.get(key);
    if (list) list.push(o);
    else cells.set(key, [o]);
    widest = Math.max(widest, propExtent(o.kind, o.scale));
  };
  out.forEach(note);
  const taken = (x: number, y: number, ext: number) => {
    const reach = ext + widest + 0.6;
    for (let cx = cell(x - reach); cx <= cell(x + reach); cx++)
      for (let cy = cell(y - reach); cy <= cell(y + reach); cy++)
        if (cells.get(`${cx}:${cy}`)?.some((o) => dhypot(o.x - x, o.y - y) < ext + propExtent(o.kind, o.scale) + 0.6)) return true;
    return false;
  };
  const beside: Path[] = [t, ...t.shortcuts.filter((s) => s.def.detour)];
  const samples = beside.reduce((n, p) => n + p.count, 0);
  let placed = 0;
  let guard = 0;
  while (placed < sc.outside && guard++ < sc.outside * 30) {
    let x: number;
    let y: number;
    if (sc.band) {
      let i = Math.floor(rng() * samples);
      // Along the main road, then along the detours.
      const p = beside.find((q) => i < q.count || ((i -= q.count), false))!;
      const off = (p.hw[i] + p.ro[i] + sc.margin + rng() * rng() * sc.band) * (rng() < 0.5 ? 1 : -1);
      x = p.xs[i] + p.nx[i] * off;
      y = p.ys[i] + p.ny[i] * off;
    } else {
      x = t.bounds.minX - pad + rng() * (t.bounds.maxX - t.bounds.minX + pad * 2);
      y = t.bounds.minY - pad + rng() * (t.bounds.maxY - t.bounds.minY + pad * 2);
    }
    const kind = pick(decor);
    const scale = propScale(kind, smin + rng() * (smax - smin) * 1.4);
    const ext = propExtent(kind, scale);
    if (corridorClearance(t, x, y) < sc.margin + ext) continue;
    if (taken(x, y, ext)) continue;
    out.push(makeProp(kind, x, y, rng() * Math.PI * 2, scale, false));
    note(out[out.length - 1]);
    placed++;
  }
  // Loose things last, with their own dice, so the rest of the layout stays put.
  [sc.loose ?? []].flat().forEach((lz, g) => {
    if (!lz.onRoad) placeRunoff(lz.kinds, lz.count, mulberry32(sc.seed + 977 + g * 131));
    if (lz.onRoad) {
      const rnd = mulberry32(sc.seed + 977 + g * 131);
      let placed = 0;
      let guard = 0;
      while (placed < lz.count && guard++ < 5000) {
        const i = Math.floor(rnd() * t.count);
        if (i < 15 || i > t.count - 25) continue;
        const kind = lz.kinds[Math.floor(rnd() * lz.kinds.length)];
        const scale = propScale(kind, smin + rnd() * (smax - smin));
        const ext = propExtent(kind, scale);
        const side = rnd() < 0.5 ? 1 : -1;
        // Hugging one edge, so a car always fits past on the other side.
        const off = (t.hw[i] - ext - 0.2 - rnd() * 1.2) * side;
        if (t.hw[i] + Math.abs(off) - ext < 2 * 1.9 + 2) continue;
        const x = t.xs[i] + t.nx[i] * off;
        const y = t.ys[i] + t.ny[i] * off;
        if (t.shortcuts.some((s) => projectOnPath(s, x, y).d < s.hw[0] + s.ro[0] + ext + 6)) continue;
        if (t.zones.some((z) => dhypot(z.x - x, z.y - y) < Math.max(z.rx, z.ry) + ext + 2)) continue;
        if (out.some((o) => o.solid && o.reachable && dhypot(o.x - x, o.y - y) < ext + propExtent(o.kind, o.scale) + 6)) continue;
        out.push(makeProp(kind, x, y, datan2(t.ty[i], t.tx[i]) + (rnd() - 0.5) * 2, scale, true, true));
        placed++;
      }
    }
  });
  return out;
}

/** The zone (puddle, soap…) at a point, if any. Later zones win. */
export function zoneAt(t: Track, x: number, y: number): Zone | null {
  let hit: Zone | null = null;
  for (const z of t.zones) {
    const dx = x - z.x;
    const dy = y - z.y;
    const c = dcos(-z.rot);
    const s = dsin(-z.rot);
    const lx = (dx * c - dy * s) / z.rx;
    const ly = (dx * s + dy * c) / z.ry;
    if (lx * lx + ly * ly <= 1) hit = z;
  }
  return hit;
}

/** Nearest centreline sample, searched locally around a hint index (cheap per tick). */
export function nearestSample(t: Track, x: number, y: number, hint = -1): number {
  if (hint < 0) return closestSample(t, x, y);
  let best = hint;
  let bd = sq(t.xs[hint] - x) + sq(t.ys[hint] - y);
  const R = 24;
  for (let k = -R; k <= R; k++) {
    const i = (hint + k + t.count) % t.count;
    const d = sq(t.xs[i] - x) + sq(t.ys[i] - y);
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
  return datan2(t.ty[i], t.tx[i]);
}

/**
 * If (x, y) is on a side road (inside its barriers but outside the main
 * road's), which one and where: `u` = 0..1 along it, `lat` = lateral offset.
 */
export function shortcutAt(t: Track, x: number, y: number, mainHint: number): { sc: Shortcut; u: number; lat: number } | null {
  if (!t.shortcuts.length) return null;
  const i = nearestSample(t, x, y, mainHint);
  if (dhypot(t.xs[i] - x, t.ys[i] - y) <= t.hw[i] + t.ro[i] + 0.5) return null;
  for (const sc of t.shortcuts) {
    const q = projectOnPath(sc, x, y);
    if (q.d <= sc.hw[q.i] + sc.ro[q.i] + 0.5) return { sc, u: q.along / sc.length, lat: q.lat };
  }
  return null;
}

/** The blind alley a point is in, if any. Where it opens into the side road, that one counts. */
export function deadEndAt(t: Track, x: number, y: number): DeadEnd | null {
  return t.deadEnds.find((d) => pathClearance(d, x, y) <= 0.5 && !insideCorridor(t.shortcuts[d.side], x, y, 0.5)) ?? null;
}

/** Main-loop sample that corresponds to a position `u` along a side road. */
export function shortcutToMain(t: Track, sc: Shortcut, u: number): number {
  // Coming back at an angle, it reaches the main road well before `to`: no jump back there.
  const span = sc.exit ? (sc.exit.sample - sc.from + t.count) % t.count : sc.span;
  return (sc.from + Math.round(Math.max(0, Math.min(1, u / (sc.exit?.u ?? 1))) * span)) % t.count;
}

/** Track id plus layout version, as stored with a record. Records of all versions count alike. */
export function trackKey(def: Pick<TrackDef, "id" | "version">): string {
  return def.version ? `${def.id}@${def.version}` : def.id;
}

/** The track a stored key belongs to, whatever its version. */
export function trackOfKey(key: string): string {
  return key.split("@")[0];
}

/** Whether a grand prix race here has a fuel stop. */
export function hasPitLane(def: Pick<TrackDef, "shortcuts">): boolean {
  return def.shortcuts?.some((s) => s.pit) ?? false;
}
