import { describe, expect, it } from "vitest";
import {
  afterWinnerTicks, buildTrack, carById, CARS, computeAiInput, createAiState, createOnlineWorld, createWorld, driven, DT, isVast, MAX_RUN_TICKS, mulberry32,
  NO_TUNING, projectOnPath, raceProgress, resetRacer, shortcutAt, stepWorld, TICK_RATE, TRACKS, type Input, type World,
} from "../src";

const track = buildTrack(TRACKS.find((d) => d.id === "deutschlandring")!);
const wood = track.shortcuts.find((s) => s.def.detour)!;

/** A driver who takes the old forest course on every lap. */
function wanderer(skill = 0.9): (w: World, racer: number) => Input {
  const ai = createAiState(skill, mulberry32(3));
  const rng = mulberry32(4);
  return (w, i) => {
    const r = w.racers[i];
    const toEntry = ((wood.from - r.nearest + track.count) % track.count) * track.spacing;
    if (ai.route < 0 && r.shortcut < 0 && toEntry > 4 && toEntry < 30) ai.route = wood.index;
    return computeAiInput({ ...w, rng }, r, ai);
  };
}

const alone = (carId: string, totalLaps: number) =>
  createWorld({ track, totalLaps, skipCountdown: true, seed: 1, racers: [{ name: "P", isPlayer: true, car: carById(carId), color: 0, tuning: NO_TUNING }] });

/** Puts a car on the side road, `u` = 0..1 along it, or on sample `i` of the main road. */
function place(w: World, racer: number, at: { u: number } | { i: number }): void {
  const r = w.racers[racer];
  const [p, k] = "u" in at ? [wood, Math.round(at.u * (wood.count - 1))] : [track, at.i];
  Object.assign(r.state, { x: p.xs[k], y: p.ys[k], vx: 0, vy: 0, heading: Math.atan2(p.ty[k], p.tx[k]) });
  const i = "u" in at ? (wood.from + Math.round(at.u * wood.span)) % track.count : at.i;
  const gate = track.gates.findIndex((g) => g.sample > i);
  Object.assign(r, { nearest: i, shortcut: "u" in at ? wood.index : -1, lap: 1, nextGate: Math.max(0, gate), gatesPassed: gate });
}

