import { describe, expect, it } from "vitest";
import {
  boxBoxContact,
  boxSegmentContact,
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
  unwedge,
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

  describe("two cars side by side in a lane", () => {
    // 4.4 m wide: enough for both when they drive straight, too narrow at an angle.
    const walls = [
      { ax: -20, ay: -2.2, bx: 20, by: -2.2 },
      { ax: -20, ay: 2.2, bx: 20, by: 2.2 },
    ];
    const near = [0, 1].map(() => ({ circles: [], walls }));

    it("are turned until they fit when they are wedged at an angle", () => {
      const cars = [carBody(0, -0.95, 0.3, box, 2), carBody(0.3, 0.95, 0.3, box, 1)];
      cars[0].vx = cars[1].vx = 20;
      expect(boxBoxContact(cars[0], cars[1])!.pen).toBeGreaterThan(0.1);
      unwedge(cars, near);
      expect(boxBoxContact(cars[0], cars[1])?.pen ?? 0).toBeLessThanOrEqual(0.05);
      for (const c of cars) {
        for (const w of walls) expect(boxSegmentContact(c, w)?.pen ?? 0).toBeLessThan(1e-6);
        expect(Math.abs(c.heading)).toBeLessThan(0.3);
        expect([c.vx, c.vy, c.spin]).toEqual([20, 0, 0]);
      }
    });

    it("are left alone when they only touch", () => {
      const cars = [carBody(0, -0.98, 0, box, 2), carBody(0.3, 0.98, 0, box, 1)];
      const before = structuredClone(cars);
      unwedge(cars, near);
      expect(cars).toEqual(before);
    });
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
      const throttle = { ...NO_INPUT, throttle: true };
      // Whether cars get wedged between barriers depends on how the computer drivers happen to steer.
      const tooDeep: string[] = [];
      for (let seed = 0; seed < 40; seed++) {
        const world = createWorld({ track, racers, totalLaps: 3, skipCountdown: true, seed });
        let worst = 0;
        let who = "";
        for (let tick = 0; tick < 4 * 60; tick++) {
          stepWorld(world, { 0: throttle }, DT);
          for (let i = 0; i < world.racers.length; i++)
            for (let j = i + 1; j < world.racers.length; j++) {
              const k = boxBoxContact(world.racers[i].state, world.racers[j].state);
              if (!k || k.pen <= worst) continue;
              worst = k.pen;
              who = `${world.racers[i].name}/${world.racers[j].name}`;
            }
        }
        if (worst >= 0.2) tooDeep.push(`seed ${seed}: ${who} ${worst.toFixed(2)} m`);
      }
      // Only cars wedged between barriers can be squeezed a few centimetres for a moment.
      expect(tooDeep).toEqual([]);
    }, 60_000);
  }
});
