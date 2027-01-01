import { corridorClearance, mulberry32, type Track } from "@mini-racer/sim";
import { blockCircles, type Block, type Circle } from "./plots";

/**
 * Where things stand on the farm: the buildings along the filling station and
 * around the track, the maize with the maze in it, the orchard and the pond.
 * Pure data (no Three.js), so it can be tested. Nothing here collides, and
 * nothing reaches into the drivable corridor.
 */

export type FarmBuildingKind = "stable" | "shed" | "pump" | "tank" | "silo" | "house" | "henhouse" | "windpump" | "greenhouse";

/** A building; its front is on the left of its direction. */
export interface FarmBuilding extends Block {
  kind: FarmBuildingKind;
}

/** The duck pond, painted by the ground shader (see water.ts). */
export const POND = { x: 59, y: 53, r: 14 };

export const BUILDINGS: FarmBuilding[] = [
  // Along the pit lane, from west to east.
  { kind: "stable", x: -122, y: -161.5, yaw: 0, w: 36, d: 14, h: 7 },
  { kind: "shed", x: -81, y: -158.5, yaw: 0, w: 26, d: 11, h: 6 },
  { kind: "pump", x: -45, y: -155.5, yaw: 0, w: 15, d: 6, h: 6 },
  { kind: "tank", x: -28, y: -157, yaw: 0, w: 12, d: 6, h: 6 },
  { kind: "silo", x: -12, y: -159, yaw: 0, w: 10, d: 10, h: 19 },
  { kind: "silo", x: 0, y: -161, yaw: 0, w: 10, d: 10, h: 16 },
  { kind: "house", x: 29, y: -162, yaw: 0, w: 24, d: 15, h: 8 },
  // Where the hens come from.
  { kind: "henhouse", x: 184, y: -22, yaw: 0.5, w: 11, d: 8, h: 6 },
  // In the fields.
  { kind: "greenhouse", x: 92, y: -42, yaw: 0.35, w: 24, d: 10, h: 6 },
  { kind: "windpump", x: -96, y: -93, yaw: 0.6, w: 7, d: 7, h: 20 },
  { kind: "windpump", x: 120, y: 44, yaw: -0.4, w: 7, d: 7, h: 20 },
];

/** Something standing in rows: place, turn, size. */
export interface Plant {
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
}

/** The edges of the maize field around the maze. */
const FIELD = { x0: -156, x1: -68, y0: 84, y1: 180 };
const ROW = 2.1;
/** Nearer to the barrier no maize grows: the fence stands there. */
const MAIZE_ROOM = 1.5;

const maize = new WeakMap<Track, Plant[]>();

/** Maize in rows wherever the field is not road. */
export function planMaize(t: Track): Plant[] {
  let out = maize.get(t);
  if (out) return out;
  out = [];
  const rng = mulberry32(4711);
  for (let x = FIELD.x0; x <= FIELD.x1; x += ROW)
    for (let y = FIELD.y0; y <= FIELD.y1; y += ROW * 0.85) {
      const px = x + (rng() - 0.5) * 0.7;
      const py = y + (rng() - 0.5) * 0.9;
      const s = 0.85 + rng() * 0.3;
      const rot = rng() * Math.PI * 2;
      // The far corners of the field are round.
      const c = corridorClearance(t, px, py);
      const round = Math.hypot(Math.max(0, Math.abs(px + 112) - 32), Math.max(0, py - 162)) < 12;
      if (c < MAIZE_ROOM || !round || isPasture(px, py)) continue;
      out.push({ x: px, y: py, z: 0, rot, s });
    }
  maize.set(t, out);
  return out;
}

/** South of the road lies the pasture, except for the pocket between the hairpin and the climb after it: that is field, too. */
const isPasture = (x: number, y: number) => y < 120 && (x > -88 || x < -112 - (y - 70) * 0.73);

/** Apple trees in rows in the big field inside the track. */
export const ORCHARD: Plant[] = (() => {
  const rng = mulberry32(99);
  const out: Plant[] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) out.push({ x: 14 + i * 11 + (rng() - 0.5), y: -102 + j * 11 + (rng() - 0.5), z: 0, rot: rng() * 6, s: 0.9 + rng() * 0.25 });
  return out;
})();

/** Tufts of grass between the ruts, as on every farm track; not where cars line up at the start, in puddles or under a roof. */
export function planTufts(t: Track): Plant[] {
  const rng = mulberry32(12);
  const out: Plant[] = [];
  for (let i = 8; i < t.count - 30; i++) {
    const [x, y] = [t.xs[i], t.ys[i]];
    if (t.zones.some((z) => Math.hypot(z.x - x, z.y - y) < Math.max(z.rx, z.ry) + 1) || t.props.some((p) => p.kind === "barn" && Math.hypot(p.x - x, p.y - y) < 14)) continue;
    for (let k = 0; k < 2; k++) {
      if (rng() < 0.22) continue;
      const [a, o] = [(rng() - 0.5) * t.spacing, (rng() - 0.5) * 1.1];
      out.push({ x: x + t.tx[i] * a + t.nx[i] * o, y: y + t.ty[i] * a + t.ny[i] * o, z: 0, rot: rng() * 6, s: 0.7 + rng() * 0.6 });
    }
  }
  return out;
}

const circles = new WeakMap<Track, Circle[]>();

/** Circles around everything built or grown: trees, scenes and moving things keep out of them. */
export function builtCircles(t: Track): Circle[] {
  let out = circles.get(t);
  if (out) return out;
  out = [...blockCircles(BUILDINGS), { ...POND, r: POND.r * 1.18 + 2.5 }, ...ORCHARD.map(({ x, y }) => ({ x, y, r: 5 }))];
  // The maize, square by square.
  const squares = new Set(planMaize(t).map((p) => `${Math.round(p.x / 7)}:${Math.round(p.y / 7)}`));
  for (const key of squares) {
    const [x, y] = key.split(":").map((v) => Number(v) * 7);
    out.push({ x, y, r: 5.2 });
  }
  circles.set(t, out);
  return out;
}
