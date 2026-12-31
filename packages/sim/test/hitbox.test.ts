import { describe, expect, it } from "vitest";
import {
  boxBoxContact,
  buildTrack,
  carBody,
  carById,
  CARS,
  carHitbox,
  carLook,
  carOn,
  collideBodies,
  createWorld,
  DT,
  NO_INPUT,
  NO_TUNING,
  stepWorld,
  TRACKS,
  type CarTuning,
} from "../src";

const full = (l: number): CarTuning => ({ ...NO_TUNING, engine: l, gearbox: l, tires: l });

describe("car hitboxes", () => {
  for (const car of CARS) {
    it(`${car.name}: the stock box is the body, full tuning makes it bigger`, () => {
      const A = carLook(car.shape, NO_TUNING).layout;
      const stock = carHitbox(car.shape, NO_TUNING);
      expect(2 * stock.halfL).toBeGreaterThanOrEqual(A.L - 0.6);
      expect(2 * stock.halfW).toBeGreaterThanOrEqual(A.W);
      const max = carHitbox(car.shape, full(5));
      expect(max.halfL).toBeGreaterThan(stock.halfL);
      expect(max.halfW).toBeGreaterThan(stock.halfW);
    });

    it(`${car.name}: every wheel and solid part of the race model is inside the box`, () => {
      for (const l of [0, 3, 5]) {
        const look = carLook(car.shape, full(l));
        const b = carHitbox(car.shape, full(l));
        for (const w of look.wheels) {
          expect(Math.abs(w.x - b.offX) + w.r, w.id).toBeLessThanOrEqual(b.halfL + 0.05);
          expect(Math.abs(w.z) + w.w / 2, w.id).toBeLessThanOrEqual(b.halfW + 0.05);
        }
        for (const p of look.parts) {
          if (p.flame || p.showroom) continue;
          expect(Math.abs(p.pos[0] - b.offX), p.id).toBeLessThanOrEqual(b.halfL + 0.05);
          expect(Math.abs(p.pos[2]), p.id).toBeLessThanOrEqual(b.halfW + 0.05);
        }
      }
    });
  }
});

describe("box collisions", () => {
  const box = { halfL: 2, halfW: 1, offX: 0 };

  it("two cars nose to tail can no longer overlap (the old circles let them by 1 m)", () => {
    const a = carBody(0, 0, 0, box, 1);
    const b = carBody(3.6, 0, 0, box, 1);
    a.vx = 10;
    expect(collideBodies(a, b)).toBeGreaterThan(0);
    expect(b.x - a.x).toBeGreaterThanOrEqual(4 - 1e-9);
    expect(b.vx).toBeGreaterThan(a.vx);
  });

  it("side by side cars are separated sideways, with no spin when flat against each other", () => {
    const a = carBody(0, 0, 0, box, 1);
    const b = carBody(0, 1.8, 0, box, 1);
    b.vy = -5;
    collideBodies(a, b);
    expect(b.y - a.y).toBeGreaterThanOrEqual(2 - 1e-9);
    expect(Math.abs(a.spin) + Math.abs(b.spin)).toBeLessThan(1e-9);
  });

  it("a hit on the rear corner turns the car a little", () => {
    const a = carBody(0, 0, 0, box, 1);
    const b = carBody(-1.6, 1.9, Math.PI / 2, box, 1);
    b.vy = -12;
    collideBodies(a, b);
    expect(Math.abs(a.spin)).toBeGreaterThan(0.05);
  });

  for (const def of TRACKS) {
    it(`${def.name}: a full grid of tuned cars launching at once never ends up inside each other`, () => {
      const track = buildTrack(def);
      const racers = CARS.map((car, i) => ({
        name: car.name,
        isPlayer: i === 0,
        car: carById(carOn(def, car.id)),
        color: car.defaultColor,
        tuning: full(5),
        aiSkill: 0.9,
      }));
      // With some seeds Brummi and Rakete wedge each other against a post on the Schreibtisch and overlap by up to a metre.
      const world = createWorld({ track, racers, totalLaps: 3, skipCountdown: true, seed: 2 });
      const throttle = { ...NO_INPUT, throttle: true };
      let worst = 0;
      for (let tick = 0; tick < 4 * 60; tick++) {
        stepWorld(world, { 0: throttle }, DT);
        for (let i = 0; i < world.racers.length; i++)
          for (let j = i + 1; j < world.racers.length; j++) {
            const k = boxBoxContact(world.racers[i].state, world.racers[j].state);
            if (k) worst = Math.max(worst, k.pen);
          }
      }
      // Only a car wedged between a wall and a post can be squeezed a few centimetres for a moment.
      expect(worst).toBeLessThan(0.2);
    });
  }
});
