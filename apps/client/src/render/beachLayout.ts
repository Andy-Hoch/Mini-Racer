import { corridorClearance, mulberry32, type Track } from "@mini-racer/sim";
import { bankCircles } from "./bankLayout";
import { BARRIER_SPACE, blockCircles, planRaceSite, plots, type Block, type Boat, type Circle, type RaceSite } from "./plots";

/**
 * Where things stand around Beach-City: the sea and the beach along the main
 * straight, the promenade, the dunes, the resort. Pure data (no Three.js), so
 * it can be tested. Nothing here collides, and nothing reaches into the
 * drivable corridor.
 */

// The coast runs parallel to the main straight. Its own frame: `a` metres
// along the straight from its southern end, `o` metres inland of its centreline.
const FROM: [number, number] = [-225.2, -92.3];
const HEADING = 1.1763;
const C = Math.cos(HEADING);
const S = Math.sin(HEADING);

/** From the frame of the coast to track coordinates. */
export function onCoast(a: number, o: number): [number, number] {
  return [FROM[0] + C * a + S * o, FROM[1] + S * a - C * o];
}

/** Straight inland: the coast goes on like this beyond the track. */
export const INLAND: [number, number] = [S, -C];

/** The waterline, gently waving around o = -50. */
const waterline = (a: number): number => -50 + 2.4 * Math.sin(a / 41) + 1.3 * Math.sin(a / 17 + 1);

/** Metres from the water: positive on land, negative on the sea (the waves are so flat that this is within 1 %). */
export function landDistance(x: number, y: number): number {
  const dx = x - FROM[0];
  const dy = y - FROM[1];
  return S * dx - C * dy - waterline(C * dx + S * dy);
}

/** The beach ends here (metres from the water); then comes the promenade, then the dunes. */
export const BEACH = 27.5;
export const PROMENADE = 31;

/** Where kitesurfers and a sailing boat go round, in turn, just off the beach. */
export const OFFSHORE: [number, number][] = [-70, 10, 105, 250, 320].map((a, i) => onCoast(a, i % 2 ? -84 : -72));

export type BeachLandmarkKind = "lighthouse" | "watertower" | "pier" | "bar" | "volleyball" | "lifeguard" | "truck";
export type Landmark = Block & { kind: BeachLandmarkKind };

/** A hill of sand: an ellipse with the half axes `rx` (along `rot`) and `ry`. */
export interface Dune {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  h: number;
}

/** Something small standing around: position, turn, size, height of the ground. */
export interface Spot {
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
}

export interface BeachPlan extends RaceSite {
  hotels: Block[];
  landmarks: Landmark[];
  dunes: Dune[];
  tufts: Spot[];
  shrubs: Spot[];
  /** Hooded beach chairs. */
  chairs: Spot[];
  /** Parasols with towels. */
  parasols: Spot[];
  /** People on the promenade and the beach. */
  people: Spot[];
  boats: Boat[];
}

const mark = (kind: BeachLandmarkKind, a: number, o: number, w: number, d: number, h: number, turn = 0): Landmark => {
  const [x, y] = onCoast(a, o);
  return { kind, x, y, yaw: HEADING + turn, w, d, h };
};

const LANDMARKS: Landmark[] = [
  mark("lighthouse", 396, -10, 9, 9, 27),
  mark("watertower", 424, 74, 10, 10, 26),
  // Out into the sea, right beside the start.
  mark("pier", 176, -76, 92, 7, 5, Math.PI / 2),
  ...[-40, 96, 268].map((a) => mark("bar", a, -28.5, 15, 8, 5)),
  ...[30, 330].map((a) => mark("volleyball", a, -34, 17, 9, 2.4)),
  ...[-90, 130, 232, 372].map((a) => mark("lifeguard", a, -41, 3, 3, 4.4)),
  // The teams' trucks behind the garages.
  ...[70, 82.5, 95, 199, 211.5, 224].map((a) => mark("truck", a, 33, 10.5, 3, 3.8)),
];

const raceSites = new WeakMap<Track, RaceSite>();

