import { describe, expect, it } from "vitest";
import {
  buildTrack,
  CARS,
  carById,
  carOn,
  createWorld,
  DT,
  NO_INPUT,
  projectOnPath,
  raceLaps,
  roadClearance,
  stepWorld,
  TRACKS,
  type Path,
  type World,
} from "../src";

/** Metres and seconds per lap; the others lie between 400 and 700 m, 8 and 45 s. */
const LENGTHS: Record<string, [number, number]> = { waldpark: [800, 1000], bauernhof: [1600, 1800], monaco: [1550, 1750], beachcity: [2000, 2250], eifelgp: [2400, 2750], eifelschleife: [6500, 7500], deutschlandring: [2100, 2400], karlmayring: [2050, 2300], schumiring: [1050, 1150] };
const LAPS: Record<string, [number, number]> = { waldpark: [15, 90], bauernhof: [45, 100], monaco: [40, 90], beachcity: [50, 100], eifelgp: [60, 120], eifelschleife: [150, 300], deutschlandring: [50, 110], karlmayring: [50, 110], schumiring: [25, 60] };

describe("tracks", () => {
  for (const def of TRACKS) {
    it(`${def.name}: sensible length, obstacles stay off the road`, () => {
      const t = buildTrack(def);
      const [min, max] = LENGTHS[def.id] ?? [400, 700];
      expect(t.length).toBeGreaterThan(min);
      expect(t.length).toBeLessThan(max);
      for (const p of t.props) {
        // Islands stand on the road on purpose (tested separately).
        if (p.island) continue;
        for (const c of p.colliders) {
          expect(roadClearance(t, c.x, c.y) - c.r, `${p.kind} at ${p.x.toFixed(1)},${p.y.toFixed(1)}`).toBeGreaterThan(0.2);
        }
      }
    });

    it(`${def.name}: barriers never cut into the drivable corridor`, () => {
      const t = buildTrack(def);
      // Every barrier point must keep the local (road + runoff) distance from every centreline,
      // otherwise corners are too tight and the barrier folds over itself.
      // Small tolerance: samples are 2 m apart, so the measured distance wobbles a bit.
      for (const run of t.wallRuns) {
        for (const p of run.points) {
          for (const path of [t as Path, ...t.shortcuts]) {
            const q = projectOnPath(path, p.x, p.y);
            expect(q.d, `wall point ${p.x.toFixed(1)},${p.y.toFixed(1)}`).toBeGreaterThan(path.hw[q.i] + path.ro[q.i] - 0.6);
          }
        }
      }
    });

    it(`${def.name}: islands leave a gap wider than a car on at least one side`, () => {
      const t = buildTrack(def);
      for (const p of t.props.filter((q) => q.island)) {
        for (const c of p.colliders) {
          const q = projectOnPath(t, c.x, c.y);
          const lat = q.lat;
          const left = t.hw[q.i] - (lat + c.r);
          const right = t.hw[q.i] + (lat - c.r);
          expect(Math.max(left, right), `${p.kind} at ${p.x.toFixed(1)},${p.y.toFixed(1)}`).toBeGreaterThan(2 * 1.9 + 1);
        }
      }
    });
  }
});

describe("finding the nearest road", () => {
  it("skipping what is far away gives exactly the same answer as looking at everything", () => {
    for (const id of ["kinderzimmer", "eifelschleife"]) {
      const t = buildTrack(TRACKS.find((d) => d.id === id)!);
      for (const path of [t as Path, ...t.shortcuts]) {
        const segs = path.closed ? path.count : path.count - 1;
        for (let k = 0; k < 300; k++) {
          const x = t.bounds.minX - 50 + ((k * 0.618) % 1) * (t.bounds.maxX - t.bounds.minX + 100);
          const y = t.bounds.minY - 50 + ((k * 0.377) % 1) * (t.bounds.maxY - t.bounds.minY + 100);
          let d = Infinity;
          for (let i = 0; i < segs; i++) {
            const j = (i + 1) % path.count;
            const [dx, dy] = [path.xs[j] - path.xs[i], path.ys[j] - path.ys[i]];
            const u = Math.max(0, Math.min(1, ((x - path.xs[i]) * dx + (y - path.ys[i]) * dy) / (dx * dx + dy * dy || 1)));
            d = Math.min(d, Math.sqrt((x - path.xs[i] - dx * u) ** 2 + (y - path.ys[i] - dy * u) ** 2));
          }
          expect(projectOnPath(path, x, y).d, `${id} ${x}/${y}`).toBeCloseTo(d, 9);
        }
      }
    }
  });
});

