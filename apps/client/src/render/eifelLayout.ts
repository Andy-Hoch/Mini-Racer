import { mulberry32, type Track } from "@mini-racer/sim";
import { bankCircles } from "./bankLayout";
import { BARRIER_SPACE, blockCircles, planRaceSite, plots, type Block, type Circle, type RaceSite, type StandRow } from "./plots";

/**
 * Where things stand around the two tracks in the Eifel: garages, grandstands,
 * the teams' trucks and the people watching from the forest. Pure data (no
 * Three.js), so it can be tested. Nothing here collides, and nothing reaches
 * into the drivable corridor.
 */

/** A stretch of road, between two places on it, where people stand behind the fence. */
interface Crowd {
  from: [number, number];
  to: [number, number];
  /** Left (1) or right (-1) of the road. */
  side: 1 | -1;
  count: number;
}

interface Site {
  stands: StandRow[];
  crowds: Crowd[];
}

const SITES: Record<string, Site> = {
  eifelgp: {
    // Opposite the garages, around the arena, at the bottom hairpin, the chicane, the last corner.
    stands: [
      [[246, 300], [72, 121], 1],
      [[14, 70], [-27, 55], 1],
      [[-30, 142], [-90, 138], -1],
      [[-240, -378], [-279, -375], 1],
      [[75, 297], [135, 318], 1],
      [[195, 358], [278, 350], 1],
    ],
    crowds: [
      { from: [-62, -184], to: [-80, -228], side: 1, count: 60 },
      { from: [-185, 70], to: [-185, 122], side: 1, count: 60 },
      { from: [-90, 238], to: [-50, 264], side: 1, count: 40 },
    ],
  },
  eifelschleife: {
    stands: [[[150, -331], [10, -418], 1]],
    crowds: [
      { from: [-573, -701], to: [-660, -650], side: 1, count: 70 },
      { from: [-846, -518], to: [-898, -457], side: 1, count: 50 },
      { from: [-817, 310], to: [-760, 405], side: -1, count: 80 },
      { from: [-430, 732], to: [-360, 740], side: 1, count: 60 },
      { from: [-100, 884], to: [-88, 815], side: 1, count: 60 },
      { from: [515, 590], to: [488, 545], side: 1, count: 60 },
      { from: [488, 545], to: [560, 588], side: 1, count: 90 },
      { from: [905, 575], to: [955, 480], side: 1, count: 130 },
      { from: [845, 420], to: [810, 330], side: -1, count: 80 },
      { from: [450, 80], to: [400, 40], side: 1, count: 60 },
    ],
  },
};

/** Whether a track lies in the Eifel. */
export function inEifel(t: Track): boolean {
  return t.def.id in SITES;
}

/** Somebody standing around: position, turn, size. */
export interface Fan {
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
}

export interface EifelPlan extends RaceSite {
  trucks: Block[];
  fans: Fan[];
}

const DRY = () => 99;
const sites = new WeakMap<Track, RaceSite & { trucks: Block[] }>();

/** Garages, grandstands and trucks (worked out once). */
function raceSite(t: Track): RaceSite & { trucks: Block[] } {
  let site = sites.get(t);
  if (!site) {
    const { garages, stands } = planRaceSite(t, DRY, [], SITES[t.def.id].stands);
    // The teams' trucks behind every other garage.
    const trucks: Block[] = [];
    const { add } = plots(t, DRY, [...garages, ...stands], []);
    garages.forEach((g, i) => {
      if (i % 2) return;
      add(trucks, { x: g.x + Math.sin(g.yaw) * 9.5, y: g.y - Math.cos(g.yaw) * 9.5, yaw: g.yaw, w: 10.5, d: 3, h: 3.8 }, BARRIER_SPACE, 0, 0.6);
    });
    sites.set(t, (site = { garages, stands, trucks }));
  }
  return site;
}

const circles = new WeakMap<Track, Circle[]>();

/** Circles around everything built: trees, scenes and moving things keep out of them. Empty elsewhere. */
export function builtCircles(t: Track): Circle[] {
  if (!inEifel(t)) return [];
  let out = circles.get(t);
  if (!out) {
    const { garages, stands, trucks } = raceSite(t);
    circles.set(t, (out = [...blockCircles([...garages, ...stands, ...trucks]), ...bankCircles(t)]));
  }
  return out;
}

/** Plans everything around a track. `scenes`: circles already taken by scenes and moving things. */
export function planEifel(t: Track, scenes: Circle[] = []): EifelPlan {
  const rng = mulberry32(1927);
  const site = raceSite(t);
  const { free } = plots(t, DRY, [...site.garages, ...site.stands, ...site.trucks], [...scenes, ...bankCircles(t)]);
  const at = ([x, y]: [number, number]) => {
    let best = 0;
    for (let i = 1; i < t.count; i++) if (Math.hypot(t.xs[i] - x, t.ys[i] - y) < Math.hypot(t.xs[best] - x, t.ys[best] - y)) best = i;
    return best;
  };
  const fans: Fan[] = [];
  for (const c of SITES[t.def.id].crowds) {
    const a = at(c.from);
    const span = (at(c.to) - a + t.count) % t.count;
    for (let guard = 0, placed = 0; guard < c.count * 6 && placed < c.count; guard++) {
      const i = (a + Math.floor(rng() * (span + 1))) % t.count;
      const off = (t.hw[i] + t.ro[i] + 2.2 + rng() * rng() * 6) * c.side;
      const x = t.xs[i] + t.nx[i] * off;
      const y = t.ys[i] + t.ny[i] * off;
      if (!free({ x, y, yaw: 0, w: 0.8, d: 0.8, h: 1 }, 1.7, 0, 0.3) || fans.some((f) => Math.hypot(f.x - x, f.y - y) < 0.8)) continue;
      fans.push({ x, y, z: 0, rot: rng() * Math.PI * 2, s: 0.95 + rng() * 0.2 });
      placed++;
    }
  }
  return { ...site, fans };
}
