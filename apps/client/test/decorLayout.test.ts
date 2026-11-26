import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, lateralOffset, mulberry32, nearestSample, roadClearance, TRACKS } from "@mini-racer/sim";
import { infieldPolygon, insidePolygon, planDecor } from "../src/render/decorLayout";

const counts = { runoff: 120, floor: 120, scenesIn: 3, scenesOut: 3 };

describe("theme decoration layout", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    const plan = planDecor(t, counts, mulberry32(4));

    it(`${def.name}: runoff details lie in the runoff, never on a road`, () => {
      expect(plan.runoff.length).toBeGreaterThan(40);
      for (const s of plan.runoff) {
        expect(roadClearance(t, s.x, s.y)).toBeGreaterThan(0.2);
        const i = nearestSample(t, s.x, s.y);
        expect(Math.abs(lateralOffset(t, i, s.x, s.y))).toBeLessThan(t.hw[i] + t.ro[i] + 0.2);
      }
    });

    it(`${def.name}: floor details, motif and scenes stay off the drivable corridor`, () => {
      for (const s of plan.floor) expect(corridorClearance(t, s.x, s.y)).toBeGreaterThan(3);
      for (const s of plan.scenes) expect(corridorClearance(t, s.x, s.y) - s.r).toBeGreaterThan(4);
      if (plan.motif) expect(corridorClearance(t, plan.motif.x, plan.motif.y) - plan.motif.r).toBeGreaterThan(4);
    });

    it(`${def.name}: there is a motif in the infield and scenes inside and outside`, () => {
      expect(plan.motif).not.toBeNull();
      expect(insidePolygon(infieldPolygon(t), plan.motif!.x, plan.motif!.y)).toBe(true);
      expect(plan.scenes.length).toBeGreaterThanOrEqual(4);
    });

    it(`${def.name}: the same seed gives the same layout`, () => {
      expect(planDecor(t, counts, mulberry32(4))).toEqual(plan);
    });
  }
});
