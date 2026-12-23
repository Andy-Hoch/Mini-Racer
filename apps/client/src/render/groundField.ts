import type { Path, Track } from "@mini-racer/sim";

/**
 * Distances from every spot on the floor to the road and to the barrier, on a
 * coarse grid. The ground shader reads them (smoothly interpolated) to blend
 * the road into its surroundings. Pure data, so it can be tested without Three.js.
 */
export interface GroundField {
  /** World position (sim coordinates) of the first cell's centre. */
  x0: number;
  y0: number;
  /** Metres per cell. */
  cell: number;
  w: number;
  h: number;
  /**
   * Per cell: distance to the edge of the main road (negative = on it), to the
   * nearest side road's edge, and to the barrier line (negative = inside).
   */
  data: Float32Array;
}

export const FIELD_PAD = 66;
const FAR = 999;

/** Cells per side of a block that shares one list of samples to look at. */
const BLOCK = 16;

/** Samples that can be the nearest one (by distance to their edge) somewhere within `r` of a point. */
function samplesNear(p: Path, x: number, y: number, r: number): number[] {
  const d = Array.from({ length: p.count }, (_, i) => Math.hypot(p.xs[i] - x, p.ys[i] - y) - p.hw[i]);
  const reach = Math.min(...d) + 2 * r + 1e-6;
  const out: number[] = [];
  for (let i = 0; i < p.count; i++) if (d[i] <= reach) out.push(i);
  return out;
}

/** Signed distance to the road edge and to the barrier line of one path, looking only at the samples in `near`. */
function pathDistance(p: Path, near: number[], x: number, y: number): [road: number, wall: number] {
  // Nearest sample by distance to its edge, then exact on the two segments beside it.
  let best = 0;
  let bd = Infinity;
  for (const i of near) {
    const dx = p.xs[i] - x;
    const dy = p.ys[i] - y;
    const d = Math.sqrt(dx * dx + dy * dy) - p.hw[i];
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  let road = Infinity;
  let wall = Infinity;
  for (let k = -1; k <= 0; k++) {
    let i = best + k;
    if (p.closed) i = (i + p.count) % p.count;
    else if (i < 0 || i >= p.count - 1) continue;
    const j = (i + 1) % p.count;
    const ax = p.xs[i];
    const ay = p.ys[i];
    const dx = p.xs[j] - ax;
    const dy = p.ys[j] - ay;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(x - ax - dx * u, y - ay - dy * u);
    const hw = p.hw[i] + (p.hw[j] - p.hw[i]) * u;
    const ro = p.ro[i] + (p.ro[j] - p.ro[i]) * u;
    road = Math.min(road, d - hw);
    wall = Math.min(wall, d - hw - ro);
  }
  return [road, wall];
}

export function buildGroundField(t: Track, cell = 1, pad = FIELD_PAD): GroundField {
  const b = t.bounds;
  const x0 = b.minX - pad;
  const y0 = b.minY - pad;
  const w = Math.ceil((b.maxX - b.minX + pad * 2) / cell) + 1;
  const h = Math.ceil((b.maxY - b.minY + pad * 2) / cell) + 1;
  const data = new Float32Array(w * h * 3);
  const r = (BLOCK / 2) * cell * Math.SQRT2;
  for (let by = 0; by < h; by += BLOCK)
    for (let bx = 0; bx < w; bx += BLOCK) {
      const mx = x0 + (bx + (BLOCK - 1) / 2) * cell;
      const my = y0 + (by + (BLOCK - 1) / 2) * cell;
      const near = samplesNear(t, mx, my, r);
      const nearSide = t.shortcuts.map((sc) => samplesNear(sc, mx, my, r));
      for (let iy = by; iy < Math.min(h, by + BLOCK); iy++)
        for (let ix = bx; ix < Math.min(w, bx + BLOCK); ix++) {
          const x = x0 + ix * cell;
          const y = y0 + iy * cell;
          const [road, mainWall] = pathDistance(t, near, x, y);
          let side = FAR;
          let wall = mainWall;
          t.shortcuts.forEach((sc, k) => {
            const [rd, wl] = pathDistance(sc, nearSide[k], x, y);
            side = Math.min(side, rd);
            wall = Math.min(wall, wl);
          });
          const o = (iy * w + ix) * 3;
          data[o] = road;
          data[o + 1] = side;
          data[o + 2] = wall;
        }
    }
  return { x0, y0, cell, w, h, data };
}

/** Reads the field at a point the way the shader does (bilinear, clamped at the rim). */
export function sampleField(f: GroundField, x: number, y: number): { road: number; side: number; wall: number } {
  const fx = Math.max(0, Math.min(f.w - 1.001, (x - f.x0) / f.cell));
  const fy = Math.max(0, Math.min(f.h - 1.001, (y - f.y0) / f.cell));
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const u = fx - ix;
  const v = fy - iy;
  const at = (c: number) => {
    const o = (iy * f.w + ix) * 3 + c;
    const a = f.data[o] * (1 - u) + f.data[o + 3] * u;
    const b = f.data[o + f.w * 3] * (1 - u) + f.data[o + f.w * 3 + 3] * u;
    return a * (1 - v) + b * v;
  };
  return { road: at(0), side: at(1), wall: at(2) };
}