describe("the old forest course", () => {
  it("is much longer than what it skips, and wide enough for two", () => {
    expect(wood.length).toBeGreaterThan(wood.span * track.spacing * 2);
    expect(Math.min(...wood.hw)).toBeGreaterThan(4);
    for (const g of track.gates) {
      const d = (g.sample - wood.from + track.count) % track.count;
      expect(d === 0 || d >= wood.span, `gate ${g.sample}`).toBe(true);
    }
  });

  it("counts as so much road that drawing and waiting allow for it, without making the track an extremely long one", () => {
    expect(isVast(track)).toBe(true);
    expect(TRACKS.filter((d) => isVast(buildTrack(d))).map((d) => d.id)).toEqual(["eifelschleife", "deutschlandring"]);
    expect(afterWinnerTicks(track)).toBe(120 * TICK_RATE);
  });

  it("has trees on both sides all the way", () => {
    const trees = track.props.filter((p) => !p.reachable);
    for (let k = 40; k < wood.count - 60; k += 40)
      expect(trees.some((p) => Math.hypot(p.x - wood.xs[k], p.y - wood.ys[k]) < 40), `sample ${k}`).toBe(true);
  });

  it("four laps through it, even in the slowest car, count and end well before the server's time limit", () => {
    const times = CARS.map(({ id }) => {
      const w = alone(id, 4);
      const drive = wanderer();
      let inWood = 0;
      let back = 0;
      let last = driven(w, w.racers[0]);
      while (w.phase !== "done" && w.tick < MAX_RUN_TICKS.race) {
        stepWorld(w, { 0: drive(w, 0) }, DT);
        if (w.racers[0].shortcut === wood.index) inWood++;
        const now = driven(w, w.racers[0]);
        if (!w.racers[0].finished && now < last - 5) back++;
        last = now;
      }
      expect(w.phase, id).toBe("done");
      expect(w.racers[0].lapTimes.length, id).toBe(4);
      expect(back, id).toBe(0);
      expect(inWood, id).toBeGreaterThan(4 * 20 * TICK_RATE);
      return w.tick / TICK_RATE;
    });
    expect(Math.max(...times)).toBeLessThan((MAX_RUN_TICKS.race / TICK_RATE) * 0.9);
  }, 60_000);

  it("the ranking goes by the distance, on it, beside it and behind it", () => {
    const w = createOnlineWorld(track, ["A", "B"].map((name) => ({ name, carId: "flitzer", color: 0, tuning: NO_TUNING })), 1);
    const ahead = (a: Parameters<typeof place>[2], b: Parameters<typeof place>[2]) => {
      place(w, 0, a);
      place(w, 1, b);
      return raceProgress(w, w.racers[0]) - raceProgress(w, w.racers[1]);
    };
    // Just past the last gate before the fork, against just short of it.
    const gate = track.gates.filter((g) => g.sample <= wood.from).at(-1)!.sample;
    expect(ahead({ i: gate + 2 }, { i: gate - 3 })).toBeCloseTo(10, 0);
    expect(ahead({ i: wood.to - 5 }, { i: wood.from + 5 })).toBeGreaterThan(600);
    expect(ahead({ u: 0.5 }, { u: 0.4 })).toBeGreaterThan(0);
    expect(ahead({ u: 0.5 }, { i: wood.to - 20 })).toBeLessThan(0);
    expect(ahead({ i: wood.to + 10 }, { u: 0.98 })).toBeGreaterThan(0);
  });

  it("back on the track means back on the forest course", () => {
    const w = alone("flitzer", 4);
    place(w, 0, { u: 0.5 });
    const r = w.racers[0];
    const { x, y } = r.state;
    r.state.x += 4;
    r.state.heading += 2;
    resetRacer(w, r);
    expect(Math.hypot(r.state.x - x, r.state.y - y)).toBeLessThan(6);
    expect(shortcutAt(track, r.state.x, r.state.y, r.nearest)?.sc.index).toBe(wood.index);
    const q = projectOnPath(wood, r.state.x, r.state.y);
    expect(Math.cos(r.state.heading - Math.atan2(wood.ty[q.i], wood.tx[q.i]))).toBeGreaterThan(0.99);
    stepWorld(w, {}, DT);
    expect(r.shortcut).toBe(wood.index);
  });

  it("computer drivers leave it alone, but find their way out", () => {
    let inside = 0;
    for (const seed of [2, 7, 19]) {
      const w = createWorld({ track, totalLaps: 4, seed, racers: CARS.map((c, i) => ({ name: c.name, isPlayer: false, car: c, color: 0, aiSkill: 0.8 + (i % 3) * 0.1 })) });
      while (w.phase !== "done" && w.tick < MAX_RUN_TICKS.race) {
        stepWorld(w, {}, DT);
        inside += w.racers.filter((r) => r.shortcut === wood.index).length;
      }
      expect(w.phase).toBe("done");
    }
    // Sliding a few metres into the mouth is fine.
    expect(inside).toBeLessThan(10 * TICK_RATE);

    const w = createWorld({ track, totalLaps: 4, skipCountdown: true, seed: 4, racers: [{ name: "C", isPlayer: false, car: CARS[0], color: 0, aiSkill: 0.9 }] });
    place(w, 0, { u: 0.3 });
    for (let k = 0; k < 90 * TICK_RATE && (k < 60 || w.racers[0].shortcut >= 0); k++) stepWorld(w, {}, DT);
    expect(w.racers[0].shortcut).toBe(-1);
    // Out on the main road, at the place where it comes in.
    expect(Math.abs(w.racers[0].nearest - wood.exit!.sample)).toBeLessThan(10);
  }, 60_000);
});
