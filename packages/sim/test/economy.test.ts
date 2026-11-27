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
  levelCost,
  raceReward,
  rivalTuning,
  timeTrialReward,
  tunedStats,
  tuningDelta,
  tuningRules,
  TUNING_PARTS,
  uniformTuning,
  upgradeCost,
  upgradeCostBetween,
  RACE_LAPS,
} from "../src";

describe("economy", () => {
  const pay = (place: number, field: number, laps = RACE_LAPS, mul = 1) =>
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
    expect(pay(1, 6, 5)).toBeGreaterThan(pay(1, 6, 4));
    expect(pay(1, 6, RACE_LAPS, 1.5)).toBeGreaterThan(pay(1, 6, RACE_LAPS, 1));
    expect(pay(1, 6, RACE_LAPS, 0.7)).toBeLessThan(pay(1, 6, RACE_LAPS, 1));
    expect(pay(6, 6)).toBeGreaterThan(0);
  });

  it("adds bonuses for fastest lap and records", () => {
    const plain = raceReward({ place: 2, field: 6, laps: RACE_LAPS, difficultyMul: 1, fastestLap: false, newRecord: false });
    const both = raceReward({ place: 2, field: 6, laps: RACE_LAPS, difficultyMul: 1, fastestLap: true, newRecord: true });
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

  it("upgradeCostBetween adds up the single levels in between", () => {
    const car = carById("muscle");
    const from = { ...NO_TUNING, engine: 1 };
    const to = { ...NO_TUNING, engine: 3, tires: 1 };
    const expected = upgradeCost(car, "engine", 2) + upgradeCost(car, "engine", 3) + upgradeCost(car, "tires", 1);
    expect(upgradeCostBetween(car, from, to)).toBe(expected);
    expect(upgradeCostBetween(car, to, to)).toBe(0);
  });

  it("each tuning level costs at least 1.5 times the one before", () => {
    for (let l = 2; l <= MAX_TUNING_LEVEL; l++) expect(levelCost(l)).toBeGreaterThanOrEqual(1.5 * levelCost(l - 1));
  });

  it("each car costs at least 1.5 times the one before", () => {
    const prices = CARS.map((c) => c.price).filter((p) => p > 0).sort((a, b) => a - b);
    for (let i = 1; i < prices.length; i++) expect(prices[i]).toBeGreaterThanOrEqual(1.5 * prices[i - 1]);
  });

  it("everything on max makes every stat of every car better", () => {
    const max = MAX_TUNING_LEVEL;
    const all = { engine: max, gearbox: max, tires: max, steering: max, armor: max };
    for (const car of CARS) {
      const base = carParams(car, NO_TUNING);
      const full = carParams(car, all);
      expect(full.maxSpeed).toBeGreaterThan(base.maxSpeed);
      expect(full.accel).toBeGreaterThan(base.accel);
      expect(full.turnRate).toBeGreaterThan(base.turnRate);
      expect(full.grip).toBeGreaterThan(base.grip);
      expect(full.mass).toBeGreaterThan(base.mass);
    }
  });

  it("computer tuning still makes the car faster on every count but steering stays tame", () => {
    for (const car of CARS) {
      const base = carParams(car, NO_TUNING);
      const ai = carParams(car, uniformTuning(3));
      expect(ai.maxSpeed).toBeGreaterThan(base.maxSpeed);
      expect(ai.accel).toBeGreaterThan(base.accel);
      expect(ai.grip).toBeGreaterThan(base.grip);
    }
  });

  it("rivals on hard stay one level ahead of the player, capped at max", () => {
    const player = { ...NO_TUNING, engine: 2, tires: 5 };
    const rival = rivalTuning(player, 1);
    expect(rival).toEqual({ engine: 3, gearbox: 1, tires: 5, steering: 1, armor: 1 });
  });
});

describe("tuning trade-offs", () => {
  const flitzer = carById("flitzer");
  it("every part raises its stat and lowers another one", () => {
    for (const p of TUNING_PARTS) {
      expect(p.penalty).not.toBe(p.stat);
      const st = tunedStats(flitzer, { ...NO_TUNING, [p.id]: 1 });
      expect(st[p.stat], p.id).toBeCloseTo(flitzer.stats[p.stat] + tuningRules.bonus);
      expect(st[p.penalty], p.id).toBeCloseTo(flitzer.stats[p.penalty] - tuningRules.penalty);
    }
  });

  it("no stat drops below the floor", () => {
    const rakete = carById("rakete");
    const st = tunedStats(rakete, { ...NO_TUNING, engine: MAX_TUNING_LEVEL, steering: MAX_TUNING_LEVEL });
    expect(st.grip).toBe(tuningRules.minStat);
  });

  it("tuningDelta is the difference the workshop shows", () => {
    const t = { ...NO_TUNING, engine: 2, gearbox: 1 };
    const d = tuningDelta(t);
    expect(d.speed).toBeCloseTo(2 * tuningRules.bonus - tuningRules.penalty);
    expect(d.grip).toBeCloseTo(-2 * tuningRules.penalty);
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
