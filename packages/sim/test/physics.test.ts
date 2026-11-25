import { describe, expect, it } from "vitest";
import {
  carById,
  carParams,
  collideCircle,
  collideSegment,
  NO_INPUT,
  ROAD,
  slipSpeed,
  stepCar,
  type CarState,
} from "../src";

const flitzer = carParams(carById("flitzer"));

function car(over: Partial<CarState> = {}): CarState {
  return { x: 0, y: 0, vx: 0, vy: 0, heading: 0, radius: 1.65, mass: 1, ...over };
}

describe("driving physics", () => {
  it("only steering changes the heading", () => {
    const c = car({ vx: 20 });
    stepCar(c, { ...NO_INPUT, throttle: true }, flitzer, ROAD, 1 / 60);
    expect(c.heading).toBe(0);
    stepCar(c, { ...NO_INPUT, steer: 1 }, flitzer, ROAD, 1 / 60);
    expect(c.heading).toBeGreaterThan(0);
  });

  it("collisions never change the heading", () => {
    const c = car({ x: 1, vx: -20, vy: 5, heading: 1.234 });
    const impact = collideCircle(c, { x: 0, y: 0, r: 1 });
    expect(impact).toBeGreaterThan(0);
    expect(c.heading).toBe(1.234);

    const d = car({ x: 0, y: 1, vy: -15, heading: -2.5 });
    collideSegment(d, { ax: -10, ay: 0, bx: 10, by: 0 });
    expect(d.heading).toBe(-2.5);
  });

  it("bounces off a wall instead of sticking to it", () => {
    const c = car({ x: 0, y: 1, vx: 4, vy: -20 });
    collideSegment(c, { ax: -10, ay: 0, bx: 10, by: 0 });
    expect(c.vy).toBeGreaterThan(5); // reflected, moving away
    expect(c.vx).toBeGreaterThan(0); // keeps sliding along the wall
    expect(c.y).toBeGreaterThanOrEqual(c.radius - 1e-9); // pushed out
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

  it("respects top speed", () => {
    const c = car();
    for (let i = 0; i < 60 * 20; i++) stepCar(c, { ...NO_INPUT, throttle: true }, flitzer, ROAD, 1 / 60);
    expect(Math.hypot(c.vx, c.vy)).toBeLessThan(flitzer.maxSpeed * 1.01);
    expect(Math.hypot(c.vx, c.vy)).toBeGreaterThan(flitzer.maxSpeed * 0.9);
  });
});