describe("lap counting", () => {
  const track = buildTrack(TRACKS[0]);

  /** Drives racer 0 sample by sample: each tick moves it from sample i to the next one. */
  function teleportAlong(world: World, from: number, to: number, step = 1) {
    const r = world.racers[0];
    const n = track.count;
    // Move between sample midpoints so gate lines (which sit on samples) are crossed cleanly.
    const mid = (a: number, b: number) => ({
      x: (track.xs[(a + n) % n] + track.xs[(b + n) % n]) / 2,
      y: (track.ys[(a + n) % n] + track.ys[(b + n) % n]) / 2,
    });
    for (let i = from; i !== to; i = (i + step + n) % n) {
      const a = mid(i - step, i);
      const b = mid(i, i + step);
      r.state.x = a.x;
      r.state.y = a.y;
      r.state.heading = Math.atan2(b.y - a.y, b.x - a.x);
      // Slightly overshoot so speed caps or drag can't leave us short of the line.
      r.state.vx = ((b.x - a.x) / DT) * 1.05;
      r.state.vy = ((b.y - a.y) / DT) * 1.05;
      stepWorld(world, { 0: NO_INPUT }, DT);
    }
  }

  it("counts a lap only after every gate in order", () => {
    const world = createWorld({
      track,
      totalLaps: 2,
      racers: [{ name: "P", isPlayer: true, car: carById("flitzer"), color: 0 }],
      skipCountdown: true,
    });
    const r = world.racers[0];
    const start = track.count - 3;
    teleportAlong(world, start, 5); // cross the start line
    expect(r.lap).toBe(1);
    teleportAlong(world, 5, start); // most of a lap
    expect(r.lap).toBe(1);
    teleportAlong(world, start, 5); // cross again -> lap 2
    expect(r.lap).toBe(2);
    expect(r.lapTimes.length).toBe(1);
  });

  it("does not count a lap when cutting back over the line", () => {
    const world = createWorld({
      track,
      totalLaps: 3,
      racers: [{ name: "P", isPlayer: true, car: carById("flitzer"), color: 0 }],
      skipCountdown: true,
    });
    const r = world.racers[0];
    teleportAlong(world, track.count - 3, 5);
    expect(r.lap).toBe(1);
    // Reverse back over the line and forward again.
    teleportAlong(world, 5, track.count - 3, -1);
    teleportAlong(world, track.count - 3, 5);
    expect(r.lap).toBe(1);
  });
});

describe("computer drivers", () => {
  for (const def of TRACKS) {
    it(`${def.name}: every car type finishes a race on its own`, () => {
      const track = buildTrack(def);
      const world = createWorld({
        track,
        totalLaps: Math.min(3, raceLaps(def)),
        seed: 7,
        racers: CARS.map((c) => ({ name: c.name, isPlayer: false, car: carById(carOn(def, c.id)), color: 0, aiSkill: 0.6 })),
      });
      const maxTicks = 60 * 60 * 7; // 7 minutes of game time: the kart needs 6 for three laps of the Eifel Grand Prix
      let ticks = 0;
      while (world.phase !== "done" && ticks < maxTicks) {
        stepWorld(world, {}, DT);
        ticks++;
      }
      const unfinished = world.racers.filter((r) => !r.finished).map((r) => r.name);
      expect(unfinished).toEqual([]);
      if (process.env.RACE_REPORT) {
        for (const r of [...world.racers].sort((a, b) => a.place - b.place)) {
          console.info(
            `${r.place}. ${r.name.padEnd(12)} total ${r.finishTime.toFixed(1)}s  laps ${r.lapTimes.map((l) => l.toFixed(1)).join(" / ")}`,
          );
        }
      }
      const best = Math.min(...world.racers.map((r) => r.bestLap));
      // Sanity: a lap should take a sensible time.
      const [min, max] = LAPS[def.id] ?? [8, 45];
      expect(best).toBeGreaterThan(min);
      expect(best).toBeLessThan(max);
    }, 60_000);
  }
});
