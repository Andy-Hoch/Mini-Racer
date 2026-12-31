import type { WallRun } from "@mini-racer/sim";
import { walker } from "./barrierLayout";

/**
 * A wooden fence nobody has mended for twenty years: posts out of true or
 * snapped off, rails that hang, are broken or gone. Pure data, so it can be
 * tested without Three.js. The solid wall behind it knows nothing of all that,
 * so every bay keeps at least one rail to show where the road ends.
 */
export interface FencePiece {
  /** Centre (sim coordinates) and its height. */
  x: number;
  y: number;
  z: number;
  /** Rotation around the up axis (sim radians), then the slope along the piece, then how far it leans sideways. */
  angle: number;
  slope: number;
  lean: number;
  len: number;
  h: number;
  depth: number;
  /** Index into OLD_WOOD. */
  color: number;
  kind: "post" | "rail";
  /** Which run it belongs to, and which bay from its start. */
  run: number;
  bay: number;
}

/** Weathered grey, brown where it broke, and moss. */
export const OLD_WOOD = [0x8f8372, 0x7c6f5f, 0x9d9382, 0x6e5f4c, 0x747a54];

/** Metres between two posts. */
const BAY = 2.7;
/** Heights of the rails on an upright post. */
const RAILS = [0.38, 0.75, 1.1];
const POST = 1.35;
/** Thickness of a rail, and how far behind the wall it hangs; the posts stand behind it. */
const THICK = 0.13;
const BEHIND = 0.14;

export function oldFenceLayout(runs: WallRun[], rng: () => number): FencePiece[] {
  const out: FencePiece[] = [];
  runs.forEach((run, ri) => {
    if (!run.oldFence) return;
    const wk = walker(run.points, run.closed);
    const bays = Math.max(1, Math.round(wk.length / BAY));
    const side = run.outwardLeft ? 1 : -1;
    const wood = () => Math.floor(rng() * OLD_WOOD.length);
    /** A point `s` metres along the fence and `off` metres behind the wall. */
    const at = (s: number, off: number) => {
      const p = wk.at(s);
      return { x: p.x - p.ty * side * off, y: p.y + p.tx * side * off, angle: Math.atan2(p.ty, p.tx) };
    };
    const rail = (bay: number, s0: number, z0: number, s1: number, z1: number, fallen = false) => {
      const [a, b] = [at(s0, BEHIND), at(s1, BEHIND + (fallen ? 0.25 + rng() * 0.5 : 0))];
      const flat = Math.hypot(b.x - a.x, b.y - a.y);
      out.push({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        z: (z0 + z1) / 2,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
        slope: Math.atan2(z1 - z0, flat),
        lean: (rng() - 0.5) * 0.12,
        len: Math.hypot(flat, z1 - z0) + 0.1,
        h: 0.17 + rng() * 0.05,
        depth: THICK,
        color: wood(),
        kind: "rail",
        run: ri,
        bay,
      });
    };

    const step = wk.length / bays;
    // The first and the last post mark the ends exactly.
    const spots = Array.from({ length: bays + 1 }, (_, i) => i * step + (i > 0 && i < bays ? (rng() - 0.5) * 0.5 : 0));
    spots.forEach((s, i) => {
      const snapped = i > 0 && i < bays && rng() < 0.16;
      const p = at(s, BEHIND + THICK / 2 + 0.1);
      const h = snapped ? 0.35 + rng() * 0.35 : POST * (0.92 + rng() * 0.16);
      // Most lean a little, some a lot; never towards the road.
      const lean = rng() < 0.18 ? 0.12 + rng() * 0.16 : rng() * 0.07;
      out.push({ ...p, z: h / 2, slope: (rng() - 0.5) * 0.16, lean: lean * side, len: 0.22, h, depth: 0.22, color: wood(), kind: "post", run: ri, bay: i });
    });

    for (let b = 0; b < bays; b++) {
      const [s0, s1] = [spots[b], spots[b + 1]];
      // Fences fall apart in stretches: a slow wave between nearly whole and nearly gone.
      const decay = 0.54 + 0.32 * Math.sin((b * BAY) / 13 + ri * 2.1) * Math.sin((b * BAY) / 37 + ri);
      // Near its ends another road may be right behind the fence: nothing falls over there.
      const room = b >= 4 && b < bays - 4;
      const keeper = 1 + Math.floor(rng() * 2);
      RAILS.forEach((z, k) => {
        const sag = () => (rng() - 0.5) * 0.1;
        const fate = rng();
        if (k === keeper || fate > decay) return rail(b, s0, z + sag(), s1, z + sag());
        if (fate > decay * 0.68) {
          // One end has come off its post and lies in the grass.
          const low = 0.08;
          return rng() < 0.5 ? rail(b, s0, low, s1, z) : rail(b, s0, z, s1, low, room);
        }
        if (fate > decay * 0.36) {
          // Broken: a stump or two are left hanging.
          const long = 0.25 + rng() * 0.35;
          rail(b, s0, z, s0 + (s1 - s0) * long, Math.max(0.1, z - rng() * 0.35));
          if (rng() < 0.6) rail(b, s1 - (s1 - s0) * (0.8 - long), Math.max(0.1, z - rng() * 0.3), s1, z);
        }
        // Otherwise it is gone.
      });
    }
  });
  return out;
}
