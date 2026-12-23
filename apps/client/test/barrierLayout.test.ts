import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, mulberry32, TRACKS, type WallRun } from "@mini-racer/sim";
import { BARRIER_GAPS, barrierLayout, MAX_OFFSET, overhang, type BarrierItem, type BarrierLook } from "../src/render/barrierLayout";

const straight: WallRun = {
  points: Array.from({ length: 101 }, (_, i) => ({ x: i * 2, y: 0 })),
  closed: false,
  outwardLeft: true,
  outer: true,
};

describe("barrier pieces", () => {
  for (const style of ["blocks", "books", "presents", "stones"] as BarrierLook[]) {
    it(`${style}: pieces stand apart with natural gaps, never overlapping`, () => {
      const items = barrierLayout([straight], style, 5, mulberry32(3));
      // Group pieces that belong together (a stack, a row of books) by their footprint along the run.
      // Only the front row (second-row partners stand behind and belong to their group).
      const ground = items.filter((i) => i.base === 0 && i.offset <= MAX_OFFSET);
      const spans = ground.map((i) => [i.x - i.len / 2, i.x + i.len / 2]).sort((a, b) => a[0] - b[0]);
      const groups: number[][] = [];
      for (const s of spans) {
        const g = groups[groups.length - 1];
        if (g && s[0] < g[1] + 0.1) g[1] = Math.max(g[1], s[1]);
        else groups.push([s[0], s[1]]);
      }
      expect(groups.length).toBeGreaterThan(20);
      const [gMin, gMax] = BARRIER_GAPS[style]!;
      for (let k = 1; k < groups.length; k++) {
        const gap = groups[k][0] - groups[k - 1][1];
        expect(gap).toBeGreaterThan(gMin * 0.7);
        expect(gap).toBeLessThan(gMax + 1);
      }
    });
  }

  it("pieces never stand in front of the barrier line, but are not all on one line either", () => {
    for (const style of ["blocks", "presents", "stones", "books"] as BarrierLook[]) {
      const items = barrierLayout([straight], style, 5, mulberry32(9));
      for (const it of items) {
        // outwardLeft: away from the road is +y; the inner face may touch the line, never cross it.
        expect(it.y - it.depth / 2, style).toBeGreaterThan(-0.4);
        expect(it.offset, style).toBeGreaterThanOrEqual(0);
      }
      const first = items.filter((i) => i.offset <= MAX_OFFSET);
      const offsets = first.map((i) => i.offset);
      expect(Math.max(...offsets) - Math.min(...offsets), style).toBeGreaterThan(0.6);
      expect(Math.max(...offsets), style).toBeLessThanOrEqual(MAX_OFFSET);
      // Some pieces get a partner behind them.
      expect(items.some((i) => i.offset > MAX_OFFSET), style).toBe(true);
    }
  });

  it("kerbs, planks and tile edges run on without gaps", () => {
    for (const style of ["kerb", "planks", "tileEdge"] as BarrierLook[]) {
      const items = barrierLayout([straight], style, 3, mulberry32(1));
      expect(items.length).toBe(100);
    }
  });

  it("works on every real track", () => {
    for (const def of TRACKS) {
      const t = buildTrack(def);
      const items = barrierLayout(t.wallRuns, def.theme.barrierStyle ?? "kerb", 5, mulberry32(1));
      expect(items.length, def.id).toBeGreaterThan(50);
      expect(items.every((i) => Number.isFinite(i.x) && Number.isFinite(i.y)), def.id).toBe(true);
    }
  });

  /** Distance from a point to the footprint of a piece. */
  const away = (i: BarrierItem, x: number, y: number) => {
    const [c, s, dx, dy] = [Math.cos(i.angle), Math.sin(i.angle), x - i.x, y - i.y];
    return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - i.len / 2), Math.max(0, Math.abs(dy * c - dx * s) - i.depth / 2));
  };

  for (const def of TRACKS.filter((d) => BARRIER_GAPS[d.theme.barrierStyle ?? "kerb"]))
    it(`${def.name}: the invisible wall never sticks out where no piece stands`, () => {
      const t = buildTrack(def);
      // Both sides of the way in and the way out of every shortcut.
      expect(t.wallRuns.filter((r) => r.corner).length).toBe(4 * t.shortcuts.length);
      // The same dice as in the game (render/trackView.ts).
      const items = barrierLayout(t.wallRuns, def.theme.barrierStyle!, def.theme.barrierColors!.length, mulberry32(def.id.length * 97 + 3), (x, y) => corridorClearance(t, x, y));
      for (const w of t.walls) {
        const [x, y] = [(w.ax + w.bx) / 2, (w.ay + w.by) / 2];
        expect(Math.min(...items.map((i) => away(i, x, y))), `wall at ${x.toFixed(0)}/${y.toFixed(0)}`).toBeLessThan(2.6);
      }
    });

  it("no separate piece reaches over the collision line, so cars never drive into one", () => {
    for (const def of TRACKS) {
      const style = def.theme.barrierStyle ?? "kerb";
      if (!BARRIER_GAPS[style]) continue;
      const t = buildTrack(def);
      const clear = (x: number, y: number) => corridorClearance(t, x, y);
      const items = barrierLayout(t.wallRuns, style, 5, mulberry32(def.id.length * 97 + 3), clear);
      expect(items.length, def.id).toBeGreaterThan(200);
      for (const it of items) expect(overhang(it, clear), `${def.id} ${it.x.toFixed(0)}/${it.y.toFixed(0)}`).toBeLessThan(0.05);
    }
  });
});
