import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, hasPitLane, projectOnPath, TRACKS } from "@mini-racer/sim";
import { buildPylons, PYLON_BEHIND, pylonSpots } from "../src/render/pylons";

describe("pylons in front of a closed pit lane", () => {
  for (const def of TRACKS.filter(hasPitLane)) {
    it(`${def.name}: they close both ends and stand off the road`, () => {
      const t = buildTrack(def);
      const pit = t.shortcuts.find((s) => s.def.pit)!;
      const spots = pylonSpots(t);
      expect(spots.length).toBeGreaterThan(20);
      expect(spots.length).toBeLessThan(60);
      const along = spots.map((p) => projectOnPath(pit, p.x, p.y).along / pit.length);
      expect(along.filter((u) => u < 0.4).length).toBeGreaterThan(8);
      expect(along.filter((u) => u > 0.6).length).toBeGreaterThan(8);
      for (const p of spots) {
        const q = projectOnPath(t, p.x, p.y);
        // Just behind the line the cars bounce off, away from the road.
        expect(q.d - t.hw[q.i] - t.ro[q.i]).toBeGreaterThan(PYLON_BEHIND - 0.2);
      }
      // No car fits between two of them.
      for (const line of t.pitGates) {
        const near = spots.filter((p) => line.some((v) => Math.hypot(v.x - p.x, v.y - p.y) < 2));
        for (let i = 1; i < near.length; i++) expect(Math.hypot(near[i].x - near[i - 1].x, near[i].y - near[i - 1].y)).toBeLessThan(2.6);
      }
      expect(buildPylons(t)!.count).toBe(spots.length);
      expect(corridorClearance(t, spots[0].x, spots[0].y)).toBeLessThan(0);
    });
  }

  it("there are none on tracks without a pit lane", () => {
    expect(buildPylons(buildTrack(TRACKS[0]))).toBeNull();
  });
});
