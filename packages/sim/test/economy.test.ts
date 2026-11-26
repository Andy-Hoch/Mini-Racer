import { describe, expect, it } from "vitest";
import {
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
  it("pays more for better places, more laps and harder races", () => {
    const r = (place: number, laps = 3, mul = 1) => raceReward({ place, laps, difficultyMul: mul, fastestLap: false, newRecord: false }).total;
    for (let p = 1; p < 6; p++) expect(r(p)).toBeGreaterThan(r(p + 1));
    expect(r(1, 5)).toBeGreaterThan(r(1, 3));
    expect(r(1, 3, 1.5)).toBeGreaterThan(r(1, 3, 1));
    expect(r(6)).toBeGreaterThan(0);
  });

  it("adds bonuses for fastest lap and records", () => {
    const plain = raceReward({ place: 2, laps: 3, difficultyMul: 1, fastestLap: false, newRecord: false });
    const both = raceReward({ place: 2, laps: 3, difficultyMul: 1, fastestLap: true, newRecord: true });
    expect(both.total).toBe(plain.total + 55);
    expect(both.lines.map((l) => l.label)).toEqual(["Platz 2", "Schnellste Runde", "Neuer Rekord"]);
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
