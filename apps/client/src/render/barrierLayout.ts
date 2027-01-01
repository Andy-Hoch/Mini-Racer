import type { Vec2, WallRun } from "@mini-racer/sim";

/**
 * Where the visible barrier pieces stand along a track's (invisible, solid)
 * barrier lines. Pure data, so it can be tested without Three.js.
 *
 * Kerbs, planks, tile edges, guard rails, sand walls and farm fences run on without gaps. Blocks, books, presents
 * and stones stand apart with natural gaps; the wall behind them is still
 * there, so driving into a gap bounces off it.
 */
export type BarrierLook = "kerb" | "blocks" | "planks" | "books" | "tileEdge" | "presents" | "stones" | "armco" | "sandWall" | "fence";

export interface BarrierItem {
  /** Centre on the ground (sim coordinates). */
  x: number;
  y: number;
  /** Rotation around the up axis (sim radians). */
  angle: number;
  /** Size along the barrier, away from the road, and up. */
  len: number;
  depth: number;
  h: number;
  /** Height of the item's bottom (stacked blocks, piled books). */
  base: number;
  /** Index into the theme's barrier colours (or kerb A/B). */
  color: number;
  /** Lean around the item's long axis (books leaning on each other). */
  tilt: number;
  /** How far it was moved out beyond the barrier line (0 = touching it). */
  offset: number;
  /** Second colour choice (ribbon of a present). */
  accent: number;
  shape: "box" | "stone";
  /** Distance along its run (for tests and fairy lights). */
  at: number;
  /** Which run it belongs to. */
  run: number;
}

/** Most a piece moves out beyond the barrier line (second-row pieces go further). */
export const MAX_OFFSET = 1.4;

/** A smaller piece standing behind a barrier piece. */
function second(style: BarrierLook, b: BarrierItem, d: number, pick: () => number, rng: () => number): BarrierItem[] {
  switch (style) {
    case "blocks":
      return [{ ...b, len: d, depth: d, h: d * (0.7 + rng() * 0.9), color: pick(), angle: b.angle + rng() * 1.5 }];
    case "books":
      // A small pile lying flat.
      return [0, 1].map((k) => ({ ...b, len: d * 1.3, depth: d, h: 0.5, base: k * 0.5, color: pick(), angle: b.angle + (rng() - 0.5) * 0.6 }));
    case "presents":
      return [{ ...b, len: d, depth: d, h: d * (0.6 + rng() * 0.5), color: pick(), accent: Math.floor(rng() * 4), angle: b.angle + (rng() - 0.5) * 0.8 }];
    case "stones":
      return [{ ...b, len: d * 0.7, depth: d * 0.6, h: d * 0.4, color: pick(), shape: "stone", angle: rng() * 6 }];
    default:
      return [];
  }
}

/** Gaps between neighbouring pieces, per style (min, max in metres). */
export const BARRIER_GAPS: Partial<Record<BarrierLook, [number, number]>> = {
  blocks: [0.6, 1.7],
  books: [1.5, 3],
  presents: [1.5, 3],
  stones: [0.8, 2.5],
};

interface Walker {
  /** Point and tangent at distance s along the run. */
  at(s: number): { x: number; y: number; tx: number; ty: number };
  length: number;
}

export function walker(points: Vec2[], closed: boolean): Walker {
  const pts = closed ? [...points, points[0]] : points;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const length = cum[cum.length - 1];
  let k = 1;
  return {
    length,
    at(s: number) {
      // Pieces are asked for in order, so walk forward from the last segment.
      if (s < cum[k - 1]) k = 1;
      while (k < cum.length - 1 && cum[k] < s) k++;
      const a = pts[k - 1];
      const b = pts[k];
      const seg = cum[k] - cum[k - 1] || 1;
      const u = Math.max(0, Math.min(1, (s - cum[k - 1]) / seg));
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, tx: (b.x - a.x) / seg, ty: (b.y - a.y) / seg };
    },
  };
}

