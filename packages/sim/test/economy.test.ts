import { describe, expect, it } from "vitest";
import {
  PAINT_COLORS,
  PAINT_COST,
  PAINT_NAMES,
  randomPaint,
  CARS,
  carById,
  carParams,
  MAX_TUNING_LEVEL,
  NO_TUNING,
  raceReward,
  timeTrialReward,
  TUNING_PARTS,
  uniformTuning,
  upgradeCost,
} from "../src";

describe("economy", () => {
  const pay = (place: number, field: number, laps = 3, mul = 1) =>
    raceReward({ place, field, laps, difficultyMul: mul, fastestLap: false, newRecord: false }).total;

  it("pays by opponents beaten: 1st of 3 earns the same as 3rd of 5", () => {
    expect(pay(1, 3)).toBe(pay(3, 5));
    expect(pay(1, 4)).toBe(pay(3, 6));
    expect(pay(2, 4)).toBe(pay(4, 6));
  });

  it("last and second-to-last always earn the same", () => {
    for (let field = 2; field <= 6; field++) expect(pay(field, field), `field ${field}`).toBe(pay(field - 1, field));
  });

  it("a win is worth more the more opponents there are", () => {
    for (let field = 2; field < 6; field++) expect(pay(1, field + 1)).toBeGreaterThan(pay(1, field));
    expect(pay(1, 6)).toBe(150);
  });

  it("a better place never earns less, more laps and harder races earn more", () => {
    for (let field = 2; field <= 6; field++) {
      for (let p = 1; p < field; p++) expect(pay(p, field)).toBeGreaterThanOrEqual(pay(p + 1, field));
    }
    expect(pay(1, 6, 5)).toBeGreaterThan(pay(1, 6, 3));
    expect(pay(1, 6, 3, 1.5)).toBeGreaterThan(pay(1, 6, 3, 1));
    expect(pay(1, 6, 3, 0.7)).toBeLessThan(pay(1, 6, 3, 1));
    expect(pay(6, 6)).toBeGreaterThan(0);
  });

  it("adds bonuses for fastest lap and records", () => {
    const plain = raceReward({ place: 2, field: 6, laps: 3, difficultyMul: 1, fastestLap: false, newRecord: false });
    const both = raceReward({ place: 2, field: 6, laps: 3, difficultyMul: 1, fastestLap: true, newRecord: true });
    expect(both.total).toBe(plain.total + 55);
    expect(both.lines.map((l) => l.label)).toEqual(["Platz 2 von 6 · 4 Gegner hinter dir", "Schnellste Runde", "Neuer Rekord"]);
  });

  it("time trials pay per lap, capped, with a record bonus", () => {
    expect(timeTrialReward(0, false).total).toBe(0);
    expect(timeTrialReward(3, false).total).toBe(24);
    expect(timeTrialReward(40, false).total).toBe(timeTrialReward(10, false).total);
    expect(timeTrialReward(3, true).total).toBe(64);
  });

  it("upgrades get pricier per level and on pricier cars", () => {
    for (const part of TUNING_PARTS) {
      for (let l = 1; l < MAX_TUNING_LEVEL; l++) {
        expect(upgradeCost(carById("flitzer"), part.id, l + 1)).toBeGreaterThan(upgradeCost(carById("flitzer"), part.id, l));
      }
      expect(upgradeCost(carById("rakete"), part.id, 1)).toBeGreaterThan(upgradeCost(carById("flitzer"), part.id, 1));
      expect(upgradeCost(carById("flitzer"), part.id, MAX_TUNING_LEVEL + 1)).toBe(Infinity);
    }
  });

  it("tuning makes a car measurably better, drift tyres lower the grip", () => {
    for (const car of CARS) {
      const base = carParams(car, NO_TUNING);
      const full = carParams(car, uniformTuning(MAX_TUNING_LEVEL));
      expect(full.maxSpeed).toBeGreaterThan(base.maxSpeed);
      expect(full.accel).toBeGreaterThan(base.accel);
      expect(full.turnRate).toBeGreaterThan(base.turnRate);
      expect(full.grip).toBeGreaterThan(base.grip);
      const drift = carParams(car, { ...uniformTuning(MAX_TUNING_LEVEL), tireMode: "drift" });
      expect(drift.grip).toBeLessThanOrEqual(base.grip);
    }
  });
});

describe("paint", () => {
  it("offers twelve different colours, each with a name", () => {
    expect(new Set(PAINT_COLORS).size).toBe(12);
    for (const c of PAINT_COLORS) expect(PAINT_NAMES[c]).toBeTruthy();
    expect(PAINT_COST).toBe(100);
  });

  it("random paint always comes from the palette", () => {
    for (const v of [0, 0.2, 0.5, 0.999, 1]) expect(PAINT_COLORS).toContain(randomPaint(() => v));
  });
});
