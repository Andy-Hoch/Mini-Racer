import { raceReward, timeTrialReward, type Reward } from "./economy";
import { raceXp, timeTrialXp } from "./progression";
import { DIFFICULTY, lapWorth } from "./raceSetup";
import type { SoloRun } from "./raceRun";
import type { World } from "./world";

export interface RunResult {
  /** Reached the finish (a time trial always counts). */
  finished: boolean;
  place: number;
  lapTimes: number[];
  bestLap: number | null;
  newRecord: boolean;
  reward: Reward;
  xp: number;
}

const NOTHING: Reward = { total: 0, lines: [] };

/** What a single-player run earned. `record`: the driver's best lap on this track and car before it. */
export function runResult(run: SoloRun, record: number | null): RunResult {
  const w = run.world;
  const me = run.player;
  const bestLap = isFinite(me.bestLap) ? me.bestLap : null;
  const newRecord = bestLap !== null && (record === null || bestLap < record);
  const base = { place: me.place, lapTimes: [...me.lapTimes], bestLap, newRecord };
  const worth = lapWorth(w.track.def);
  if (run.setup.mode === "timeTrial")
    return { ...base, finished: true, reward: timeTrialReward(me.lapTimes.length, newRecord, worth), xp: timeTrialXp(me.lapTimes.length * worth) };
  if (!me.finished) return { ...base, finished: false, reward: NOTHING, xp: 0 };
  const othersBest = Math.min(...w.racers.filter((r) => r !== me).map((r) => r.bestLap));
  const race = { place: me.place, field: w.racers.length, laps: w.totalLaps * worth, difficultyMul: DIFFICULTY[run.setup.difficulty].coins };
  return {
    ...base,
    finished: true,
    reward: raceReward({ ...race, fastestLap: bestLap !== null && bestLap <= othersBest, newRecord }),
    xp: raceXp(race),
  };
}

/**
 * What one driver earned in an online race: same formula as "Normal" against
 * the computer, but only for those who arrive. Rivals count as beaten once
 * they have driven a quarter of an ordinary race (one lap, or part of a very
 * long one), so parked cars are worth nothing.
 */
export function onlineResult(w: World, racerId: number, record: number | null): RunResult {
  const me = w.racers[racerId];
  const bestLap = isFinite(me.bestLap) ? me.bestLap : null;
  const newRecord = bestLap !== null && (record === null || bestLap < record);
  const base = { place: me.place, lapTimes: [...me.lapTimes], bestLap, newRecord };
  const worth = lapWorth(w.track.def);
  // The first gate is the start line, crossed right after the start.
  const quarter = w.track.gates.length / worth + 1;
  const raced = w.racers.filter((r) => r === me || r.gatesPassed >= quarter);
  if (!me.finished || raced.length < 2) return { ...base, finished: me.finished, reward: NOTHING, xp: 0 };
  const place = 1 + raced.filter((r) => r.place < me.place).length;
  const race = { place, field: raced.length, laps: w.totalLaps * worth, difficultyMul: 1 };
  const fastestLap = bestLap !== null && raced.every((r) => r === me || bestLap <= r.bestLap);
  return { ...base, finished: true, reward: raceReward({ ...race, fastestLap, newRecord }), xp: raceXp(race) };
}
