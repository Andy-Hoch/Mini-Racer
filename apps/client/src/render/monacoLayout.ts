import { closestSample, corridorClearance, mulberry32, type Track, type Vec2 } from "@mini-racer/sim";

/**
 * Where things stand in Monaco: the harbour, the houses, the grandstands, the
 * boats. Pure data (no Three.js), so it can be tested. Nothing here collides,
 * and nothing reaches into the drivable corridor.
 */

/** The quay, clockwise around the water; beyond the last points lies the open sea. */
const QUAY: [number, number][] = [
  [620, 520], [330, 330], [246, 226], [228, 180], [220, 142], [211, 110], [196, 82], [176, 58], [150, 36], [122, 18],
  [92, 4], [62, -6], [38, -14], [16, -25], [-8, -29], [-40, -29], [-84, -36], [-104, -46], [-113, -62], [-114, -80],
  // The platform with the swimming pool.
  [-104, -96], [-68, -102], [-64, -140], [-68, -182], [-96, -188],
  [-99, -202], [-88, -217], [-72, -229], [-54, -243], [-50, -262], [-62, -284], [-40, -300],
  // The rock on the far side of the harbour, then open sea.
  [40, -318], [160, -330], [420, -420], [900, -420], [900, 520],
];

/** Metres from the water: positive on land, negative on the sea. */
export function landDistance(x: number, y: number): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = QUAY.length - 1; i < QUAY.length; j = i++) {
    const [ax, ay] = QUAY[j];
    const [bx, by] = QUAY[i];
    const dx = bx - ax;
    const dy = by - ay;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - dx * u, y - ay - dy * u));
    if (ay > y !== by > y && x < ax + (dx * (y - ay)) / dy) inside = !inside;
  }
  return inside ? -best : best;
}

