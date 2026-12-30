import { describe, expect, it } from "vitest";
import {
  afterWinnerTicks, buildTrack, CARS, createOnlineWorld, driven, EXTREME_LENGTH, lapWorth, NO_TUNING, onlineResult, raceLaps, RACE_LAPS, raceProgress, runResult,
  SoloRun, stepWorld, TICK_RATE, timeTrialReward, TRACKS, type RunSetup, type TrackDef,
} from "../src";

const def = (id: string) => TRACKS.find((d) => d.id === id)!;
const eifel = buildTrack(def("eifelschleife"));
const kids = buildTrack(def("kinderzimmer"));

const setup = (d: TrackDef, o: Partial<RunSetup> = {}): RunSetup => ({ mode: "race", trackId: d.id, carId: "flitzer", difficulty: "normal", seed: 4, tuning: NO_TUNING, color: 0, ...o });

/** A run the player has just finished in third place, after `laps` laps. */
function finished(id: string, laps: number, mode: RunSetup["mode"] = "race") {
  const run = new SoloRun(setup(def(id), { mode }), id === "eifelschleife" ? eifel : kids);
  Object.assign(run.player, { finished: true, place: 3, lapTimes: Array(laps).fill(60), bestLap: 60 });
  return runResult(run, 1);
}

describe("the number of laps", () => {
  it("only the Eifel-Schleife has its own: one lap is a race", () => {
    for (const d of TRACKS) expect(raceLaps(d), d.id).toBe(d.id === "eifelschleife" ? 1 : RACE_LAPS);
    expect(new SoloRun(setup(eifel.def), eifel).world.totalLaps).toBe(1);
    expect(createOnlineWorld(eifel, [{ name: "A", carId: "flitzer", color: 0, tuning: NO_TUNING }], 1).totalLaps).toBe(1);
    expect(lapWorth(eifel.def)).toBe(4);
  });

  it("only the Eifel-Schleife is extremely long, and the slowest get more time there", () => {
    for (const d of TRACKS) expect(buildTrack(d).length >= EXTREME_LENGTH, d.id).toBe(d.id === "eifelschleife");
    expect(afterWinnerTicks(kids)).toBe(60 * TICK_RATE);
    expect(afterWinnerTicks(eifel)).toBe(120 * TICK_RATE);
  });

  it("a race pays the same, however many laps it has", () => {
    const [short, long] = [finished("kinderzimmer", 4), finished("eifelschleife", 1)];
    expect(long.xp).toBe(short.xp);
    expect(long.reward.total).toBe(short.reward.total);
    expect(long.xp).toBe(50);
  });

  it("in a time trial one lap there is worth four, up to the same limit", () => {
    expect(finished("eifelschleife", 1, "timeTrial").xp).toBe(finished("kinderzimmer", 4, "timeTrial").xp);
    expect(finished("eifelschleife", 1, "timeTrial").reward).toMatchObject({ total: 32, lines: [{ label: "1 Runde" }] });
    expect(finished("eifelschleife", 9, "timeTrial").xp).toBe(finished("kinderzimmer", 10, "timeTrial").xp);
    expect(timeTrialReward(9, false, 4)).toMatchObject({ total: 80, lines: [{ label: "3 Runden" }] });
  });
});

describe("online, a rival counts as beaten", () => {
  const race = (track: typeof eifel, gates: number) => {
    const w = createOnlineWorld(track, ["A", "B"].map((name) => ({ name, carId: "flitzer", color: 0, tuning: NO_TUNING })), 1);
    Object.assign(w.racers[0], { finished: true, place: 1, lapTimes: [60], bestLap: 60 });
    Object.assign(w.racers[1], { place: 2, gatesPassed: gates });
    return onlineResult(w, 0, null).xp;
  };

  it("after one ordinary lap", () => {
    expect(race(kids, kids.gates.length)).toBe(0);
    expect(race(kids, kids.gates.length + 1)).toBeGreaterThan(0);
  });

  it("after a quarter of the Eifel-Schleife, not only at the finish", () => {
    expect(race(eifel, 6)).toBe(0);
    expect(race(eifel, 7)).toBeGreaterThan(0);
  });
});

describe("on a very long lap", () => {
  it("catch-up help is as strong as elsewhere for the same distance", () => {
    /** How much faster a computer driver gets 300 m behind the player. */
    const help = (track: typeof eifel) => {
      const run = new SoloRun(setup(track.def), track);
      const w = run.world;
      while (w.phase === "countdown") stepWorld(w, {});
      const at = (i: number, r: (typeof w.racers)[0]) => {
        Object.assign(r.state, { x: track.xs[i], y: track.ys[i], vx: 0, vy: 0 });
        Object.assign(r, { nearest: i, nextGate: track.gates.findIndex((g) => g.sample > i), lap: 1 });
        r.gatesPassed = r.nextGate;
      };
      w.racers.forEach((r) => at(10, r));
      at(160, run.player);
      expect(raceProgress(w, run.player) - raceProgress(w, w.racers[0])).toBeCloseTo(300, -2);
      stepWorld(w, {});
      return w.racers[0].speedMul - 1;
    };
    expect(help(eifel)).toBeGreaterThan(0.03);
    expect(help(eifel)).toBeCloseTo(help(buildTrack(def("eifelgp"))), 2);
  });

  it("the distance driven runs on evenly from the grid to the finish", () => {
    const w = createOnlineWorld(eifel, [{ name: "A", carId: CARS[0].id, color: 0, tuning: NO_TUNING }], 1);
    expect(driven(w, w.racers[0])).toBeLessThan(0);
    expect(driven(w, w.racers[0])).toBeGreaterThan(-40);
  });
});
