import { NO_TUNING, type CarDef, type CarStats, type CarTuning } from "./car";

/** Coins and upgrades (phase 3). Pure functions: the client stores the profile. */

export const START_COINS = 150;
export const MAX_TUNING_LEVEL = 5;

export type TuningPart = "engine" | "gearbox" | "tires" | "steering" | "armor";

export interface PartInfo {
  id: TuningPart;
  name: string;
  description: string;
  /** The car stat this part raises. */
  stat: keyof CarStats;
  /** Price factor relative to the other parts. */
  factor: number;
}

export const TUNING_PARTS: PartInfo[] = [
  { id: "engine", name: "Motor", description: "Höheres Spitzentempo.", stat: "speed", factor: 1.3 },
  { id: "gearbox", name: "Getriebe", description: "Schneller auf Tempo, auch nach Remplern.", stat: "accel", factor: 1.1 },
  { id: "tires", name: "Reifen", description: "Mehr Grip, oder im Drift-Modus längere Drifts.", stat: "grip", factor: 0.9 },
  { id: "steering", name: "Lenkung", description: "Das Auto dreht sich schneller.", stat: "steering", factor: 0.8 },
  { id: "armor", name: "Panzerung", description: "Schwerer: schiebt andere weg, wird selbst weniger geschubst.", stat: "weight", factor: 0.6 },
];

/** Base cost to reach each level (index = target level). */
const LEVEL_COST = [0, 60, 110, 180, 280, 420];

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** Price of raising `part` on `car` to `level` (1..MAX). Pricier cars have pricier parts. */
export function upgradeCost(car: CarDef, part: TuningPart, level: number): number {
  if (level < 1 || level > MAX_TUNING_LEVEL) return Infinity;
  const info = TUNING_PARTS.find((p) => p.id === part)!;
  const carClass = 1 + car.price / 3000;
  return round5(LEVEL_COST[level] * info.factor * carClass);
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

/** A tuning object with every part on the same level (computer drivers). */
export function uniformTuning(level: number): CarTuning {
  const l = Math.max(0, Math.min(MAX_TUNING_LEVEL, Math.round(level)));
  return { ...NO_TUNING, engine: l, gearbox: l, tires: l, steering: l, armor: 0 };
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
  /** Multiplier for the difficulty (easy < 1 < hard). */
  difficultyMul: number;
  /** Player drove the fastest lap of the race. */
  fastestLap: boolean;
  /** Player set a new personal record on this track. */
  newRecord: boolean;
}

/**
 * Base coins by the number of opponents finishing behind you (index, capped
 * at 5). Last (0 behind) pays the same as second-to-last (1 behind), and
 * 1st of 3 pays the same as 3rd of 5: what counts is how many you beat.
 */
export const BEATEN_COINS = [25, 25, 45, 70, 105, 150];

/** Coins for a finished race: by opponents beaten (scaled by laps and difficulty), plus bonuses. */
export function raceReward(r: RaceRewardInput): Reward {
  const place = Math.max(1, Math.min(r.field, r.place));
  const behind = Math.max(0, r.field - place);
  const base = BEATEN_COINS[Math.min(BEATEN_COINS.length - 1, behind)];
  const label = `Platz ${place} von ${r.field} · ${behind} Gegner hinter dir`;
  const lines: RewardLine[] = [{ label, coins: round5(base * (r.laps / 3) * r.difficultyMul) }];
  if (r.fastestLap) lines.push({ label: "Schnellste Runde", coins: 30 });
  if (r.newRecord) lines.push({ label: "Neuer Rekord", coins: 25 });
  return { total: lines.reduce((s, l) => s + l.coins, 0), lines };
}

/** Coins for a time-trial session: a few per lap (up to ten laps), more for a record. */
export function timeTrialReward(laps: number, newRecord: boolean): Reward {
  const lines: RewardLine[] = [];
  const counted = Math.min(10, laps);
  if (counted > 0) lines.push({ label: `${counted} ${counted === 1 ? "Runde" : "Runden"}`, coins: counted * 8 });
  if (newRecord) lines.push({ label: "Neuer Rekord", coins: 40 });
  return { total: lines.reduce((s, l) => s + l.coins, 0), lines };
}
