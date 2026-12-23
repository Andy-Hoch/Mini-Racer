import { describe, expect, it } from "vitest";
import { NO_INPUT } from "@mini-racer/sim";
import { assignPads, padKind, readPad, type PadLike, type PadPart } from "../src/gamepad";

const LEFT = "Joy-Con (L) (STANDARD GAMEPAD Vendor: 057e Product: 2006)";
const RIGHT = "Joy-Con (R) (STANDARD GAMEPAD Vendor: 057e Product: 2007)";
const PAIR = "Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)";
const PRO = "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)";

function pad(id: string, pressed: number[] = [], axes = [0, 0, 0, 0]): PadLike {
  return { id, connected: true, axes, buttons: Array.from({ length: 22 }, (_, i) => ({ pressed: pressed.includes(i) })) };
}
const input = (p: PadLike, part: PadPart = "whole") => readPad({ pad: p, part }).input;

describe("controllers", () => {
  it("tells Joy-Cons apart by name", () => {
    expect([LEFT, "Joy-Con (L) Extended Gamepad", "57e-2006-Joy-Con (L)"].map(padKind)).toEqual(["left", "left", "left"]);
    expect([RIGHT, "Joy-Con (R) Gamepad"].map(padKind)).toEqual(["right", "right"]);
    expect([PAIR, "Joy-Con (L/R) Extended Gamepad", "Nintendo Switch Joy-Con (L/R)"].map(padKind)).toEqual(["pair", "pair", "pair"]);
    expect([PRO, "Xbox Wireless Controller", ""].map(padKind)).toEqual(["other", "other", "other"]);
  });

  it("steers with the stick once it leaves the middle", () => {
    // Positive steering turns left.
    expect(input(pad(PRO, [], [-1, 0, 0, 0])).steer).toBe(1);
    expect(input(pad(PRO, [], [1, 0, 0, 0])).steer).toBe(-1);
    expect(input(pad(PRO, [], [0.2, 0, 0, 0]))).toEqual(NO_INPUT);
    expect(input(pad(PRO, [14])).steer).toBe(1);
  });

  it("drives with a single Joy-Con held sideways", () => {
    for (const id of [LEFT, RIGHT]) {
      expect(input(pad(id, [0]))).toEqual({ ...NO_INPUT, throttle: true });
      expect(input(pad(id, [1, 5], [1, 0]))).toEqual({ throttle: true, brake: true, steer: -1, item: false });
      expect(readPad({ pad: pad(id, [3]), part: "whole" }).reset).toBe(true);
      // The shoulder button at the end is touched by accident.
      expect(readPad({ pad: pad(id, [8]), part: "whole" }).pause).toBe(false);
      expect(readPad({ pad: pad(id, [9]), part: "whole" }).pause).toBe(true);
    }
  });

  it("takes a pair apart: held sideways, each half steers its own way", () => {
    // Held with the rail up, "up" on the left Joy-Con points left, on the right one it points right.
    const up = pad(PAIR, [], [0, -1, 0, -1]);
    expect(input(up, "left").steer).toBe(1);
    expect(input(up, "right").steer).toBe(-1);
    // The other half's buttons do not count.
    const leftGas = pad(PAIR, [14]);
    expect(input(leftGas, "left").throttle).toBe(true);
    expect(input(leftGas, "right")).toEqual(NO_INPUT);
    const rightGas = pad(PAIR, [1]);
    expect(input(rightGas, "right").throttle).toBe(true);
    expect(input(rightGas, "left")).toEqual(NO_INPUT);
  });

  it("gives every button of a pair to one half and one job only", () => {
    for (let b = 0; b < 22; b++) {
      const jobs = (["left", "right"] as const).flatMap((part) => {
        const s = readPad({ pad: pad(PAIR, [b]), part });
        return [s.input.throttle, s.input.brake, s.reset, s.pause].filter(Boolean);
      });
      expect(jobs.length, `button ${b}`).toBeLessThanOrEqual(1);
    }
  });

  it("hands out controllers in a duel", () => {
    const names = (pads: PadLike[]) => assignPads(pads).map((g) => g && [g.pad.id, g.part]);
    expect(names([])).toEqual([null, null]);
    expect(names([pad(PAIR)])).toEqual([[PAIR, "left"], [PAIR, "right"]]);
    expect(names([pad(RIGHT), pad(LEFT)])).toEqual([[LEFT, "whole"], [RIGHT, "whole"]]);
    expect(names([pad(RIGHT)])).toEqual([null, [RIGHT, "whole"]]);
    expect(names([pad(PRO)])).toEqual([[PRO, "whole"], null]);
    expect(names([pad(PAIR), pad(PRO)])).toEqual([[PAIR, "whole"], [PRO, "whole"]]);
    expect(names([pad(LEFT), pad(LEFT)])).toEqual([[LEFT, "whole"], [LEFT, "whole"]]);
  });
});
