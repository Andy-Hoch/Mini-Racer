import { expect, it } from "vitest";
import { isChristmas } from "../src";

const at = (time: string) => isChristmas(Date.parse(time));

it("Christmas lasts from December 24 to 26, German time, every year", () => {
  for (const year of [2026, 2027, 2040]) {
    expect(at(`${year}-12-23T23:59:59+01:00`)).toBe(false);
    expect(at(`${year}-12-24T00:00:00+01:00`)).toBe(true);
    expect(at(`${year}-12-25T12:00:00+01:00`)).toBe(true);
    expect(at(`${year}-12-26T23:59:59+01:00`)).toBe(true);
    expect(at(`${year}-12-27T00:00:00+01:00`)).toBe(false);
  }
  expect(at("2026-11-24T12:00:00+01:00")).toBe(false);
});
