import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, TRACKS } from "@mini-racer/sim";
import { actorPose, type Pose } from "../src/render/ambientLayout";
import { ambientMotion } from "../src/render/ambientView";
import { buildGroundField, sampleField } from "../src/render/groundField";
import { decorPlan } from "../src/render/themeDecor";
import { streamY } from "../src/render/water";

describe("moving decoration", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    const { actors, scenes, water } = decorPlan(t);

    it(`${def.name}: nobody ever comes near the barriers`, () => {
      const pose: Pose = { x: 0, y: 0, h: 0, heading: 0, roll: 0, scale: 1, wide: 1 };
      for (const a of actors) {
        // The whole playground is clear of the corridor, not just the path.
        expect(corridorClearance(t, a.x, a.y) - a.r).toBeGreaterThan(3);
        const { motion, count } = ambientMotion(def.id, a.kind);
        for (let time = 0; time < 60; time += 1.7)
          for (let k = 0; k < count; k++) {
            actorPose(a, motion, k, count, time, pose);
            expect(Math.hypot(pose.x - a.x, pose.y - a.y)).toBeLessThanOrEqual(a.r);
            expect(Number.isFinite(pose.heading + pose.h + pose.scale)).toBe(true);
          }
      }
    });

    it(`${def.name}: something moves within sight of every part of the track`, () => {
      for (let i = 0; i < t.count; i += 3) {
        const near = Math.min(...actors.map((a) => Math.hypot(a.x - t.xs[i], a.y - t.ys[i]) - a.r));
        // The camera shows about 35 m up and down and 55 m to each side.
        expect(near, `sample ${i}`).toBeLessThan(35);
      }
    });

    it(`${def.name}: actors and scenes do not stand on each other`, () => {
      for (const a of actors) for (const s of scenes) expect(Math.hypot(a.x - s.x, a.y - s.y)).toBeGreaterThan(a.r + s.r - 0.01);
      if (water?.bridge) for (const s of scenes) if (s.x < water.pond.x) expect(Math.abs(s.y - streamY(water, s.x))).toBeGreaterThan(s.r + 3);
    });

    it(`${def.name}: the ground field knows where the road and the barrier are`, () => {
      const f = buildGroundField(t);
      for (let i = 0; i < t.count; i += 5) {
        for (const side of [1, -1]) {
          const at = (lat: number) => sampleField(f, t.xs[i] + t.nx[i] * lat * side, t.ys[i] + t.ny[i] * lat * side);
          // Exactly at the edges the distances are (almost) zero; inside very tight corners the edge folds a little.
          expect(Math.abs(at(t.hw[i]).road), `road edge ${i}`).toBeLessThan(0.8);
          expect(at(t.hw[i] + t.ro[i]).wall, `barrier ${i}`).toBeLessThan(0.35);
        }
        expect(sampleField(f, t.xs[i], t.ys[i]).road).toBeLessThan(-t.hw[i] + 1);
      }
    });
  }
});
