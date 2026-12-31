import { describe, expect, it } from "vitest";
import { buildTrack, carById, carHitbox, carOn, carParams, CARS, carsOn, createRunWorld, createWorld, DT, NO_TUNING, stepWorld, TRACKS } from "../src";

const trackOf = (id: string) => buildTrack(TRACKS.find((d) => d.id === id)!);

/** Seconds for two laps alone on the track, driven by the computer. */
function alone(trackId: string, carId: string): number {
  const world = createWorld({ track: trackOf(trackId), totalLaps: 2, skipCountdown: true, seed: 2, racers: [{ name: "A", isPlayer: false, car: carById(carId), color: 0, aiSkill: 0.95 }] });
  const [r] = world.racers;
  while (!r.finished && world.tick < 60 * 300) stepWorld(world, {}, DT);
  expect(r.finished).toBe(true);
  return r.finishTime;
}

describe("the kart", () => {
  it("is the smallest car of all, tuned or not", () => {
    for (const t of [NO_TUNING, { ...NO_TUNING, engine: 5, gearbox: 5, tires: 5 }]) {
      const kart = carHitbox("kart", t);
      for (const c of CARS) {
        if (c.id === "kart") continue;
        const other = carHitbox(c.shape, t);
        expect(kart.halfL * kart.halfW, c.id).toBeLessThan(other.halfL * other.halfW);
        expect(kart.halfW, c.id).toBeLessThan(other.halfW);
      }
    }
  });

  it("is the slowest car and turns no quicker than the Flitzer", () => {
    const kart = carParams(carById("kart"));
    for (const c of CARS) if (c.id !== "kart") expect(kart.maxSpeed, c.id).toBeLessThan(carParams(c).maxSpeed * 0.9);
    expect(kart.turnRate).toBeLessThanOrEqual(carParams(carById("flitzer")).turnRate);
  });

  it("is free, but on wide tracks no match for the Flitzer", () => {
    expect(carById("kart").price).toBe(0);
    for (const id of ["waldpark", "karlmayring"]) expect(alone(id, "kart"), id).toBeGreaterThan(alone(id, "flitzer") * 1.02);
  });
});

describe("the computer drivers' cars", () => {
  it("are five different ones, whatever the dice say", () => {
    const track = trackOf("waldpark");
    for (let seed = 0; seed < 20; seed++) {
      const w = createRunWorld({ mode: "race", trackId: "waldpark", carId: "kart", difficulty: "normal", seed, tuning: NO_TUNING, color: 0 }, track);
      expect(new Set(w.racers.filter((r) => !r.isPlayer).map((r) => r.car.id)).size, `${seed}`).toBe(5);
    }
  });
});

describe("the first race", () => {
  it("is against computer drivers without tuning, later ones have theirs", () => {
    const track = trackOf("schumiring");
    const rivals = (stockRivals?: boolean) => {
      const w = createRunWorld({ mode: "race", trackId: "schumiring", carId: "kart", difficulty: "normal", seed: 1, tuning: NO_TUNING, color: 0, stockRivals }, track);
      return w.racers.filter((r) => !r.isPlayer).map((r) => r.tuning.engine);
    };
    expect(rivals(true)).toEqual([0, 0, 0, 0, 0]);
    expect(rivals()).toEqual([3, 3, 3, 3, 3]);
  });
});

describe("the kart track", () => {
  const track = trackOf("schumiring");

  it("is for karts only, all others are for everybody", () => {
    expect(TRACKS.filter((d) => d.car).map((d) => [d.id, d.car])).toEqual([["schumiring", "kart"]]);
    expect(carsOn(track.def).map((c) => c.id)).toEqual(["kart"]);
    expect(carOn(track.def, "rakete")).toBe("kart");
    const park = TRACKS.find((d) => d.id === "waldpark")!;
    expect(carsOn(park)).toEqual(CARS);
    expect(carOn(park, "rakete")).toBe("rakete");
  });

  it("is narrower than any other, yet two tuned karts fit side by side on it", () => {
    const mean = (hw: Float64Array) => hw.reduce((a, b) => a + b) / hw.length;
    const others = TRACKS.filter((d) => d.id !== "schumiring").map((d) => mean(buildTrack(d).hw));
    expect(mean(track.hw)).toBeLessThan(Math.min(...others) * 0.75);
    const tuned = carHitbox("kart", { ...NO_TUNING, engine: 3, gearbox: 3, tires: 3 });
    expect(Math.min(...track.hw)).toBeGreaterThan(2 * tuned.halfW);
  });

  it("puts all computer drivers into karts, and they stay close together", () => {
    const w = createRunWorld({ mode: "race", trackId: "schumiring", carId: "kart", difficulty: "normal", seed: 3, tuning: NO_TUNING, color: 0 }, track);
    expect(w.racers.map((r) => r.car.id)).toEqual(Array(6).fill("kart"));
    const rivals = w.racers.filter((r) => !r.isPlayer);
    while (rivals.some((r) => !r.finished) && w.tick < 60 * 300) stepWorld(w, {}, DT);
    const times = rivals.map((r) => r.finishTime);
    expect(rivals.every((r) => r.finished)).toBe(true);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(25);
  }, 30_000);
});
