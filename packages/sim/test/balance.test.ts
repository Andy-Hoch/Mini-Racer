import { describe, expect, it } from "vitest";
import { carById, TRACK_UNLOCK_XP } from "../src";
import { MODEL_PLAYERS, progressPath, progressTable, racesForCoins, racesForXp, racesTo } from "../src/balance";

/** Pins the progress curve of the reference player (Normal, full field of 6, 4 laps, 3rd place). */
describe("balance targets", () => {
  const ref = MODEL_PLAYERS[0];

  it("the second car takes about 8 to 12 races when bought straight away", () => {
    const races = racesForCoins(carById("seifenkiste").price, ref);
    expect(races).toBeGreaterThanOrEqual(8);
    expect(races).toBeLessThanOrEqual(12);
  });

  it("the last track takes about 70 to 100 races", () => {
    const races = racesForXp(Math.max(...Object.values(TRACK_UNLOCK_XP)), ref);
    expect(races).toBeGreaterThanOrEqual(70);
    expect(races).toBeLessThanOrEqual(100);
  });

  it("on the path, the rocket comes after about 150 to 220 races", () => {
    expect(racesTo("buy-rakete")).toBeGreaterThanOrEqual(150);
    expect(racesTo("buy-rakete")).toBeLessThanOrEqual(220);
  });

  it("everything bought and maxed out is a long-term goal", () => {
    const last = progressPath().at(-1)!;
    expect(racesForCoins(last.total, ref)).toBeGreaterThanOrEqual(400);
  });

  it("better players get there faster", () => {
    for (const m of MODEL_PLAYERS.slice(1)) expect(racesTo("buy-rakete", m)).toBeLessThan(racesTo("buy-rakete", ref));
  });

  it("the table lists every milestone and every locked track", () => {
    const tracks = Object.values(TRACK_UNLOCK_XP).filter((x) => x > 0).length;
    expect(progressTable().length).toBe(progressPath().length + tracks);
  });
});
