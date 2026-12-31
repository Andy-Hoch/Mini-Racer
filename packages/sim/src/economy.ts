import { dpowi } from "./dmath";
import { NO_TUNING, type CarDef, type CarTuning } from "./car";
import { MAX_TUNING_LEVEL, partInfo, TUNING_PARTS, type TuningPart } from "./tuning";

/**
 * Coins and upgrades. Pure functions: the client stores the profile.
 * Every knob sits in `economyTuning`, so `npm run balance` and the tests see
 * the same numbers the game uses.
 */

export const economyTuning = {
  startCoins: 150,
  /** Price of tuning level 1 before part factor and car class. */
  levelBase: 80,
  /** Each further level costs this many times the one before. */
  levelGrowth: 1.9,
  /** Car class for parts: 1 + car price / divisor (pricier cars, pricier parts). */
  carClassDivisor: 6000,
  /** Base coins by opponents finishing behind you (index, capped at the end). */
  beatenCoins: [25, 25, 45, 70, 105, 150],
  fastestLapCoins: 30,
  recordCoins: 25,
  timeTrialLapCoins: 8,
  timeTrialMaxLaps: 10,
  timeTrialRecordCoins: 40,
  /** Grand prix: the winner gets this per race and opponent ... */
  cupCoins: 10,
  /** ... and the first three these shares of it. */
  cupShares: [1, 0.6, 0.3],
};

export const START_COINS = economyTuning.startCoins;

/** For the treasure in a blind alley (see DeadEndDef), once per driver. */
export const TREASURE_COINS = 10_000;

/** Every race: 4 laps (unless the track says otherwise, see raceLaps), 6 drivers (in single player: you plus 5 computer drivers). */
export const RACE_LAPS = 4;
export const RACE_FIELD = 6;

export type Difficulty = "normal" | "hard";

/** Coin and EP multiplier per difficulty. */
export const DIFFICULTY_MUL: Record<Difficulty, number> = { normal: 1, hard: 1.4 };

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** Base price of a tuning level (1..MAX), before part factor and car class. */
export function levelCost(level: number): number {
  return economyTuning.levelBase * dpowi(economyTuning.levelGrowth, level - 1);
}

/** Price of raising `part` on `car` to `level` (1..MAX). Pricier cars have pricier parts. */
export function upgradeCost(car: CarDef, part: TuningPart, level: number): number {
  if (level < 1 || level > MAX_TUNING_LEVEL) return Infinity;
  const carClass = 1 + car.price / economyTuning.carClassDivisor;
  return round5(levelCost(level) * partInfo(part).factor * carClass);
}

/** Price of going from tuning `from` to `to` on `car` (levels below `from` cost nothing). */
export function upgradeCostBetween(car: CarDef, from: CarTuning, to: CarTuning): number {
  let sum = 0;
  for (const p of TUNING_PARTS) for (let l = from[p.id] + 1; l <= to[p.id]; l++) sum += upgradeCost(car, p.id, l);
  return sum;
}

/** Everything a car's tuning costs from stock up to `level` on every part. */
export function tuningCostTo(car: CarDef, level: number): number {
  let sum = 0;
  for (const p of TUNING_PARTS) for (let l = 1; l <= level; l++) sum += upgradeCost(car, p.id, l);
  return sum;
}

/** Paint shop: twelve colours, one price for a new coat. */
export const PAINT_COLORS = [
  0xe8452c, 0xf28a2e, 0xf2b134, 0x3f9b4b, 0x7fd6a8, 0x2fb7b0,
  0x2d6cdf, 0x9b59d0, 0xf6a6c8, 0xb9c0c9, 0x222831, 0xf4f1ea,
];
export const PAINT_NAMES: Record<number, string> = {
  0xe8452c: "Rot",
  0xf28a2e: "Orange",
  0xf2b134: "Gelb",
  0x3f9b4b: "Grün",
  0x7fd6a8: "Mint",
  0x2fb7b0: "Türkis",
  0x2d6cdf: "Blau",
  0x9b59d0: "Lila",
  0xf6a6c8: "Rosa",
  0xb9c0c9: "Silber",
  0x222831: "Schwarz",
  0xf4f1ea: "Weiß",
};
export const PAINT_COST = 100;

