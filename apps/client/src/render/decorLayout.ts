import { corridorClearance, EXTREME_LENGTH, projectOnPath, type PlacedProp, type Track, type Vec2 } from "@mini-racer/sim";

/**
 * Where the purely decorative extras go: small flat details in the runoff
 * and around the track, one big ground motif in the infield and a few little
 * scenes. Pure data (no Three.js), so it can be tested. Nothing here collides:
 * it is all kept off the drivable corridor (roads, runoff, side roads) and
 * away from props and puddles.
 */

export interface Spot {
  x: number;
  y: number;
  /** Rotation (sim radians). */
  rot: number;
  /** Free radius around it (scenes, motif) or the item's size factor (details). */
  r: number;
}

export interface DecorPlan {
  /** Flat details in the runoff strips. */
  runoff: Spot[];
  /** Flat details on the floor around the track (infield and outside). */
  floor: Spot[];
  /** The big ground motif in the infield (null if there is no room). */
  motif: Spot | null;
  /** Little scenes: some in the infield, some outside. */
  scenes: Spot[];
  /** Areas scatter decoration keeps clear of (motif and scenes). */
  clearings: Spot[];
}

/** +1 if the loop runs anticlockwise (the infield is on its left), else -1. */
export function infieldSide(t: Track): 1 | -1 {
  let area = 0;
  for (let i = 0; i < t.count; i++) {
    const j = (i + 1) % t.count;
    area += t.xs[i] * t.ys[j] - t.xs[j] * t.ys[i];
  }
  return area > 0 ? 1 : -1;
}

/** The inner barrier line as a polygon: everything inside it is the infield. */
export function infieldPolygon(t: Track): Vec2[] {
  const s = infieldSide(t);
  return Array.from({ length: t.count }, (_, i) => ({
    x: t.xs[i] + t.nx[i] * s * (t.hw[i] + t.ro[i]),
    y: t.ys[i] + t.ny[i] * s * (t.hw[i] + t.ro[i]),
  }));
}

