import { describe, expect, it } from "vitest";
import {
  angleDiff,
  carBody,
  carById,
  carParams,
  CARS,
  collideCircle,
  collideSegment,
  NO_INPUT,
  ROAD,
  slipSpeed,
  stepCar,
  SURFACES,
  type CarState,
  type Input,
} from "../src";

const flitzer = carParams(carById("flitzer"));
/** A plain 3.9 × 1.9 m car box. */
const BOX = { halfL: 1.95, halfW: 0.95, offX: 0 };

function car(over: Partial<CarState> = {}): CarState {
  return { ...carBody(0, 0, 0, BOX, 1), ...over };
}

describe("driving physics", () => {
  it("only steering changes the heading", () => {
    const c = car({ vx: 20 });
    stepCar(c, { ...NO_INPUT, throttle: true }, flitzer, ROAD, 1 / 60);
    expect(c.heading).toBe(0);
    stepCar(c, { ...NO_INPUT, steer: 1 }, flitzer, ROAD, 1 / 60);
    expect(c.heading).toBeGreaterThan(0);
  });

  it("a standing car does not turn, however long the steering is held", () => {
    for (const steer of [-1, 1] as const) {
      const c = car({ heading: 0.7 });
      for (let i = 0; i < 60 * 10; i++) stepCar(c, { ...NO_INPUT, steer }, flitzer, ROAD, 1 / 60);
      expect(c.heading).toBeCloseTo(0.7, 10);
      expect(Math.hypot(c.x, c.y)).toBe(0);
    }
  });

  it("steering sets in smoothly when pulling away", () => {
    const c = car();
    const rates: number[] = [];
    let speed = 0;
    while (speed < 8) {
      const before = c.heading;
      stepCar(c, { ...NO_INPUT, throttle: true, steer: 1 }, flitzer, ROAD, 1 / 60);
      rates.push((c.heading - before) * 60);
      speed = Math.hypot(c.vx, c.vy);
    }
    expect(rates[0]).toBe(0);
    for (let i = 1; i < rates.length; i++) {
      expect(rates[i]).toBeGreaterThanOrEqual(rates[i - 1] - 1e-9);
      expect(rates[i] - rates[i - 1]).toBeLessThan(flitzer.turnRate * 0.12); // no jump
    }
    expect(rates[rates.length - 1]).toBeCloseTo(flitzer.turnRate);
  });

  it("turns at crawling speed in proportion to the speed, at race speed at the full rate", () => {
    const rate = (vx: number) => {
      const c = car({ vx });
      stepCar(c, { ...NO_INPUT, steer: 1 }, flitzer, ROAD, 1 / 60);
      return c.heading * 60;
    };
    expect(rate(1)).toBeGreaterThan(0);
    expect(rate(2)).toBeCloseTo(rate(1) * 2);
    for (const v of [5, 10, 20, 30]) expect(rate(v)).toBeCloseTo(flitzer.turnRate);
  });

  it("in reverse the steering swings the nose the other way, only once rolling", () => {
    for (const steer of [-1, 1] as const) {
      const c = car();
      stepCar(c, { ...NO_INPUT, brake: true, steer }, flitzer, ROAD, 1 / 60);
      expect(c.heading).toBeCloseTo(0);
      for (let i = 0; i < 60; i++) stepCar(c, { ...NO_INPUT, brake: true, steer }, flitzer, ROAD, 1 / 60);
      expect(c.vx * Math.cos(c.heading) + c.vy * Math.sin(c.heading)).toBeLessThan(-3);
      expect(c.heading * steer).toBeLessThan(-0.5);
      // The tail goes to the side the wheels point to.
      expect(c.x).toBeLessThan(-2);
      expect(c.y * steer).toBeGreaterThan(0.5);
    }
  });

  it("backs up along an arc instead of spinning on the spot, in every car", () => {
    for (const def of CARS) {
      const p = carParams(def);
      const c = car();
      let travelled = 0;
      let turned = 0;
      for (let i = 0; i < 120; i++) {
        const { heading } = c;
        stepCar(c, { ...NO_INPUT, brake: true, steer: 1 }, p, ROAD, 1 / 60);
        travelled += Math.hypot(c.vx, c.vy) / 60;
        turned += Math.abs(angleDiff(c.heading, heading));
        // Rolling, not sliding.
        expect(Math.abs(slipSpeed(c)), def.name).toBeLessThan(0.4 * Math.hypot(c.vx, c.vy) + 0.01);
      }
      expect(travelled / turned, def.name).toBeGreaterThan(3);
      expect(travelled / turned, def.name).toBeLessThan(6);
    }
  });

  it("keeps turning the same way through a U-turn with the gas held, even while still sliding back", () => {
    for (const def of CARS) {
      const c = car({ vx: 25 });
      for (let i = 0; i < 100; i++) {
        const { heading } = c;
        stepCar(c, { ...NO_INPUT, throttle: true, steer: 1 }, carParams(def), ROAD, 1 / 60);
        expect(angleDiff(c.heading, heading), def.name).toBeGreaterThan(0);
      }
    }
  });

  it("a head-on knock does not spin the car, an off-centre one spins it a little", () => {
    // Nose straight into a post: no lever, no spin.
    const c = car({ x: -2.5, vx: 20 });
    expect(collideCircle(c, { x: 0, y: 0, r: 1 })).toBeGreaterThan(0);
    expect(Math.abs(c.spin)).toBeLessThan(1e-9);
    expect(c.heading).toBe(0);
    // Rear corner against a wall: some spin, heading turns only through stepCar.
    const d = car({ y: 1.2, vy: -15, heading: 0.3 });
    collideSegment(d, { ax: -10, ay: 0, bx: 10, by: 0 });
    expect(d.heading).toBe(0.3);
    expect(Math.abs(d.spin)).toBeGreaterThan(0.05);
    expect(Math.abs(d.spin)).toBeLessThan(4);
    // The spin dies off.
    for (let i = 0; i < 120; i++) stepCar(d, NO_INPUT, flitzer, ROAD, 1 / 60);
    expect(Math.abs(d.spin)).toBeLessThan(0.01);
  });

  it("bounces off a wall instead of sticking to it", () => {
    const c = car({ x: 0, y: 0.6, vx: 4, vy: -20 });
    collideSegment(c, { ax: -10, ay: 0, bx: 10, by: 0 });
    expect(c.vy).toBeGreaterThan(5); // reflected, moving away
    expect(c.vx).toBeGreaterThan(0); // keeps sliding along the wall
    expect(c.y).toBeGreaterThanOrEqual(BOX.halfW - 1e-9); // pushed out by the box's half width
  });

  it("sideways speed dies off slowly (drift) and faster with more grip", () => {
    const loose = car({ vy: 20 }); // heading 0, moving fully sideways
    const grippy = car({ vy: 20 });
    const lowGrip = { ...flitzer, grip: 0.8 };
    const highGrip = { ...flitzer, grip: 4 };
    for (let i = 0; i < 30; i++) {
      stepCar(loose, NO_INPUT, lowGrip, ROAD, 1 / 60);
      stepCar(grippy, NO_INPUT, highGrip, ROAD, 1 / 60);
    }
    expect(Math.abs(slipSpeed(loose))).toBeGreaterThan(10);
    expect(Math.abs(slipSpeed(grippy))).toBeLessThan(Math.abs(slipSpeed(loose)));
  });

  it("swings the velocity towards the heading over time", () => {
    const c = car({ vx: 0, vy: 25, heading: 0 });
    for (let i = 0; i < 240; i++) stepCar(c, { ...NO_INPUT, throttle: true }, flitzer, ROAD, 1 / 60);
    const dir = Math.atan2(c.vy, c.vx);
    expect(Math.abs(dir)).toBeLessThan(0.15);
  });

  it("rolls to a stop without throttle", () => {
    const c = car({ vx: 20 });
    for (let i = 0; i < 60 * 20; i++) stepCar(c, NO_INPUT, flitzer, ROAD, 1 / 60);
    expect(Math.hypot(c.vx, c.vy)).toBeLessThan(0.01);
  });

  /** Seconds and metres until the car, going `from` straight ahead, is down to `to`. */
  const slowDown = (input: Partial<Input>, from: number, to: number, surf = ROAD) => {
    const c = car({ vx: from });
    let n = 0;
    while (c.vx > to && n++ < 60 * 60) stepCar(c, { ...NO_INPUT, ...input }, flitzer, surf, 1 / 60);
    return { seconds: n / 60, metres: c.x };
  };

  it("off the gas it slows down noticeably, and the more the faster it goes", () => {
    const top = flitzer.maxSpeed;
    const half = slowDown({}, top, top / 2).seconds;
    expect(half).toBeGreaterThan(2);
    expect(half).toBeLessThan(3);
    const stop = slowDown({}, top, 0.01).seconds;
    expect(stop).toBeGreaterThan(5);
    expect(stop).toBeLessThan(7);
    expect(slowDown({}, 34, 30).seconds).toBeLessThan(slowDown({}, 14, 10).seconds * 0.7);
  });

  it("the brake stops the car much sooner than coasting, and later on slippery ground", () => {
    const road = slowDown({ brake: true }, flitzer.maxSpeed, 0.5).metres;
    expect(road).toBeGreaterThan(22);
    expect(road).toBeLessThan(28);
    expect(slowDown({}, flitzer.maxSpeed, 0.5).metres).toBeGreaterThan(road * 3);
    expect(slowDown({ brake: true }, flitzer.maxSpeed, 0.5, SURFACES.slick).metres).toBeGreaterThan(road * 2);
  });

  it("the brake alone keeps the tyres gripping, gas and brake together let the car drift", () => {
    const slip = (input: Partial<Input>) => {
      const c = car({ vx: 25, vy: 10 });
      for (let i = 0; i < 30; i++) stepCar(c, { ...NO_INPUT, ...input }, flitzer, ROAD, 1 / 60);
      return Math.abs(slipSpeed(c));
    };
    expect(slip({ brake: true })).toBeCloseTo(slip({}));
    expect(slip({ brake: true, throttle: true })).toBeGreaterThan(slip({ brake: true }) * 1.5);
  });

  it("respects top speed", () => {
    const c = car();
    for (let i = 0; i < 60 * 20; i++) stepCar(c, { ...NO_INPUT, throttle: true }, flitzer, ROAD, 1 / 60);
    expect(Math.hypot(c.vx, c.vy)).toBeLessThan(flitzer.maxSpeed * 1.01);
    expect(Math.hypot(c.vx, c.vy)).toBeGreaterThan(flitzer.maxSpeed * 0.9);
  });
});
