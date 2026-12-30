import { closestSample, corridorClearance, projectOnPath, type Track, type Vec2 } from "@mini-racer/sim";

/**
 * Building plots beside a race track: where a box may stand without reaching
 * into the drivable corridor, the water or its neighbours. Pure data (no
 * Three.js), shared by the towns around Monaco and Beach-City.
 */

/** Metres from the water: positive on land, negative on the sea. */
export type Land = (x: number, y: number) => number;

/** Circles covering the water near the track, for planners that only know circles to keep out of. */
export function seaCircles(t: Track, land: Land): Circle[] {
  const out: Circle[] = [];
  const step = 12;
  for (let x = t.bounds.minX - 70; x < t.bounds.maxX + 70; x += step)
    for (let y = t.bounds.minY - 70; y < t.bounds.maxY + 70; y += step) if (land(x, y) < 5) out.push({ x, y, r: step * 0.72 });
  return out;
}

/** A box seen from above: centre, direction of its long side, size. */
export interface Block {
  x: number;
  y: number;
  yaw: number;
  /** Along `yaw`. */
  w: number;
  d: number;
  h: number;
}

/** Nothing closer to the barrier than this: the barrier pieces and fences stand there. */
export const BARRIER_SPACE = 2.2;

function corners(b: Block, pad = 0): Vec2[] {
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const hw = b.w / 2 + pad;
  const hd = b.d / 2 + pad;
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => ({ x: b.x + u * hw * c - v * hd * s, y: b.y + u * hw * s + v * hd * c }));
}

/** Points along the outline and the centre: enough to test a block against curves. */
export function outline(b: Block): Vec2[] {
  const cs = corners(b);
  const out: Vec2[] = [{ x: b.x, y: b.y }];
  cs.forEach((a, i) => {
    const e = cs[(i + 1) % 4];
    const n = Math.max(2, Math.ceil(Math.hypot(e.x - a.x, e.y - a.y) / 4));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((e.x - a.x) * k) / n, y: a.y + ((e.y - a.y) * k) / n });
  });
  return out;
}

/** Separating axes: do two boxes (the first one padded) overlap? */
export function overlaps(a: Block, b: Block, pad: number): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2 + pad * 1.5) return false;
  const A = corners(a, pad);
  const B = corners(b);
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const span = (ps: Vec2[]) => {
      const v = ps.map((p) => p.x * c + p.y * s);
      return [Math.min(...v), Math.max(...v)];
    };
    const [a0, a1] = span(A);
    const [b0, b1] = span(B);
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

export type Circle = { x: number; y: number; r: number };

/** Hands out building plots: off the corridor, off the water, off each other and off `clearings`. */
export function plots(t: Track, land: Land, taken: Block[], clearings: Circle[]) {
  const free = (b: Block, clearance: number, shore: number, gap: number) =>
    !taken.some((o) => overlaps(b, o, gap)) &&
    !clearings.some((c) => Math.hypot(c.x - b.x, c.y - b.y) < c.r + Math.hypot(b.w, b.d) / 2) &&
    outline(b).every((p) => land(p.x, p.y) > shore && corridorClearance(t, p.x, p.y) > clearance);
  const add = (list: Block[], b: Block, clearance: number, shore: number, gap: number) => {
    if (!free(b, clearance, shore, gap)) return;
    taken.push(b);
    list.push(b);
  };
  return { free, add };
}

/** A moored or anchored boat; `yaw` points to the bow. */
export interface Boat {
  x: number;
  y: number;
  yaw: number;
  s: number;
  kind: number;
}

/** What belongs to the race itself: garages along the pit lane, and the grandstands. */
export interface RaceSite {
  garages: Block[];
  stands: Block[];
}

/** A row of grandstands beside the road between two points, on its left (1) or right (-1), `back` metres further away than needed. */
export type StandRow = [from: [number, number], to: [number, number], side: 1 | -1, back?: number];

/** Garages wherever there is room behind the pit lane (seen from the main road), then the grandstands; both keep off `taken` and `keepOut`. */
export function planRaceSite(t: Track, land: Land, taken: Block[], rows: StandRow[], keepOut: Circle[] = []): RaceSite {
  const { add } = plots(t, land, [...taken], keepOut);

  const garages: Block[] = [];
  const pit = t.shortcuts.find((s) => s.def.pit);
  if (pit) {
    const mid = pit.count >> 1;
    // Their doors face the pit lane: on its left they are turned round.
    const left = projectOnPath(t, pit.xs[mid], pit.ys[mid]).lat > 0;
    const side = left ? 1 : -1;
    for (let k = 20; k < pit.count - 30; k += 3) {
      const off = pit.hw[k] + pit.ro[k] + BARRIER_SPACE + 3;
      add(garages, { x: pit.xs[k] + pit.nx[k] * off * side, y: pit.ys[k] + pit.ny[k] * off * side, yaw: Math.atan2(pit.ty[k], pit.tx[k]) + (left ? Math.PI : 0), w: 5.9, d: 6, h: 5 }, BARRIER_SPACE - 0.4, 1, -0.3);
    }
  }

  const stands: Block[] = [];
  for (const [from, to, side, back = 0] of rows) {
    const a = closestSample(t, ...from);
    const span = (closestSample(t, ...to) - a + t.count) % t.count;
    for (let k = 0; k <= span; k += 5) {
      const i = (a + k) % t.count;
      const off = (t.hw[i] + t.ro[i] + BARRIER_SPACE + 3.6 + back) * side;
      // The seats are on the left of the block, so it runs against the road on the other side.
      const yaw = Math.atan2(t.ty[i], t.tx[i]) + (side > 0 ? Math.PI : 0);
      add(stands, { x: t.xs[i] + t.nx[i] * off, y: t.ys[i] + t.ny[i] * off, yaw, w: 9.6, d: 6.4, h: 5 }, BARRIER_SPACE - 0.4, 1.2, -0.2);
    }
  }
  return { garages, stands };
}

/** Rows of circles covering blocks, for planners that only know circles. */
export function blockCircles(blocks: Block[]): Circle[] {
  return blocks.flatMap((b) => {
    // A row of circles along the long side.
    const n = Math.max(1, Math.round(b.w / b.d));
    return Array.from({ length: n }, (_, k) => {
      const u = ((k + 0.5) / n - 0.5) * b.w;
      return { x: b.x + Math.cos(b.yaw) * u, y: b.y + Math.sin(b.yaw) * u, r: Math.hypot(b.w / n, b.d) / 2 + 0.5 };
    });
  });
}