/** Circles covering the water near the track, for planners that only know circles to keep out of. */
export function seaCircles(t: Track): Circle[] {
  const out: Circle[] = [];
  const step = 12;
  for (let x = t.bounds.minX - 70; x < t.bounds.maxX + 70; x += step)
    for (let y = t.bounds.minY - 70; y < t.bounds.maxY + 70; y += step) if (landDistance(x, y) < 5) out.push({ x, y, r: step * 0.72 });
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

export type LandmarkKind = "casino" | "hotel" | "chapel" | "pool";

export interface CityPlan {
  houses: Block[];
  landmarks: (Block & { kind: LandmarkKind })[];
  /** Grandstand sections; the seats face the track (to the left of `yaw`). */
  stands: Block[];
  /** Garage boxes along the pit lane; the doors face it (to the left of `yaw`). */
  garages: Block[];
  palms: { x: number; y: number; s: number; rot: number }[];
  /** Moored and anchored boats; `yaw` points to the bow. */
  boats: { x: number; y: number; yaw: number; s: number; kind: number }[];
}

const LANDMARKS: (Block & { kind: LandmarkKind })[] = [
  { kind: "casino", x: 128, y: 126, yaw: 1.25, w: 40, d: 20, h: 13 },
  { kind: "hotel", x: 171, y: 128, yaw: 1.2, w: 44, d: 15, h: 17 },
  { kind: "chapel", x: -166, y: 18, yaw: -0.6, w: 13, d: 8, h: 9 },
  { kind: "pool", x: -87, y: -142, yaw: Math.PI / 2, w: 50, d: 26, h: 1 },
];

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

type Circle = { x: number; y: number; r: number };

/** Hands out building plots: off the corridor, off the water, off each other and off `clearings`. */
function plots(t: Track, taken: Block[], clearings: Circle[]) {
  const free = (b: Block, clearance: number, shore: number, gap: number) =>
    !taken.some((o) => overlaps(b, o, gap)) &&
    !clearings.some((c) => Math.hypot(c.x - b.x, c.y - b.y) < c.r + Math.hypot(b.w, b.d) / 2) &&
    outline(b).every((p) => landDistance(p.x, p.y) > shore && corridorClearance(t, p.x, p.y) > clearance);
  const add = (list: Block[], b: Block, clearance: number, shore: number, gap: number) => {
    if (!free(b, clearance, shore, gap)) return;
    taken.push(b);
    list.push(b);
  };
  return { free, add };
}

const raceSites = new WeakMap<Track, { garages: Block[]; stands: Block[] }>();

/** What belongs to the race itself has first pick: garages along the pit lane, and the grandstands. */
function planRaceSite(t: Track): { garages: Block[]; stands: Block[] } {
  const known = raceSites.get(t);
  if (known) return known;
  const { add } = plots(t, [...LANDMARKS], []);

  // Garages along the pit lane, wherever there is room behind it.
  const garages: Block[] = [];
  const pit = t.shortcuts.find((s) => s.def.pit);
  if (pit)
    for (let k = 20; k < pit.count - 30; k += 3) {
      const off = pit.hw[k] + pit.ro[k] + BARRIER_SPACE + 3;
      add(garages, { x: pit.xs[k] - pit.nx[k] * off, y: pit.ys[k] - pit.ny[k] * off, yaw: Math.atan2(pit.ty[k], pit.tx[k]), w: 5.9, d: 6, h: 5 }, BARRIER_SPACE - 0.4, 1, -0.3);
    }

  // Grandstands: start, harbour straight, swimming pool, Rascasse.
  const stands: Block[] = [];
  const along = (from: [number, number], to: [number, number], side: 1 | -1) => {
    const a = closestSample(t, ...from);
    const span = (closestSample(t, ...to) - a + t.count) % t.count;
    for (let k = 0; k <= span; k += 5) {
      const i = (a + k) % t.count;
      const off = (t.hw[i] + t.ro[i] + BARRIER_SPACE + 3.6) * side;
      // The seats are on the left of the block, so it runs against the road on the other side.
      const yaw = Math.atan2(t.ty[i], t.tx[i]) + (side > 0 ? Math.PI : 0);
      add(stands, { x: t.xs[i] + t.nx[i] * off, y: t.ys[i] + t.ny[i] * off, yaw, w: 9.6, d: 6.4, h: 5 }, BARRIER_SPACE - 0.4, 1.2, -0.2);
    }
  };
  along([-160, -145], [-166, -60], 1);
  along([-20, -10.5], [-105, -19.5], 1);
  along([-122, -112], [-113.5, -160], 1);
  along([-118, -195], [-96, -235], 1);

  const site = { garages, stands };
  raceSites.set(t, site);
  return site;
}

/** Circles around landmarks, garages and grandstands: scenes and moving things keep out of them. */
export function builtCircles(t: Track): Circle[] {
  const { garages, stands } = planRaceSite(t);
  return [...LANDMARKS, ...garages, ...stands].flatMap((b) => {
    // A row of circles along the long side.
    const n = Math.max(1, Math.round(b.w / b.d));
    return Array.from({ length: n }, (_, k) => {
      const u = ((k + 0.5) / n - 0.5) * b.w;
      return { x: b.x + Math.cos(b.yaw) * u, y: b.y + Math.sin(b.yaw) * u, r: Math.hypot(b.w / n, b.d) / 2 + 0.5 };
    });
  });
}

/** Plans the whole town around a track. `clearings`: circles already taken by scenes and moving things. */
export function planCity(t: Track, clearings: Circle[] = []): CityPlan {
  const rng = mulberry32(1929);
  const { garages, stands } = planRaceSite(t);
  const { free, add } = plots(t, [...LANDMARKS, ...garages, ...stands], clearings);

  // Houses in rows along the road, the ones behind taller, like up the hillside.
  const houses: Block[] = [];
  const infield = (side: number) => (t.outerWall === "left" ? side < 0 : side > 0);
  for (let row = 0; row < 8; row++)
    for (let i = (row * 3) % 7; i < t.count; i += 7)
      for (const side of [1, -1]) {
        const w = 11 + rng() * 6;
        const d = 9 + rng() * 3;
        const off = (t.hw[i] + t.ro[i] + BARRIER_SPACE + 2 + d / 2 + row * 15 + rng() * 1.5) * side;
        const x = t.xs[i] + t.nx[i] * off;
        const y = t.ys[i] + t.ny[i] * off;
        const near = corridorClearance(t, x, y) - d / 2;
        const top = infield(side) ? 14 : 27;
        // Low next to the road, so nothing hides it from above.
        const h = Math.min(top, 6 + rng() * 3 + Math.max(0, near - 5) * 0.28 + (row ? rng() * 5 : 0));
        // Front doors to the street: the long side runs along it, the front to the left of `yaw`.
        const yaw = Math.atan2(t.ty[i], t.tx[i]) + (side > 0 ? Math.PI : 0);
        add(houses, { x, y, yaw, w, d, h: Math.round(h / 3) * 3 }, BARRIER_SPACE + 1.2, 9, 2.2);
      }

  // Palms on the harbour front, in front of the casino and between the houses.
  const palms: CityPlan["palms"] = [];
  for (let guard = 0; guard < 2600 && palms.length < 150; guard++) {
    const i = Math.floor(rng() * t.count);
    const off = (t.hw[i] + t.ro[i] + 4.4 + rng() * rng() * 26) * (rng() < 0.6 ? 1 : -1);
    const x = t.xs[i] + t.nx[i] * off;
    const y = t.ys[i] + t.ny[i] * off;
    const dot = { x, y, yaw: 0, w: 2, d: 2, h: 7 };
    if (palms.some((p) => Math.hypot(p.x - x, p.y - y) < 6) || !free(dot, 3.2, 1.6, 0.8)) continue;
    palms.push({ x, y, s: 0.8 + rng() * 0.4, rot: rng() * 6.28 });
  }

  // Boats: moored stern first along the quay, bigger ones at anchor.
  const boats: CityPlan["boats"] = [];
  const moor = (x: number, y: number, yaw: number, s: number) => {
    const L = 8 * s;
    for (const k of [-0.5, 0, 0.5]) {
      const px = x + Math.cos(yaw) * L * k;
      const py = y + Math.sin(yaw) * L * k;
      if (landDistance(px, py) > -1 || corridorClearance(t, px, py) < 4) return;
      if (clearings.some((c) => Math.hypot(c.x - px, c.y - py) < c.r + 2.5 * s)) return;
    }
    if (boats.some((b) => Math.hypot(b.x - x, b.y - y) < 2.7 * (b.s + s))) return;
    boats.push({ x, y, yaw, s, kind: Math.floor(rng() * 3) });
  };
  for (let i = 1; i < QUAY.length - 5; i++) {
    const [ax, ay] = QUAY[i];
    const [bx, by] = QUAY[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    let nx = -(by - ay) / len;
    let ny = (bx - ax) / len;
    if (landDistance((ax + bx) / 2 + nx, (ay + by) / 2 + ny) > 0) [nx, ny] = [-nx, -ny];
    for (let s = 2.5; s < len; s += 6) {
      const size = 0.9 + rng() * 0.8;
      if (rng() < 0.12) continue;
      const out = 1.6 + 4 * size;
      const x = ax + ((bx - ax) * s) / len + nx * out;
      const y = ay + ((by - ay) * s) / len + ny * out;
      moor(x, y, Math.atan2(ny, nx), size);
    }
  }
  const moored = boats.length;
  for (let guard = 0; guard < 400 && boats.length < moored + 34; guard++) {
    const x = -90 + rng() * 380;
    const y = -290 + rng() * 420;
    // At anchor they all swing with the same wind.
    if (landDistance(x, y) < -22) moor(x, y, 2.3 + (rng() - 0.5) * 0.7, 1.6 + rng() * 2);
  }
  return { houses, landmarks: LANDMARKS, stands, garages, palms, boats };
}
