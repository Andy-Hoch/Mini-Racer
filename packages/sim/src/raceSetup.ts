import { carById, carsOn } from "./data/cars";
import { NO_TUNING, type CarTuning } from "./car";
import { DIFFICULTY_MUL, RACE_FIELD, RACE_LAPS, rivalTuning, uniformTuning, type Difficulty } from "./economy";
import { isVast, type Track, type TrackDef } from "./track";
import { createWorld, TICK_RATE, type RacerSetup, type World } from "./world";

export type GameMode = "race" | "timeTrial";

/** Everything a single-player run depends on. The server hands it out, client and server build the same race from it. */
export interface RunSetup {
  mode: GameMode;
  trackId: string;
  carId: string;
  difficulty: Difficulty;
  seed: number;
  tuning: CarTuning;
  color: number;
  /** Computer drivers without any tuning, for somebody who has never finished a race. */
  stockRivals?: boolean;
}

export interface DifficultyDef {
  /** Computer skill range (best rival first). */
  skill: [number, number];
  /** Catch-up help for the computer. */
  rubber: number;
  /** Computer tuning: at least `level` (fixed profile); with `ahead`, also that many levels above the player's car on every part. */
  tuning: { level: number; ahead?: number };
  /** Coin and EP multiplier. */
  coins: number;
  label: string;
}

/** Normal is the old "Schwer"; Schwer keeps the rivals one tuning level ahead of you. */
export const DIFFICULTY: Record<Difficulty, DifficultyDef> = {
  normal: { skill: [0.8, 1], rubber: 1.2, tuning: { level: 3 }, coins: DIFFICULTY_MUL.normal, label: "Normal" },
  hard: { skill: [0.9, 1], rubber: 1.4, tuning: { level: 3, ahead: 1 }, coins: DIFFICULTY_MUL.hard, label: "Schwer" },
};

export function rivalTuningFor(d: DifficultyDef, player: CarTuning): CarTuning {
  const base = uniformTuning(d.tuning.level);
  if (d.tuning.ahead === undefined) return base;
  const ahead = rivalTuning(player, d.tuning.ahead);
  const out = { ...base };
  for (const k of Object.keys(out) as (keyof CarTuning)[]) out[k] = Math.max(base[k], ahead[k]);
  return out;
}

const RIVALS = [
  { name: "Turbo-Tina", color: 0x2d9cdb },
  { name: "Rudi Rost", color: 0xf2994a },
  { name: "Kurven-Kalle", color: 0x27ae60 },
  { name: "Drift-Doris", color: 0xbb6bd9 },
  { name: "Speedy Sepp", color: 0xf2c94c },
];

export const TIME_TRIAL_LAPS = 99;

/** Laps of a race on this track. */
export function raceLaps(def: Pick<TrackDef, "laps">): number {
  return def.laps ?? RACE_LAPS;
}

/** How many ordinary laps one lap here counts as: a whole race is always worth RACE_LAPS of them. */
export function lapWorth(def: Pick<TrackDef, "laps">): number {
  return RACE_LAPS / raceLaps(def);
}

/** A race among people ends this long after the winner, even if somebody is still driving. */
export function afterWinnerTicks(track: Track): number {
  return (isVast(track) ? 120 : 60) * TICK_RATE;
}

/** The world of a single-player run; the player is always the last racer. */
export function createRunWorld(s: RunSetup, track: Track): World {
  const player: RacerSetup = { name: "Du", isPlayer: true, car: carById(s.carId), color: s.color, tuning: s.tuning };
  // Alone on the track, racing your own best lap.
  if (s.mode === "timeTrial") return createWorld({ track, racers: [player], totalLaps: TIME_TRIAL_LAPS, seed: s.seed, rubberBand: 0 });
  const diff = DIFFICULTY[s.difficulty];
  const racers: RacerSetup[] = [];
  const cars = carsOn(track.def);
  const tuning = s.stockRivals ? NO_TUNING : rivalTuningFor(diff, s.tuning);
  // Always a full grid: computer drivers fill up to RACE_FIELD.
  // Player starts at the back of the grid: more overtaking, more fun.
  const opponents = RACE_FIELD - 1;
  for (let i = 0; i < opponents; i++) {
    const rival = RIVALS[i % RIVALS.length];
    racers.push({
      name: rival.name,
      isPlayer: false,
      car: cars[(i + s.seed) % cars.length],
      color: rival.color,
      aiSkill: diff.skill[1] - ((diff.skill[1] - diff.skill[0]) * i) / (opponents - 1),
      tuning,
    });
  }
  racers.push(player);
  return createWorld({ track, racers, totalLaps: raceLaps(track.def), seed: s.seed, rubberBand: diff.rubber });
}

export interface OnlineDriver {
  name: string;
  carId: string;
  color: number;
  tuning: CarTuning;
  /** Has not found the treasure of this track yet. It only lies there in a grand prix. */
  treasure?: boolean;
}

/** An online race: only humans, in grid order, nobody gets catch-up help. `fuelStop`: a race of a grand prix. */
export function createOnlineWorld(track: Track, drivers: OnlineDriver[], seed: number, fuelStop = false): World {
  const racers = drivers.map((d): RacerSetup => ({ name: d.name, isPlayer: true, car: carById(d.carId), color: d.color, tuning: d.tuning, treasure: fuelStop && d.treasure }));
  return createWorld({ track, racers, totalLaps: raceLaps(track.def), seed, rubberBand: 0, fuelStop });
}
