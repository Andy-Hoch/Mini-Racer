import { expect, it } from "vitest";
import { compareScores, CUP_MAX_RACES, CUP_POINTS, cupBonus, cupPoints, drawTracks, mulberry32, RACE_FIELD, raceReward, type CupScore } from "../src";

/** A driver's score from the places, the last race being the final. */
const score = (...places: (number | null)[]): CupScore => ({ places, points: places.reduce<number>((s, p, i) => s + cupPoints(p, i === places.length - 1), 0) });

it("points: every place of a full field gets some, the final counts double, no finish no points", () => {
  expect(CUP_POINTS).toHaveLength(RACE_FIELD);
  expect(CUP_POINTS.map((_, i) => cupPoints(i + 1, false))).toEqual([10, 7, 5, 3, 2, 1]);
  expect(CUP_POINTS.map((_, i) => cupPoints(i + 1, true))).toEqual([20, 14, 10, 6, 4, 2]);
  expect([cupPoints(null, true), cupPoints(9, false)]).toEqual([0, 0]);
});

it("equal points: more wins first, then more second places, then the last race", () => {
  const wins = { points: 20, places: [1, 1, null] };
  const steady = { points: 20, places: [2, 2, 1] };
  expect([steady, wins].sort(compareScores)[0]).toBe(wins);
  const early = { points: 17, places: [1, 2] };
  const late = { points: 17, places: [2, 1] };
  expect([early, late].sort(compareScores)[0]).toBe(late);
  expect(compareScores({ points: 0, places: [] }, { points: 0, places: [null] })).toBe(0);
});

it("two wins of three can be overtaken only if the leader does not reach the finish of the final", () => {
  expect(compareScores(score(1, 1, 2), score(2, 2, 1))).toBeLessThan(0);
  expect(compareScores(score(1, 1, null), score(2, 2, 1))).toBeGreaterThan(0);
  // With a third driver in between the final turns it around.
  expect(compareScores(score(1, 1, 3), score(2, 2, 1))).toBeGreaterThan(0);
});

it("bonus: only for who beat somebody, less than the races themselves pay", () => {
  expect([1, 2, 3, 4].map((p) => cupBonus(p, 6, 5))).toEqual([250, 150, 75, 0]);
  expect([1, 2].map((p) => cupBonus(p, 2, 3))).toEqual([30, 0]);
  expect(cupBonus(1, 1, 3)).toBe(0);
  for (let field = 2; field <= RACE_FIELD; field++) {
    const race = raceReward({ place: 1, field, laps: 4, difficultyMul: 1, fastestLap: false, newRecord: false }).total;
    expect(cupBonus(1, field, CUP_MAX_RACES)).toBeLessThan(race * CUP_MAX_RACES * 0.6);
  }
});

it("the dice repeat a track only when there are too few, and not at once", () => {
  for (let seed = 1; seed < 200; seed++) {
    const rng = mulberry32(seed);
    expect(new Set(drawTracks(["a", "b", "c", "d", "e", "f"], 5, rng)).size).toBe(5);
    const few = drawTracks(["a", "b"], 5, rng);
    expect(few).toHaveLength(5);
    few.forEach((id, i) => expect(id).not.toBe(few[i + 1]));
  }
  expect(drawTracks(["a"], 3)).toEqual(["a", "a", "a"]);
});
