import { corridorClearance, mulberry32, type Track } from "@mini-racer/sim";
import { BARRIER_SPACE, blockCircles, planRaceSite, plots, type Block, type Boat, type Circle, type RaceSite } from "./plots";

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

export type LandmarkKind = "casino" | "hotel" | "chapel" | "pool";

export interface CityPlan {
  houses: Block[];
  landmarks: (Block & { kind: LandmarkKind })[];
  /** Grandstand sections; the seats face the track (to the left of `yaw`). */
  stands: Block[];
  /** Garage boxes along the pit lane; the doors face it (to the left of `yaw`). */
  garages: Block[];
  palms: { x: number; y: number; s: number; rot: number }[];
  /** Moored and anchored boats. */
  boats: Boat[];
}

const LANDMARKS: (Block & { kind: LandmarkKind })[] = [
  { kind: "casino", x: 128, y: 126, yaw: 1.25, w: 40, d: 20, h: 13 },
  { kind: "hotel", x: 171, y: 128, yaw: 1.2, w: 44, d: 15, h: 17 },
  { kind: "chapel", x: -166, y: 18, yaw: -0.6, w: 13, d: 8, h: 9 },
  { kind: "pool", x: -87, y: -142, yaw: Math.PI / 2, w: 50, d: 26, h: 1 },
];

const raceSites = new WeakMap<Track, RaceSite>();

/** What belongs to the race itself has first pick of the plots. */
function raceSite(t: Track): RaceSite {
  let site = raceSites.get(t);
  if (!site) {
    // Grandstands: start, harbour straight, swimming pool, Rascasse.
    site = planRaceSite(t, landDistance, LANDMARKS, [
      [[-160, -145], [-166, -60], 1],
      [[-20, -10.5], [-105, -19.5], 1],
      [[-122, -112], [-113.5, -160], 1],
      [[-118, -195], [-96, -235], 1],
    ]);
    raceSites.set(t, site);
  }
  return site;
}

/** Circles around landmarks, garages and grandstands: scenes and moving things keep out of them. */
export function builtCircles(t: Track): Circle[] {
  const { garages, stands } = raceSite(t);
  return blockCircles([...LANDMARKS, ...garages, ...stands]);
}

/** Plans the whole town around a track. `clearings`: circles already taken by scenes and moving things. */
export function planCity(t: Track, clearings: Circle[] = []): CityPlan {
  const rng = mulberry32(1929);
  const { garages, stands } = raceSite(t);
  const { free, add } = plots(t, landDistance, [...LANDMARKS, ...garages, ...stands], clearings);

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
