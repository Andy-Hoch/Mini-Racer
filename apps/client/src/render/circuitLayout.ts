import { mulberry32, type Track } from "@mini-racer/sim";
import { bankCircles } from "./bankLayout";
import { BARRIER_SPACE, blockCircles, planRaceSite, plots, type Block, type Circle, type RaceSite, type StandRow } from "./plots";

/**
 * Where things stand around the race circuits inland (Eifel, Deutschlandring,
 * Karl-May-Ring, Schumi-Ring): garages, grandstands, the teams' trucks, the people watching
 * from the meadows and the signs to a detour. Pure data (no Three.js), so it
 * can be tested. Nothing here collides, and nothing reaches into the drivable
 * corridor.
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
  deutschlandring: {
    // Opposite the garages, then all around the Motodrom; the hairpin and the arena.
    stands: [
      [[-262, -205], [-352, -14], 1],
      [[-80, -160], [-150, -125], 1],
      [[-128, -150], [-222, -68], -1],
      [[-228, -56], [-243, -92], -1],
      [[-150, -130], [-215, -62], 1],
      [[-176, -178], [-250, -218], 1],
      [[306, 152], [346, 160], 1],
      [[96, 45], [42, 28], -1],
    ],
    crowds: [
      { from: [-330, 90], to: [-240, 180], side: 1, count: 60 },
      { from: [-110, 118], to: [60, 78], side: 1, count: 90 },
      { from: [120, 85], to: [270, 145], side: 1, count: 60 },
      { from: [40, 10], to: [62, -30], side: 1, count: 40 },
    ],
  },
  karlmayring: {
    // Opposite the garages, the first corner, the crest, Sachsenkurve and the last corner.
    stands: [
      [[-190, -106], [108, 98], -1],
      [[226, 100], [214, 128], -1],
      [[-215, 98], [-292, 52], -1],
      [[-234, -100], [-205, -118], -1],
    ],
    crowds: [
      { from: [134, 60], to: [134, 10], side: 1, count: 60 },
      { from: [150, -20], to: [205, -55], side: 1, count: 60 },
      { from: [140, -60], to: [120, -12], side: -1, count: 60 },
      { from: [70, -110], to: [200, -110], side: -1, count: 80 },
      { from: [40, 82], to: [-180, 100], side: -1, count: 110 },
      { from: [-284, 10], to: [-250, -90], side: -1, count: 50 },
    ],
  },
  schumiring: {
    // Small ones: along the home straight, around the last corner and outside the hairpin.
    stands: [
      [[45, 104], [59, 44], -1],
      [[64, 133], [41, 137], -1],
      [[20, -62], [-14, -92], 1],
    ],
    // Mums and dads along the fence.
    crowds: [
      { from: [62, 32], to: [58, -18], side: -1, count: 30 },
      { from: [-15, -2], to: [-66, 40], side: -1, count: 40 },
      { from: [-94, -92], to: [-70, -116], side: -1, count: 40 },
      { from: [-26, -134], to: [-6, -132], side: -1, count: 30 },
      { from: [77, -22], to: [84, 30], side: -1, count: 50 },
      { from: [74, 77], to: [76, 106], side: -1, count: 30 },
    ],
  },
};

/** Whether a track is one of these circuits. */
export function isCircuit(t: Track): boolean {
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

interface CircuitSite extends RaceSite {
  trucks: Block[];
  /** Wooden signs at the entrance of a detour, facing those who come along. */
  signs: Block[];
}

export interface CircuitPlan extends CircuitSite {
  fans: Fan[];
}

const DRY = () => 99;
const sites = new WeakMap<Track, CircuitSite>();

/** Garages, grandstands, trucks and signs (worked out once). */
function raceSite(t: Track): CircuitSite {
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
    const signs: Block[] = [];
    for (const sc of t.shortcuts) {
      if (!sc.def.detour) continue;
      // Beside its first metres, on the left, as near to the fork as there is room.
      const place = plots(t, DRY, [...garages, ...stands, ...trucks], []);
      for (let k = 5; k < 60 && !signs.length; k++) {
        const off = sc.hw[k] + sc.ro[k] + BARRIER_SPACE + 3;
        const yaw = Math.atan2(sc.ty[k], sc.tx[k]) - Math.PI / 2;
        place.add(signs, { x: sc.xs[k] + sc.nx[k] * off, y: sc.ys[k] + sc.ny[k] * off, yaw, w: 5.4, d: 0.5, h: 4.2 }, BARRIER_SPACE - 0.4, 0, 0.6);
      }
    }
    sites.set(t, (site = { garages, stands, trucks, signs }));
  }
  return site;
}

const circles = new WeakMap<Track, Circle[]>();

/** Circles around everything built: trees, scenes and moving things keep out of them. Empty elsewhere. */
export function builtCircles(t: Track): Circle[] {
  if (!isCircuit(t)) return [];
  let out = circles.get(t);
  if (!out) {
    const { garages, stands, trucks, signs } = raceSite(t);
    // The view of a sign stays free, too.
    const views = signs.map((s) => ({ x: s.x + Math.sin(s.yaw) * 7, y: s.y - Math.cos(s.yaw) * 7, r: 6 }));
    circles.set(t, (out = [...blockCircles([...garages, ...stands, ...trucks]), ...bankCircles(t), ...views]));
  }
  return out;
}

/** Plans everything around a track. `scenes`: circles already taken by scenes and moving things. */
export function planCircuit(t: Track, scenes: Circle[] = []): CircuitPlan {
  const rng = mulberry32(1927);
  const site = raceSite(t);
  const { free } = plots(t, DRY, [...site.garages, ...site.stands, ...site.trucks, ...site.signs], [...scenes, ...bankCircles(t)]);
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
