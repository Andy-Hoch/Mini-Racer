import { describe, expect, it } from "vitest";
import { CARS, NO_TUNING, type CarTuning } from "@mini-racer/sim";
import { carLook, type TuneGroup } from "../src/render/carParts";

const GROUPS: TuneGroup[] = ["engine", "gearbox", "tires"];
const tuned = (g: TuneGroup, level: number): CarTuning => ({ ...NO_TUNING, [g]: level });
/** Everything that makes a look: parts (with position and size) and the wheel set-up. */
const signature = (t: CarTuning, shape = CARS[0].shape) => {
  const look = carLook(shape, t);
  return JSON.stringify({ parts: look.parts.map((p) => [p.id, p.pos, p.size]).sort(), wheels: look.wheels });
};

describe("tuning looks", () => {
  for (const car of CARS) {
    it(`${car.name}: no tuning means no extra parts`, () => {
      const look = carLook(car.shape, NO_TUNING);
      expect(look.parts).toEqual([]);
      expect(look.rearLift).toBe(0);
      expect(look.wheels.every((w) => w.rim === null && !w.stripe)).toBe(true);
    });

    it(`${car.name}: every level of tempo, acceleration and grip changes the look`, () => {
      for (const g of GROUPS) {
        for (let l = 1; l <= 5; l++) {
          expect(signature(tuned(g, l), car.shape), `${g} ${l}`).not.toBe(signature(tuned(g, l - 1), car.shape));
        }
      }
    });

    it(`${car.name}: higher levels never have fewer race parts`, () => {
      for (const g of GROUPS) {
        let last = 0;
        for (let l = 0; l <= 5; l++) {
          const n = carLook(car.shape, tuned(g, l)).parts.filter((p) => !p.showroom).length;
          expect(n, `${g} ${l}`).toBeGreaterThanOrEqual(last);
          last = n;
        }
      }
    });

    it(`${car.name}: all parts stay close to the car (nothing floats away)`, () => {
      const t: CarTuning = { ...NO_TUNING, engine: 5, gearbox: 5, tires: 5 };
      const { parts, layout: A } = carLook(car.shape, t);
      for (const p of parts) {
        const [x, y, z] = p.pos;
        expect(Math.abs(x), p.id).toBeLessThan(A.L / 2 + 1.7);
        expect(y, p.id).toBeGreaterThan(0);
        expect(y, p.id).toBeLessThan(5);
        expect(Math.abs(z), p.id).toBeLessThan(A.W / 2 + 0.9);
      }
      const ids = parts.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  }

  it("bigger rear tyres lift the rear of the body", () => {
    expect(carLook("muscle", tuned("gearbox", 5)).rearLift).toBeGreaterThan(carLook("muscle", tuned("gearbox", 3)).rearLift);
    expect(carLook("muscle", tuned("gearbox", 3)).rearLift).toBeGreaterThan(0);
  });

  it("flames only at tempo level 5", () => {
    for (const car of CARS) {
      expect(carLook(car.shape, tuned("engine", 4)).parts.some((p) => p.flame), car.id).toBe(false);
      expect(carLook(car.shape, tuned("engine", 5)).parts.some((p) => p.flame), car.id).toBe(true);
    }
  });
});