export function insidePolygon(poly: Vec2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Random scatter decoration outside the barriers (trees, toys...). It may
 * make way for a motif or scene: the client simply leaves it out there.
 */
export function isScatterDecor(t: Track, index: number): boolean {
  return index >= (t.def.props?.length ?? 0) && !t.props[index].reachable;
}

const fixed = new WeakMap<Track, PlacedProp[]>();

/** The props that stay where they are, whatever decoration comes: a handful, among thousands of trees. */
function fixedProps(t: Track): PlacedProp[] {
  let list = fixed.get(t);
  if (!list) fixed.set(t, (list = t.props.filter((p, k) => !isScatterDecor(t, k) && (p.solid || p.kind === "bridge" || p.kind === "stream"))));
  return list;
}

/** Distance to the nearest solid prop (except movable scatter decor) or puddle. */
export function thingClearance(t: Track, x: number, y: number): number {
  let best = Infinity;
  for (const p of fixedProps(t)) {
    for (const c of p.colliders) best = Math.min(best, Math.hypot(c.x - x, c.y - y) - c.r);
    if (!p.colliders.length) best = Math.min(best, Math.hypot(p.x - x, p.y - y) - 6);
  }
  for (const z of t.zones) best = Math.min(best, Math.hypot(z.x - x, z.y - y) - Math.max(z.rx, z.ry));
  return best;
}

/** Free room at a point: off the corridor (with a margin for the barrier pieces) and away from things. */
export function roomAt(t: Track, x: number, y: number): number {
  return Math.min(corridorClearance(t, x, y) - 4.5, thingClearance(t, x, y) - 1);
}

export interface DecorCounts {
  runoff: number;
  floor: number;
  scenesIn: number;
  scenesOut: number;
}

export function planDecor(t: Track, counts: DecorCounts, rng: () => number, motifAt?: Vec2, avoid: { x: number; y: number; r: number }[] = []): DecorPlan {
  const blocked = (x: number, y: number, r: number) => avoid.some((a) => Math.hypot(a.x - x, a.y - y) < a.r + r);
  const poly = infieldPolygon(t);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }

  // Runoff details: anywhere along the strips, but not where a side road leaves or a puddle lies.
  const runoff: Spot[] = [];
  for (let guard = 0; runoff.length < counts.runoff && guard < counts.runoff * 20; guard++) {
    const i = Math.floor(rng() * t.count);
    if (t.ro[i] < 1) continue;
    const side = rng() < 0.5 ? 1 : -1;
    const lat = t.hw[i] + 0.4 + rng() * (t.ro[i] - 0.8);
    const x = t.xs[i] + t.nx[i] * side * lat;
    const y = t.ys[i] + t.ny[i] * side * lat;
    const onSideRoad = t.shortcuts.some((sc) => {
      const q = projectOnPath(sc, x, y);
      return q.d < sc.hw[q.i] + 1;
    });
    if (onSideRoad) continue;
    if (t.zones.some((z) => Math.hypot(z.x - x, z.y - y) < Math.max(z.rx, z.ry) + 0.5)) continue;
    runoff.push({ x, y, rot: rng() * Math.PI * 2, r: 0.6 + rng() * 0.8 });
  }

  // Floor details: in the infield and in a band about 38 m around the track.
  const floor: Spot[] = [];
  const pad = 38;
  for (let guard = 0; floor.length < counts.floor && guard < counts.floor * 30; guard++) {
    const x = t.bounds.minX - pad + rng() * (t.bounds.maxX - t.bounds.minX + pad * 2);
    const y = t.bounds.minY - pad + rng() * (t.bounds.maxY - t.bounds.minY + pad * 2);
    const c = corridorClearance(t, x, y);
    if (c < 3.5 || c > pad) continue;
    if (thingClearance(t, x, y) < 0.5 || blocked(x, y, 0.5)) continue;
    floor.push({ x, y, rot: rng() * Math.PI * 2, r: 0.6 + rng() * 0.9 });
  }

  // The motif: the roomiest spot in the infield (or a given centre, e.g. the Christmas tree).
  let motif: Spot | null = null;
  if (motifAt && insidePolygon(poly, motifAt.x, motifAt.y)) {
    const room = corridorClearance(t, motifAt.x, motifAt.y) - 4.5;
    if (room > 6) motif = { x: motifAt.x, y: motifAt.y, rot: 0, r: Math.min(room, 30) };
  }
  if (!motif) {
    let best = 0;
    // Coarser on huge tracks: their infield is nothing but room.
    const step = Math.max(3, Math.hypot(maxX - minX, maxY - minY) / 250);
    for (let x = minX; x <= maxX; x += step)
      for (let y = minY; y <= maxY; y += step) {
        const room = roomAt(t, x, y);
        if (room > best && insidePolygon(poly, x, y)) {
          best = room;
          motif = { x, y, rot: (rng() - 0.5) * 0.6, r: Math.min(room, 28) };
        }
      }
    if (motif && motif.r < 6) motif = null;
  }

  // Scenes: small groups, away from each other and from the motif's middle.
  const scenes: Spot[] = [];
  const sceneR = 7.5;
  const tryScene = (inside: boolean) => {
    for (let guard = 0; guard < 400; guard++) {
      let x: number;
      let y: number;
      if (t.length >= EXTREME_LENGTH) {
        // Beside the road, where somebody comes past.
        const i = Math.floor(rng() * t.count);
        const off = (t.hw[i] + t.ro[i] + 4.5 + sceneR + rng() * 14) * (rng() < 0.5 ? 1 : -1);
        x = t.xs[i] + t.nx[i] * off;
        y = t.ys[i] + t.ny[i] * off;
      } else {
        x = inside ? minX + rng() * (maxX - minX) : t.bounds.minX - pad + rng() * (t.bounds.maxX - t.bounds.minX + pad * 2);
        y = inside ? minY + rng() * (maxY - minY) : t.bounds.minY - pad + rng() * (t.bounds.maxY - t.bounds.minY + pad * 2);
      }
      if (insidePolygon(poly, x, y) !== inside) continue;
      if (roomAt(t, x, y) < sceneR || blocked(x, y, sceneR)) continue;
      if (!inside && corridorClearance(t, x, y) > pad) continue;
      if (scenes.some((s) => Math.hypot(s.x - x, s.y - y) < sceneR * 3)) continue;
      // Scenes may sit on the motif's rim, not on top of its middle.
      if (motif && Math.hypot(motif.x - x, motif.y - y) < motif.r * 0.7) continue;
      scenes.push({ x, y, rot: rng() * Math.PI * 2, r: sceneR });
      return;
    }
  };
  for (let k = 0; k < counts.scenesIn; k++) tryScene(true);
  for (let k = 0; k < counts.scenesOut; k++) tryScene(false);
  const clearings = [...(motif ? [motif] : []), ...scenes.map((s) => ({ ...s, r: s.r + 1 }))];
  // Floor details stay off the scenes (they would poke through the models).
  const floorFree = floor.filter((f) => !scenes.some((s) => Math.hypot(s.x - f.x, s.y - f.y) < s.r));
  return { runoff, floor: floorFree, motif, scenes, clearings };
}