/** How far a piece reaches over the collision line (0 = stands behind it). */
export function overhang(b: BarrierItem, clearance: (x: number, y: number) => number): number {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  // Stones are roundish: their corners are cut off.
  const k = b.shape === "stone" ? 0.7 : 1;
  let m = 0;
  for (const [u, v] of [[-k, -k], [-k, k], [k, -k], [k, k], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const lx = (u * b.len) / 2;
    const ly = (v * b.depth) / 2;
    m = Math.max(m, -clearance(b.x + lx * c - ly * s, b.y + lx * s + ly * c));
  }
  return m;
}

/** Moves a group of pieces (a stack, a row of books) away from the road until it stands behind the line. */
function settle(items: BarrierItem[], nx: number, ny: number, clearance?: (x: number, y: number) => number): BarrierItem[] {
  if (!clearance) return items;
  let moved = 0;
  for (let k = 0; k < 6; k++) {
    const over = Math.max(0, ...items.map((b) => overhang(b, clearance)));
    if (over < 0.05) return items;
    moved += over;
    // No room here (a wedge between two roads): better no piece than one in the way.
    if (moved > 2) return [];
    items = items.map((b) => ({ ...b, x: b.x + nx * over, y: b.y + ny * over }));
  }
  return [];
}

/** One piece per wall segment, end to end (kerbs, planks, tile edges, guard rails, sand walls, farm fences). */
function continuous(run: WallRun, ri: number, style: BarrierLook, palette: number): BarrierItem[] {
  const out: BarrierItem[] = [];
  const pts = run.points;
  const last = run.closed ? pts.length : pts.length - 1;
  let at = 0;
  for (let i = 0; i < last; i++) {
    const a = pts[i];
    const c = pts[(i + 1) % pts.length];
    const len = Math.hypot(c.x - a.x, c.y - a.y);
    if (len < 1e-6) continue;
    const item: BarrierItem = {
      x: (a.x + c.x) / 2,
      y: (a.y + c.y) / 2,
      angle: Math.atan2(c.y - a.y, c.x - a.x),
      len: len + 0.08,
      depth: 0.7,
      h: 0.9,
      base: 0,
      color: Math.floor(i / 2) % 2,
      tilt: 0,
      offset: 0,
      accent: 0,
      shape: "box",
      at: at + len / 2,
      run: ri,
    };
    if (style === "planks") {
      // A picket fence: planks of uneven height with thin slits, a sturdier post every 8 m.
      const post = Math.round(at / 2) % 4 === 0;
      item.len = post ? 0.5 : len - 0.18;
      item.depth = post ? 1.2 : 0.9;
      item.h = post ? 1.9 : 1.1 + ((i * 7919) % 5) * 0.09;
      item.color = post ? (i + 1) % palette : i % palette;
    } else if (style === "tileEdge") {
      item.depth = 1.1;
      item.h = 0.8;
      item.color = i % 7 === 0 ? 1 % palette : 0;
    } else if (style === "armco") {
      // Guard rails, now and then a stretch of advertising boards in one colour.
      const stretch = Math.floor(i / 6);
      const boards = palette > 2 && (stretch * 5) % 7 < 3;
      item.depth = boards ? 0.3 : 0.34;
      item.h = boards ? 1.05 : 0.92;
      item.color = boards ? 2 + ((stretch * 3) % (palette - 2)) : i % 2;
    } else if (style === "sandWall") {
      // Patted into shape by hand: never quite even, with battlements on top.
      item.depth = 1.25 + ((i * 7919) % 5) * 0.06;
      item.h = 0.95 + ((i * 104729) % 7) * 0.04;
      item.color = (i * 31) % palette;
      if (i % 2 === 0) out.push({ ...item, len: Math.min(0.95, len * 0.5), depth: 0.9, h: 0.5, base: item.h, color: (i * 31 + 1) % palette });
    } else if (style === "fence") {
      // Two rails from post to post, a post every other piece.
      item.depth = 0.16;
      item.h = 0.3;
      item.base = 0.95;
      item.color = (i * 31) % palette;
      out.push({ ...item, base: 0.4, color: (i * 31 + 1) % palette });
      if (i % 2 === 0) out.push({ ...item, x: a.x, y: a.y, len: 0.36, depth: 0.36, h: 1.5, base: 0, color: (i + 1) % palette });
    }
    out.push(item);
    at += len;
  }
  return out;
}

/**
 * All visible barrier pieces of a track; hidden runs have none, old fences their own (see oldFenceLayout). `outward(run)` is +1 when the road
 * lies to the right of the run (pieces are pushed to the left, away from it).
 * With `clearance` (distance outside the drivable area) every separate piece is
 * moved back until all of it stands behind the collision line, so no car can
 * be seen driving into it. Pieces without room there are left out.
 */
export function barrierLayout(
  runs: WallRun[],
  style: BarrierLook,
  palette: number,
  rng: () => number,
  clearance?: (x: number, y: number) => number,
): BarrierItem[] {
  const out: BarrierItem[] = [];
  runs.forEach((run, ri) => {
    if (run.hidden || run.oldFence) return;
    if (style === "kerb" || style === "planks" || style === "tileEdge" || style === "armco" || style === "sandWall" || style === "fence") {
      out.push(...continuous(run, ri, style, palette));
      return;
    }
    const wk = walker(run.points, run.closed);
    const [gMin, gMax] = BARRIER_GAPS[style] ?? [1, 2];
    const side = run.outwardLeft ? 1 : -1;
    const pick = () => Math.floor(rng() * palette);
    // Start a little in, so open runs do not begin with a piece right at a cut.
    let s = 0.6 + rng() * gMax;
    const end = wk.length - (run.closed ? 0 : 0.6);
    // A slow wave plus a little chance: groups stand nearer the road or further back.
    const phase = rng() * 10;
    const outward = (at: number) =>
      Math.max(0, Math.min(MAX_OFFSET, (0.5 + 0.5 * Math.sin(at / 11 + phase)) * 0.9 + rng() * 0.5)) * (style === "blocks" ? 0.6 : 1);
    // Where the piece before ended.
    let last = -Infinity;
    const place = (len: number, depth: number, extra: (base: BarrierItem) => BarrierItem[]) => {
      // A cut-off corner gets one piece, right in its middle and close to the line.
      if (run.corner) {
        if (last > 0) return false;
        s = (wk.length - len) / 2;
      } else if (s + len > end) {
        // The last piece moves up to the end, so no bare stretch of wall is left there.
        if (end - len < last + gMin * 0.7) return false;
        s = end - len;
      }
      last = s + len;
      const mid = s + len / 2;
      const p = wk.at(mid);
      const angle = Math.atan2(p.ty, p.tx);
      const off = run.corner ? 0 : outward(mid);
      // Away from the road: the inner face sits on the collision line or behind it, never in front.
      const push = depth / 2 - 0.35 + off;
      const nx = -p.ty * side;
      const ny = p.tx * side;
      const base: BarrierItem = {
        x: p.x + nx * push,
        y: p.y + ny * push,
        angle,
        len,
        depth,
        h: 1,
        base: 0,
        color: 0,
        tilt: 0,
        offset: off,
        accent: 0,
        shape: "box",
        at: mid,
        run: ri,
      };
      const items = settle(extra(base), nx, ny, clearance);
      // Now and then a second piece behind it, so the edge reads as little groups.
      if (rng() < 0.27) {
        const d2 = Math.min(depth, len) * (0.5 + rng() * 0.35);
        const back = depth / 2 + d2 / 2 + 0.2 + rng() * 0.8;
        const shift = (rng() - 0.5) * len * 0.8;
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const extraItem = second(style, { ...base, x: base.x + nx * back + ca * shift, y: base.y + ny * back + sa * shift, at: base.at + shift, offset: off + back }, d2, pick, rng);
        items.push(...settle(extraItem, nx, ny, clearance));
      }
      out.push(...items);
      s += len + gMin + rng() * (gMax - gMin);
      return true;
    };
    for (let guard = 0; guard < 2000; guard++) {
      let ok = true;
      switch (style) {
        case "blocks": {
          const size = 1.7 + rng() * 0.7;
          const kind = rng();
          // Mostly cubes, sometimes a tall column or a flat plank lying along the edge.
          const [len, depth, h] = kind < 0.2 ? [size * 0.75, size * 0.75, size * 1.6] : kind < 0.35 ? [size * 1.5, size * 0.8, size * 0.45] : [size, size, size];
          const turned = rng() < 0.12;
          ok = place(len, depth, (b) => {
            const items: BarrierItem[] = [{ ...b, len, depth, h, color: pick(), angle: b.angle + (turned ? Math.PI / 4 : (rng() - 0.5) * 0.6) }];
            if (rng() < 0.18 && h <= size) {
              // A smaller block stacked on top, a little twisted.
              const top = size * (0.65 + rng() * 0.2);
              items.push({ ...b, len: top, depth: top, h: top, base: h, color: pick(), angle: b.angle + (rng() - 0.5) * 1.2 });
            }
            return items;
          });
          break;
        }
        case "books": {
          if (rng() < 0.3) {
            // A pile of books lying flat.
            const n = 2 + Math.floor(rng() * 3);
            const len = 2.6 + rng() * 0.6;
            ok = place(len, 2.7, (b) => {
              const items: BarrierItem[] = [];
              let base = 0;
              for (let i = 0; i < n; i++) {
                const h = 0.45 + rng() * 0.3;
                items.push({ ...b, len: len - rng() * 0.5, depth: 2.1 + rng() * 0.6, h, base, color: pick(), angle: b.angle + (rng() - 0.5) * 0.35 });
                base += h;
              }
              return items;
            });
          } else {
            // A few books standing upright side by side.
            const n = 2 + Math.floor(rng() * 3);
            const widths = Array.from({ length: n }, () => 0.6 + rng() * 0.45);
            const total = widths.reduce((a, w) => a + w, 0);
            ok = place(total, 2.7, (b) => {
              const items: BarrierItem[] = [];
              let off = -total / 2;
              const ca = Math.cos(b.angle);
              const sa = Math.sin(b.angle);
              // The last book of a row sometimes leans on its neighbour.
              const lean = rng() < 0.4 ? (rng() < 0.5 ? -1 : 1) * (0.18 + rng() * 0.15) : 0;
              widths.forEach((w, k) => {
                const c = off + w / 2;
                const tilt = k === widths.length - 1 ? lean : 0;
                items.push({ ...b, x: b.x + ca * c, y: b.y + sa * c, len: w - 0.04, depth: 2.3 + rng() * 0.4, h: 2.2 + rng() * 1.7, color: pick(), tilt, at: b.at + c });
                off += w;
              });
              return items;
            });
          }
          break;
        }
        case "presents": {
          const len = 2.1 + rng() * 1.1;
          const depth = 2.1 + rng() * 1.1;
          ok = place(len, depth, (b) => [{ ...b, h: 1.5 + rng() * 1.5, color: pick(), accent: Math.floor(rng() * 4), angle: b.angle + (rng() - 0.5) * 0.4 }]);
          break;
        }
        case "stones": {
          const d = 1.5 + rng() * 1.4;
          ok = place(d, d, (b) => {
            const items: BarrierItem[] = [{ ...b, len: d, depth: d * (0.75 + rng() * 0.3), h: d * (0.55 + rng() * 0.3), color: pick(), shape: "stone", angle: rng() * Math.PI * 2 }];
            if (rng() < 0.25) {
              // A pebble keeping the big stone company, further out.
              const p = d * (0.35 + rng() * 0.2);
              const nx = -Math.sin(b.angle) * side;
              const ny = Math.cos(b.angle) * side;
              items.push({ ...b, x: b.x + nx * (d * 0.5 + p * 0.6), y: b.y + ny * (d * 0.5 + p * 0.6), len: p, depth: p, h: p * 0.7, color: pick(), shape: "stone", angle: rng() * 6 });
            }
            return items;
          });
          break;
        }
      }
      if (!ok) break;
    }
  });
  return out;
}
