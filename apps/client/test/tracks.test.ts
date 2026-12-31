import { describe, expect, it } from "vitest";
import type { CupState } from "@mini-racer/protocol";
import { carFor, nextTrack, oneCar } from "../src/tracks";

describe("which car on which track", () => {
  it("on the kart track everybody gets a kart, elsewhere what they like", () => {
    expect(carFor("schumiring", "rakete")).toBe("kart");
    expect(carFor("monaco", "rakete")).toBe("rakete");
    expect([oneCar("schumiring"), oneCar("monaco")]).toEqual([true, false]);
  });

  it("knows where the next race of a lobby is, also in a grand prix and after it", () => {
    const cup = (phase: CupState["phase"], race: number): CupState => ({ tracks: ["kueche", "monaco", "schumiring"], race, phase, startsIn: null, complete: false, table: [] });
    expect(nextTrack({ cup: null, trackId: "bad" })).toBe("bad");
    expect(nextTrack({ cup: cup("planned", 0), trackId: "bad" })).toBe("kueche");
    expect(nextTrack({ cup: cup("break", 2), trackId: "monaco" })).toBe("schumiring");
    expect(nextTrack({ cup: cup("over", 2), trackId: "schumiring" })).toBe("kueche");
  });
});