/** A random colour from the palette (`rng` returns 0..1, e.g. Math.random). */
export function randomPaint(rng: () => number = Math.random): number {
  return PAINT_COLORS[Math.min(PAINT_COLORS.length - 1, Math.floor(rng() * PAINT_COLORS.length))];
}

const clampLevel = (n: number) => Math.max(0, Math.min(MAX_TUNING_LEVEL, Math.round(n)));

/**
 * Tuning for computer drivers on a fixed level: engine, gearbox and tyres
 * full, steering half (it costs grip), no armour.
 */
export function uniformTuning(level: number): CarTuning {
  const l = clampLevel(level);
  return { ...NO_TUNING, engine: l, gearbox: l, tires: l, steering: clampLevel(Math.ceil(l / 2)), armor: 0 };
}

/** Tuning for computer drivers that stay `extra` levels ahead of the player on every part. */
export function rivalTuning(player: CarTuning, extra = 1): CarTuning {
  const t = { ...NO_TUNING };
  for (const p of TUNING_PARTS) t[p.id] = clampLevel((player[p.id] ?? 0) + extra);
  return t;
}

export interface RewardLine {
  label: string;
  coins: number;
}

export interface Reward {
  total: number;
  lines: RewardLine[];
}

export interface RaceRewardInput {
  place: number;
  /** Number of racers including the player. */
  field: number;
  laps: number;
  /** Multiplier for the difficulty (normal = 1, hard > 1). */
  difficultyMul: number;
  /** Player drove the fastest lap of the race. */
  fastestLap: boolean;
  /** Player set a new personal record on this track. */
  newRecord: boolean;
}

/**
 * Base coins by the number of opponents finishing behind you (see
 * economyTuning.beatenCoins). Last (0 behind) pays the same as
 * second-to-last (1 behind), and 1st of 3 pays the same as 3rd of 5: what
 * counts is how many you beat.
 */
export const BEATEN_COINS = economyTuning.beatenCoins;

/** Coins for a finished race: by opponents beaten (scaled by laps against RACE_LAPS and difficulty), plus bonuses. */
export function raceReward(r: RaceRewardInput): Reward {
  const place = Math.max(1, Math.min(r.field, r.place));
  const behind = Math.max(0, r.field - place);
  const base = BEATEN_COINS[Math.min(BEATEN_COINS.length - 1, behind)];
  const label = `Platz ${place} von ${r.field} · ${behind} Gegner hinter dir`;
  const lines: RewardLine[] = [{ label, coins: round5(base * (r.laps / RACE_LAPS) * r.difficultyMul) }];
  if (r.fastestLap) lines.push({ label: "Schnellste Runde", coins: economyTuning.fastestLapCoins });
  if (r.newRecord) lines.push({ label: "Neuer Rekord", coins: economyTuning.recordCoins });
  return { total: lines.reduce((s, l) => s + l.coins, 0), lines };
}

/**
 * Coins for a time-trial session: a few per lap (up to ten laps), more for a
 * record. `worth`: how many ordinary laps one of these counts as (see lapWorth).
 */
export function timeTrialReward(laps: number, newRecord: boolean, worth = 1): Reward {
  const lines: RewardLine[] = [];
  const counted = Math.min(economyTuning.timeTrialMaxLaps, laps * worth);
  const driven = Math.ceil(counted / worth);
  if (counted > 0)
    lines.push({ label: `${driven} ${driven === 1 ? "Runde" : "Runden"}`, coins: Math.round(counted * economyTuning.timeTrialLapCoins) });
  if (newRecord) lines.push({ label: "Neuer Rekord", coins: economyTuning.timeTrialRecordCoins });
  return { total: lines.reduce((s, l) => s + l.coins, 0), lines };
}

/** Coins on top for the first three of a grand prix with `field` drivers. Nothing for whoever beat nobody. */
export function cupBonus(place: number, field: number, races: number): number {
  const share = economyTuning.cupShares[place - 1];
  return share && place < field ? round5(economyTuning.cupCoins * races * (field - 1) * share) : 0;
}
