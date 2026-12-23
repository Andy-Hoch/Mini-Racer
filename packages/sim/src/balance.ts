import { NO_TUNING, type CarDef, type CarStats } from "./car";
import { CARS, carById } from "./data/cars";
import { TRACKS } from "./data/tracks";
import { DIFFICULTY_MUL, economyTuning, RACE_FIELD, RACE_LAPS, raceReward, tuningCostTo, upgradeCost, type Difficulty } from "./economy";
import { raceXp, TRACK_PRICE, tracksByUnlock, trackUnlockXp } from "./progression";
import { MAX_TUNING_LEVEL, TUNING_PARTS, tunedStats } from "./tuning";

/**
 * Balancing calculator: how many races a typical player needs for each
 * purchase and each track. Pure functions; `npm run balance` prints them and
 * the tests pin the targets.
 */

export interface ModelPlayer {
  label: string;
  difficulty: Difficulty;
  place: number;
  field: number;
  laps: number;
}

/** The reference player is the first one: Normal, a full field, 3rd place. */
export const MODEL_PLAYERS: ModelPlayer[] = [
  { label: "Normal P3", difficulty: "normal", place: 3, field: RACE_FIELD, laps: RACE_LAPS },
  { label: "Normal P1", difficulty: "normal", place: 1, field: RACE_FIELD, laps: RACE_LAPS },
  { label: "Schwer P3", difficulty: "hard", place: 3, field: RACE_FIELD, laps: RACE_LAPS },
];

export function coinsPerRace(m: ModelPlayer): number {
  const difficultyMul = DIFFICULTY_MUL[m.difficulty];
  return raceReward({ place: m.place, field: m.field, laps: m.laps, difficultyMul, fastestLap: false, newRecord: false }).total;
}

export function xpPerRace(m: ModelPlayer): number {
  return raceXp({ place: m.place, field: m.field, laps: m.laps, difficultyMul: DIFFICULTY_MUL[m.difficulty] });
}

/** Races until `coins` in total have been spent, counting the start money. */
export function racesForCoins(coins: number, m: ModelPlayer): number {
  return Math.ceil(Math.max(0, coins - economyTuning.startCoins) / coinsPerRace(m));
}

export function racesForXp(xp: number, m: ModelPlayer): number {
  return Math.ceil(Math.max(0, xp) / xpPerRace(m));
}

export interface Milestone {
  id: string;
  label: string;
  cost: number;
  /** Coins spent up to and including this step. */
  total: number;
}

/** Cost of raising every part of `car` from level `from` to level `to`. */
function tuningStep(car: CarDef, from: number, to: number): number {
  return tuningCostTo(car, to) - tuningCostTo(car, from);
}

/**
 * A sensible way through the game: tune the starter a bit, buy the cheap
 * cars, keep tuning, end with everything bought and maxed out.
 */
export function progressPath(): Milestone[] {
  const f = carById("flitzer");
  const steps: [string, string, number][] = [
    ["flitzer-1", "Flitzer: alle Teile Stufe 1", tuningStep(f, 0, 1)],
    ["flitzer-2", "Flitzer: alle Teile Stufe 2", tuningStep(f, 1, 2)],
  ];
  const bought = CARS.filter((c) => c.price > 0).sort((a, b) => a.price - b.price);
  bought.forEach((car, i) => {
    steps.push([`buy-${car.id}`, `${car.name} kaufen`, car.price]);
    if (i === 0) steps.push(["flitzer-3", "Flitzer: alle Teile Stufe 3", tuningStep(f, 2, 3)]);
  });
  steps.push(["flitzer-max", "Flitzer: alles auf max.", tuningStep(f, 3, MAX_TUNING_LEVEL)]);
  for (const car of bought) steps.push([`max-${car.id}`, `${car.name}: alles auf max.`, tuningCostTo(car, MAX_TUNING_LEVEL)]);
  let total = 0;
  return steps.map(([id, label, cost]) => {
    total += cost;
    return { id, label, cost, total };
  });
}

/** Races each model player needs for a milestone of the path. */
export function racesTo(id: string, m: ModelPlayer = MODEL_PLAYERS[0]): number {
  const step = progressPath().find((s) => s.id === id);
  if (!step) throw new Error(`Unknown milestone ${id}`);
  return racesForCoins(step.total, m);
}

export interface PathRow {
  Schritt: string;
  Kosten: number;
  Summe: number;
  [player: string]: string | number;
}

/** The path plus the track unlocks and premium tracks, sorted by races of the reference player. */
export function progressTable(): PathRow[] {
  const ref = MODEL_PLAYERS[0];
  const rows: (PathRow & { sort: number })[] = progressPath().map((s) => {
    const row: PathRow & { sort: number } = { Schritt: s.label, Kosten: s.cost, Summe: s.total, sort: racesForCoins(s.total, ref) };
    for (const m of MODEL_PLAYERS) row[m.label] = racesForCoins(s.total, m);
    return row;
  });
  for (const t of tracksByUnlock()) {
    const xp = trackUnlockXp(t.id);
    if (xp === 0) continue;
    const row: PathRow & { sort: number } = { Schritt: `🏁 Strecke ${t.name} (${xp} EP)`, Kosten: 0, Summe: 0, sort: racesForXp(xp, ref) };
    for (const m of MODEL_PLAYERS) row[m.label] = racesForXp(xp, m);
    rows.push(row);
  }
  // Premium tracks need both: the EP, and coins saved up for nothing else.
  for (const [id, price] of Object.entries(TRACK_PRICE)) {
    const xp = trackUnlockXp(id);
    const races = (m: ModelPlayer) => Math.max(racesForXp(xp, m), racesForCoins(price, m));
    const name = TRACKS.find((t) => t.id === id)?.name ?? id;
    const row: PathRow & { sort: number } = { Schritt: `🏁 Premium-Strecke ${name} (${xp} EP, nur dafür gespart)`, Kosten: price, Summe: price, sort: races(ref) };
    for (const m of MODEL_PLAYERS) row[m.label] = races(m);
    rows.push(row);
  }
  return rows.sort((a, b) => a.sort - b.sort).map(({ sort: _sort, ...r }) => r);
}

/** What one more level of each part costs, per car. */
export function upgradePriceTable(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const car of CARS) {
    const row: Record<string, number> = {};
    for (let l = 1; l <= MAX_TUNING_LEVEL; l++) {
      row[`Stufe ${l}`] = TUNING_PARTS.reduce((s, p) => s + upgradeCost(car, p.id, l), 0);
    }
    row["alles max"] = tuningCostTo(car, MAX_TUNING_LEVEL);
    out[`${car.name} (${car.price})`] = row;
  }
  return out;
}

/** Tuned stats per car for a few builds, to check that the trade-offs bite. */
export function buildStats(): Record<string, CarStats> {
  const max = MAX_TUNING_LEVEL;
  const builds = {
    Serie: NO_TUNING,
    "alles max": { engine: max, gearbox: max, tires: max, steering: max, armor: max },
    "Tempo-Build": { ...NO_TUNING, engine: max, gearbox: max },
  };
  const out: Record<string, CarStats> = {};
  for (const car of CARS) {
    for (const [name, t] of Object.entries(builds)) {
      const st = tunedStats(car, t);
      const r = (n: number) => Math.round(n * 100) / 100;
      out[`${car.name} · ${name}`] = { speed: r(st.speed), accel: r(st.accel), steering: r(st.steering), grip: r(st.grip), weight: r(st.weight) };
    }
  }
  return out;
}