/** What belongs to the race itself has first pick of the plots. */
function raceSite(t: Track): RaceSite {
  let site = raceSites.get(t);
  if (!site) {
    // Grandstands: start, the hairpin, inside the first banked corner, the fast right-hander, the last corner.
    site = planRaceSite(t, landDistance, LANDMARKS, [
      [onCoast(118, 0), onCoast(212, 0), 1],
      [[-105, 195], [-60, 217], 1],
      [[-96, 32], [-40, 43], 1],
      [[212, 67], [256, 17], 1],
      [[-170, -183], [-224, -145], 1, 7],
    ], bankCircles(t));
    raceSites.set(t, site);
  }
  return site;
}

/** Circles around everything built: scenes and moving things keep out of them. */
export function builtCircles(t: Track): Circle[] {
  const { garages, stands } = raceSite(t);
  return [...blockCircles([...LANDMARKS, ...garages, ...stands]), ...bankCircles(t)];
}

/** Height of a dune at a point; 0 outside it. The model has the same profile. */
export function duneHeight(d: Dune, x: number, y: number): number {
  const c = Math.cos(d.rot);
  const s = Math.sin(d.rot);
  const u = ((x - d.x) * c + (y - d.y) * s) / d.rx;
  const v = (-(x - d.x) * s + (y - d.y) * c) / d.ry;
  const r = u * u + v * v;
  return r < 1 ? d.h * (1 - r) * (1 - r) : 0;
}

