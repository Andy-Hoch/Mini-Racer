import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, mulberry32, projectOnPath, TRACKS } from "@mini-racer/sim";
import { barrierLayout } from "../src/render/barrierLayout";
import { oldFenceLayout, type FencePiece } from "../src/render/oldFenceLayout";

const track = buildTrack(TRACKS.find((d) => d.id === "deutschlandring")!);
const wood = track.shortcuts.find((s) => s.def.oldFence)!;
const pieces = oldFenceLayout(track.wallRuns, mulberry32(2002));
const rails = pieces.filter((p) => p.kind === "rail");

/** Both ends of a piece on the ground plan, with their heights. */
const ends = (p: FencePiece) =>
  [-1, 1].map((k) => {
    const flat = (k * p.len * Math.cos(p.slope)) / 2;
    return { x: p.x + Math.cos(p.angle) * flat, y: p.y + Math.sin(p.angle) * flat, z: p.z + (k * p.len * Math.sin(p.slope)) / 2 };
  });

describe("the old fence", () => {
  it("stands along the whole forest course, in place of the guard rails there, and nowhere else", () => {
    expect(wood.def.id).toBe("waldkurs");
    for (const p of pieces) {
      const q = projectOnPath(wood, p.x, p.y);
      expect(Math.abs(q.d - wood.hw[q.i] - wood.ro[q.i])).toBeLessThan(1);
    }
    const guard = barrierLayout(track.wallRuns, "armco", 6, mulberry32(1));
    expect(guard.length).toBeGreaterThan(1000);
    for (const g of guard) expect(track.wallRuns[g.run].oldFence).toBeFalsy();
  });

  it("no piece stands in the way of a car", () => {
    for (const p of rails) for (const e of ends(p)) expect(corridorClearance(track, e.x, e.y), `${e.x.toFixed(0)}/${e.y.toFixed(0)}`).toBeGreaterThan(-0.2);
  });

  it("is badly broken, but every bay still shows where the wall is", () => {
    const bays = new Map<string, FencePiece[]>();
    for (const p of pieces) if (p.kind === "post") bays.set(`${p.run}:${p.bay}`, []);
    for (const p of rails) bays.get(`${p.run}:${p.bay}`)!.push(p);
    let whole = 0;
    let count = 0;
    for (const [key, list] of bays) {
      const [run, bay] = key.split(":").map(Number);
      // The post behind the last bay.
      if (!pieces.some((p) => p.kind === "post" && p.run === run && p.bay === bay + 1)) continue;
      count++;
      const up = list.filter((p) => p.len > 1.8 && ends(p).every((e) => e.z > 0.6));
      expect(up.length, key).toBeGreaterThan(0);
      if (list.filter((p) => p.len > 1.8 && ends(p).every((e) => e.z > 0.25)).length === 3) whole++;
    }
    expect(count).toBeGreaterThan(1000);
    expect(whole / count).toBeGreaterThan(0.15);
    expect(whole / count).toBeLessThan(0.6);
  });
});
