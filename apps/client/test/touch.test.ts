import { describe, expect, it } from "vitest";
import { NO_INPUT } from "@mini-racer/sim";
import { BOTH_PEDALS, fingerInput, mergeInputs } from "../src/touch";

describe("touch controls", () => {
  it("steers left on the left half and right on the right half, also past the edges", () => {
    // In the sim, positive steering turns left (like ArrowLeft).
    expect(fingerInput("steer", 0.1).steer).toBe(1);
    expect(fingerInput("steer", 0.9).steer).toBe(-1);
    expect(fingerInput("steer", -0.5).steer).toBe(1);
    expect(fingerInput("steer", 1.5).steer).toBe(-1);
  });

  it("has the brake on the left, gas on the right and both in between", () => {
    const middle = (BOTH_PEDALS[0] + BOTH_PEDALS[1]) / 2;
    expect(fingerInput("pedals", 0.2)).toEqual({ ...NO_INPUT, brake: true });
    expect(fingerInput("pedals", 0.8)).toEqual({ ...NO_INPUT, throttle: true });
    expect(fingerInput("pedals", middle)).toEqual({ ...NO_INPUT, brake: true, throttle: true });
  });

  it("combines two thumbs", () => {
    expect(mergeInputs([fingerInput("steer", 0.2), fingerInput("pedals", 0.9)])).toEqual({ ...NO_INPUT, steer: 1, throttle: true });
  });

  it("no finger means no input, and opposite directions cancel out", () => {
    expect(mergeInputs([])).toEqual(NO_INPUT);
    expect(mergeInputs([fingerInput("steer", 0.2), fingerInput("steer", 0.8)]).steer).toBe(0);
  });

  it("leaves keyboard input untouched when nobody touches the screen", () => {
    for (const steer of [-1, 0, 1] as const)
      for (const throttle of [false, true])
        for (const brake of [false, true])
          for (const item of [false, true]) {
            const keys = { steer, throttle, brake, item };
            expect(mergeInputs([keys, mergeInputs([])])).toEqual(keys);
          }
  });
});