/** Plans everything around a track. `scenes`: circles already taken by scenes and moving things. */
export function planBeach(t: Track, scenes: Circle[] = []): BeachPlan {
  const rng = mulberry32(1948);
  const clearings = [...scenes, ...bankCircles(t)];
  const { garages, stands } = raceSite(t);
  const { free, add } = plots(t, landDistance, [...LANDMARKS, ...garages, ...stands], clearings);

  // The resort: hotels along the promenade in the north, houses behind them, a quarter in the south.
  const hotels: Block[] = [];
  const quarter = (a0: number, a1: number, o0: number, o1: number, tall: number) => {
    for (let o = o0, row = 0; o < o1; o += 19, row++)
      for (let a = a0 + (row % 2) * 6; a < a1; a += 19) {
        const w = 12 + rng() * 5;
        const d = 10 + rng() * 3;
        const [x, y] = onCoast(a + (rng() - 0.5) * 2, o + (rng() - 0.5) * 2);
        const near = corridorClearance(t, x, y) - d / 2;
        // Tallest at the sea, low next to the road, so nothing hides it from above.
        const want = row === 0 ? tall * (0.7 + rng() * 0.3) : 7 + rng() * 9;
        const h = Math.max(6, Math.round(Math.min(want, 6 + Math.max(0, near - 6) * 0.7) / 3) * 3);
        add(hotels, { x, y, yaw: HEADING, w, d, h }, BARRIER_SPACE + 2, PROMENADE + 1, 2);
      }
  };
  quarter(392, 560, -10, 170, 30);
  quarter(-250, -92, -10, 170, 21);

  // Dunes everywhere else, low beside the road, higher further away.
  const dunes: Dune[] = [];
  const solid = [...LANDMARKS, ...garages, ...stands, ...hotels];
  const b = t.bounds;
  for (let guard = 0; guard < 9000 && dunes.length < 330; guard++) {
    const x = b.minX - 40 + rng() * (b.maxX - b.minX + 130);
    const y = b.minY - 80 + rng() * (b.maxY - b.minY + 160);
    const rx = 5 + rng() * 11;
    const ry = rx * (0.55 + rng() * 0.35);
    const room = corridorClearance(t, x, y) - rx;
    if (room < BARRIER_SPACE || landDistance(x, y) < PROMENADE + rx) continue;
    if (clearings.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + rx * 0.8)) continue;
    if (solid.some((o) => Math.hypot(o.x - x, o.y - y) < rx * 0.9 + Math.hypot(o.w, o.d) / 2)) continue;
    if (dunes.some((d) => Math.hypot(d.x - x, d.y - y) < (d.rx + rx) * 0.62)) continue;
    dunes.push({ x, y, rx, ry, rot: rng() * Math.PI, h: Math.min(rx * 0.34, 0.9 + room * 0.16, 5) });
  }
  const ground = (x: number, y: number) => dunes.reduce((z, d) => Math.max(z, duneHeight(d, x, y)), 0);

  /** Scatters small things: `pick` proposes a place, `room` is how far they stay from the barrier. */
  const scatter = (count: number, room: number, gap: number, pick: () => [number, number], ok: (land: number) => boolean, size: [number, number]): Spot[] => {
    const out: Spot[] = [];
    for (let guard = 0; guard < count * 8 && out.length < count; guard++) {
      const [x, y] = pick();
      const dot = { x, y, yaw: 0, w: 1.4, d: 1.4, h: 1 };
      if (!ok(landDistance(x, y)) || (gap && out.some((o) => Math.hypot(o.x - x, o.y - y) < gap)) || !free(dot, room, 1, 0.5)) continue;
      out.push({ x, y, z: ground(x, y), rot: rng() * Math.PI * 2, s: size[0] + rng() * (size[1] - size[0]) });
    }
    return out;
  };
  const byRoad = (): [number, number] => {
    const i = Math.floor(rng() * t.count);
    const off = (t.hw[i] + t.ro[i] + 2.4 + rng() * rng() * 42) * (rng() < 0.5 ? 1 : -1);
    return [t.xs[i] + t.nx[i] * off, t.ys[i] + t.ny[i] * off];
  };
  const inDunes = (land: number) => land > PROMENADE + 1;
  const tufts = scatter(1300, 1.8, 0, byRoad, inDunes, [0.7, 1.5]);
  const shrubs = scatter(210, 3, 3, byRoad, inDunes, [0.7, 1.5]);

  // The beach: chairs in loose rows facing the sea, parasols in between.
  const along = (from: number, to: number) => (): [number, number] => onCoast(-170 + rng() * 660, -50 + from + rng() * (to - from));
  const rows = (): [number, number] => onCoast(-170 + Math.floor(rng() * 165) * 4, -50 + [11, 16, 21][Math.floor(rng() * 3)] + rng());
  const chairs = scatter(210, 2, 3, rows, (l) => l > 8 && l < BEACH - 2, [1, 1.15]).map((s) => ({ ...s, rot: HEADING + Math.PI / 2 + (rng() - 0.5) * 0.7 }));
  const parasols = scatter(170, 2, 4, along(7, 25), (l) => l > 7 && l < BEACH - 1.5, [0.9, 1.2]).filter((p) => !chairs.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 2.6));
  const people = [
    ...scatter(120, 2, 1.2, along(BEACH, PROMENADE), (l) => l > BEACH + 0.6 && l < PROMENADE - 0.6, [0.95, 1.1]),
    ...scatter(90, 2, 1.2, along(1, 9), (l) => l > 1 && l < 8, [0.95, 1.1]),
  ];

  // Sailing boats off the beach; they all lie on the same wind.
  const boats: Boat[] = [];
  const pier = blockCircles(LANDMARKS.filter((l) => l.kind === "pier"));
  for (let guard = 0; guard < 700 && boats.length < 44; guard++) {
    const [x, y] = onCoast(-190 + rng() * 700, -66 - rng() * rng() * 240);
    const s = 1 + rng() * 0.7;
    if (landDistance(x, y) > -14 - 4 * s) continue;
    if ([...pier, ...clearings].some((c) => Math.hypot(c.x - x, c.y - y) < c.r + 5 * s)) continue;
    if (boats.some((o) => Math.hypot(o.x - x, o.y - y) < 14)) continue;
    boats.push({ x, y, yaw: HEADING + 0.5 + (rng() - 0.5) * 0.5 + (rng() < 0.4 ? Math.PI : 0), s, kind: Math.floor(rng() * 3) });
  }
  return { garages, stands, hotels, landmarks: LANDMARKS, dunes, tufts, shrubs, chairs, parasols, people, boats };
}
