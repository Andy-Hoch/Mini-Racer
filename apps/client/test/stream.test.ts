import { expect, test } from "vitest";
import { isStream, tvPath } from "../src/tv/stream";

test("the address of a TV leads back to its lobby", () => {
  expect(tvPath(null, false)).toBe("/tv");
  expect(tvPath("ABC234", false)).toBe("/tv/ABC234");
});

test("while streaming the address keeps the code to itself and the mode on", () => {
  const path = tvPath("ABC234", true);
  expect(path).not.toContain("ABC234");
  expect(isStream(new URL(path, "https://example.com").search)).toBe(true);
});

test("streaming is only on when the address says so", () => {
  expect(isStream("")).toBe(false);
  expect(isStream("?x=stream")).toBe(false);
  expect(isStream("?stream")).toBe(true);
  expect(isStream("?stream=1")).toBe(true);
});
