import { describe, expect, it } from "vitest";
import { boxBoxContact, buildTrack, carBody, carById, carHitbox, carOn, CARS, gridSlots, lateralOffset, nearestSample, NO_TUNING, projectOnPath, TRACKS } from "../src";

const full = { ...NO_TUNING, engine: 5, gearbox: 5, tires: 5 };

describe("starting grid", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    const slots = gridSlots(t, 6);

    it(`${def.name}: staggered like in Formula 1, pole on the left`, () => {
      for (let k = 0; k + 1 < slots.length; k += 2) {
        const a = slots[k];
        const b = slots[k + 1];
        // b is half a row further back along the road (measured along the centreline), and on the other side.
        const pa = projectOnPath(t, a.x, a.y).along;
        const pb = projectOnPath(t, b.x, b.y).along;
        let along = pa - pb;
        if (along < -t.length / 2) along += t.length;
        expect(along).toBeGreaterThan(3.5);
        expect(along).toBeLessThan(4.5);
        const lat = (a.x - b.x) * a.nx + (a.y - b.y) * a.ny;
        expect(lat).toBeGreaterThan(3);
      }
    });

    it(`${def.name}: every slot is on the road and no two fully tuned cars overlap`, () => {
      const bodies = slots.map((s, i) => carBody(s.x, s.y, s.heading, carHitbox(carById(carOn(def, CARS[i].id)).shape, full), 1));
      slots.forEach((s) => {
        const i = nearestSample(t, s.x, s.y);
        expect(Math.abs(lateralOffset(t, i, s.x, s.y))).toBeLessThan(t.hw[i]);
      });
      for (let i = 0; i < bodies.length; i++)
        for (let j = i + 1; j < bodies.length; j++) expect(boxBoxContact(bodies[i], bodies[j]), `${i}/${j}`).toBeNull();
    });
  }
});
