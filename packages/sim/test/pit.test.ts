import { describe, expect, it } from "vitest";
import {
  applySnapshot,
  buildTrack,
  carById,
  carHitbox,
  CARS,
  corridorClearance,
  createWorld,
  DT,
  fuelRange,
  fuelTuning,
  NO_INPUT,
  nearestSample,
  needsFuel,
  NO_TUNING,
  projectOnPath,
  resetRacer,
  stepCommands,
  stepWorld,
  TRACKS,
  writeSnapshot,
  type CarTuning,
  type Input,
  type Racer,
  type World,
} from "../src";
import { botDriver } from "./bot";

const FULL: CarTuning = { engine: 5, gearbox: 5, tires: 5, steering: 5, armor: 5 };
const GAS: Input = { ...NO_INPUT, throttle: true };
const speed = (r: Racer) => Math.hypot(r.state.vx, r.state.vy);

/** The tracks with a pit lane. */
const PITS = TRACKS.filter((d) => d.shortcuts?.some((s) => s.pit));

it("the race circuits and the farm have a pit lane, on the Karl-May-Ring on the left", () => {
  expect(PITS.map((d) => d.id)).toEqual(["bauernhof", "monaco", "beachcity", "eifelgp", "deutschlandring", "karlmayring"]);
  for (const d of PITS) {
    const t = buildTrack(d);
    const pit = t.shortcuts.find((s) => s.def.pit)!;
    const k = Math.round(pit.count / 2);
    expect(projectOnPath(t, pit.xs[k], pit.ys[k]).lat > 0, d.id).toBe(d.id === "karlmayring");
  }
});

describe.each(PITS.map((def) => ({ name: def.name, def })))("$name", ({ def }) => {
  const track = buildTrack(def);
  const pit = track.shortcuts.find((s) => s.def.pit)!;
  const LIMIT = pit.def.pit!.speedLimit;

  function worldWith(carId = "flitzer", totalLaps = 3, tuning = FULL): World {
    return createWorld({ track, totalLaps, skipCountdown: true, fuelStop: true, racers: [{ name: "P", isPlayer: true, car: carById(carId), color: 0, tuning }] });
  }

  /** Puts a car into the pit lane, `u` = 0..1 along it. */
  function putInPit(r: Racer, u: number, v: number): void {
    const k = Math.round(u * (pit.count - 1));
    Object.assign(r.state, { x: pit.xs[k], y: pit.ys[k], heading: Math.atan2(pit.ty[k], pit.tx[k]), vx: pit.tx[k] * v, vy: pit.ty[k] * v });
    r.shortcut = pit.index;
    r.nearest = (pit.from + Math.round(u * pit.span)) % track.count;
  }

  /** Steers along the pit lane and, after it, along the road, always at full throttle. */
  function drivePit(r: Racer): Input {
    const q = projectOnPath(pit, r.state.x, r.state.y);
    const inPit = r.shortcut >= 0 && q.along < pit.length - 8;
    const k = Math.min(pit.count - 1, q.i + 4);
    const i = (r.nearest + 6) % track.count;
    const [x, y] = inPit ? [pit.xs[k], pit.ys[k]] : [track.xs[i], track.ys[i]];
    const want = Math.atan2(y - r.state.y, x - r.state.x) - r.state.heading;
    const err = Math.atan2(Math.sin(want), Math.cos(want));
    return { ...GAS, steer: err > 0.05 ? 1 : err < -0.05 ? -1 : 0 };
  }

  describe("room", () => {
    it("two normal cars fit side by side everywhere, two trucks nearly everywhere", () => {
      const width = (id: string) => 2 * carHitbox(carById(id).shape, FULL).halfW;
      const normal = Math.max(...CARS.filter((c) => c.id !== "brummi" && c.id !== "rakete").map((c) => width(c.id)));
      const road = Array.from(track.hw, (h) => 2 * h);
      expect(Math.min(...road)).toBeGreaterThan(2 * normal + 2);
      expect(road.filter((w) => w >= 2 * width("brummi")).length / road.length).toBeGreaterThan(0.9);
      // One of any kind fits through the pit lane.
      expect(2 * Math.min(...pit.hw)).toBeGreaterThan(width("brummi") + 1);
    });

    it("six fully tuned trucks get round without a jam", () => {
      const truck = carById("brummi");
      const world = createWorld({ track, totalLaps: 2, seed: 5, racers: Array.from({ length: 6 }, (_, i) => ({ name: `B${i}`, isPlayer: false, car: truck, color: 0, aiSkill: 0.9, tuning: FULL })) });
      while (world.phase !== "done" && world.tick < 60 * 60 * 4) stepWorld(world, {}, DT);
      expect(world.phase).toBe("done");
    }, 30_000);
  });

  describe("pit lane", () => {
    it("runs beside the start line, whose gate reaches across it", () => {
      const g = track.gates[0];
      expect(g.sample).toBe(0);
      expect((track.count - pit.from) % track.count).toBeLessThan(pit.span);
      const left = projectOnPath(track, pit.xs[pit.count >> 1], pit.ys[pit.count >> 1]).lat > 0;
      const end = left ? g.a : g.b;
      const q = projectOnPath(pit, end.x, end.y);
      expect(q.d).toBeGreaterThan(pit.hw[q.i] + pit.ro[q.i]);
      expect(q.d).toBeLessThan(pit.hw[q.i] + pit.ro[q.i] + 2);
    });

    it("allows 80 km/h, in Monaco 60", () => {
      expect(LIMIT * 3.6).toBeCloseTo(def.id === "monaco" ? 60 : 80);
    });

    it("the way in is wide enough to take it 30 km/h too fast", () => {
      const fast = LIMIT + 30 / 3.6;
      for (const id of ["flitzer", "seifenkiste", "brummi", "eiswagen"]) {
        const world = worldWith(id, 3, NO_TUNING);
        const r = world.racers[0];
        // From the last corner on, aiming along the pit lane.
        const i = pit.from;
        Object.assign(r.state, { x: track.xs[i], y: track.ys[i], heading: Math.atan2(track.ty[i], track.tx[i]), vx: track.tx[i] * fast, vy: track.ty[i] * fast });
        r.nearest = i;
        let entry = 0;
        for (let k = 0; k < 60 * 4 && r.shortcut < 0; k++) {
          const q = projectOnPath(pit, r.state.x, r.state.y);
          const n = Math.min(pit.count - 1, q.i + 5);
          const want = Math.atan2(pit.ys[n] - r.state.y, pit.xs[n] - r.state.x) - r.state.heading;
          const err = Math.atan2(Math.sin(want), Math.cos(want));
          stepWorld(world, { 0: { ...GAS, throttle: speed(r) < fast, steer: err > 0.05 ? 1 : err < -0.05 ? -1 : 0 } }, DT);
          entry = speed(r);
        }
        expect(r.shortcut, id).toBe(pit.index);
        expect(entry, id).toBeGreaterThan(LIMIT + 2);
      }
    });

    it("brakes every car to the limit within about a second and holds it there at full throttle", () => {
      for (const car of CARS) {
        const world = worldWith(car.id);
        const r = world.racers[0];
        putInPit(r, 0.3, 46);
        for (let k = 0; k < 66; k++) stepWorld(world, { 0: drivePit(r) }, DT);
        expect(speed(r), car.id).toBeLessThanOrEqual(LIMIT + 0.01);
        for (let k = 0; k < 120; k++) {
          stepWorld(world, { 0: drivePit(r) }, DT);
          expect(speed(r), car.id).toBeLessThanOrEqual(LIMIT + 0.01);
        }
        expect(r.shortcut, car.id).toBe(pit.index);
        expect(speed(r), car.id).toBeGreaterThan(LIMIT * 0.9);
      }
    });

    it("sliding sideways or with the handbrake on is limited, too", () => {
      const world = worldWith("rakete");
      const r = world.racers[0];
      putInPit(r, 0.4, 0);
      r.state.heading += 0.9;
      Object.assign(r.state, { vx: pit.tx[60] * 40, vy: pit.ty[60] * 40 });
      for (let k = 0; k < 60; k++) stepWorld(world, { 0: { ...GAS, brake: true } }, DT);
      expect(speed(r)).toBeLessThanOrEqual(LIMIT + 0.01);
    });

    it("the main road next to it has no limit", () => {
      const world = worldWith("rakete");
      const r = world.racers[0];
      for (let k = 0; k < 150; k++) stepWorld(world, { 0: drivePit(r) }, DT);
      expect(r.shortcut).toBe(-1);
      expect(speed(r)).toBeGreaterThan(LIMIT * 1.5);
    });

    it("counts the lap in it, keeps progress moving and comes out on the road", () => {
      const world = worldWith();
      const r = world.racers[0];
      putInPit(r, 0.15, LIMIT);
      let last = r.nearest;
      let back = 0;
      let lapIn = false;
      for (let k = 0; k < 60 * 30 && (r.lap < 1 || r.shortcut >= 0); k++) {
        stepWorld(world, { 0: drivePit(r) }, DT);
        if (r.lap === 1 && r.shortcut >= 0) lapIn = true;
        const step = (r.nearest - last + track.count) % track.count;
        if (step > track.count / 2 && step < track.count - 2) back++;
        last = r.nearest;
        expect(r.wrongWay).toBe(false);
      }
      expect(lapIn).toBe(true);
      expect(back).toBe(0);
      expect(r.shortcut).toBe(-1);
    });

    it("is slower than staying on the road", () => {
      const seconds = pit.length / LIMIT;
      const world = createWorld({ track, totalLaps: 2, skipCountdown: true, seed: 2, racers: [{ name: "S", isPlayer: false, car: carById("seifenkiste"), color: 0, aiSkill: 0.6 }] });
      const r = world.racers[0];
      let start = -1;
      let took = Infinity;
      while (world.tick < 60 * 200 && took === Infinity) {
        stepWorld(world, {}, DT);
        if (start < 0 && r.nearest >= pit.from) start = world.time;
        if (start >= 0 && r.nearest >= pit.to && r.nearest < pit.to + 50) took = world.time - start;
      }
      // Even for the slowest car.
      expect(took).toBeLessThan(seconds - 2);
    });

    it("finishing in it works, and the autopilot drives out", () => {
      const world = worldWith("flitzer", 1);
      const r = world.racers[0];
      putInPit(r, 0.2, LIMIT);
      r.lap = 1;
      r.gatesPassed = 1;
      for (let k = 0; k < 60 * 25 && !(r.finished && r.shortcut < 0); k++) stepWorld(world, { 0: drivePit(r) }, DT);
      expect(r.finished).toBe(true);
      expect(r.shortcut).toBe(-1);
    });

    it("computer drivers never choose it, but find their way out", () => {
      const racers = CARS.map((c) => ({ name: c.name, isPlayer: false, car: c, color: 0, aiSkill: 1 }));
      const race = createWorld({ track, totalLaps: 2, seed: 11, racers, fuelStop: true });
      let inside = 0;
      while (race.phase !== "done" && race.tick < 60 * 60 * 4) {
        stepWorld(race, {}, DT);
        inside += race.racers.filter((r) => r.shortcut === pit.index && !r.finished).length;
      }
      expect(race.phase).toBe("done");
      expect(inside).toBe(0);

      const world = createWorld({ track, totalLaps: 3, skipCountdown: true, seed: 4, racers: racers.slice(0, 1), fuelStop: true });
      const r = world.racers[0];
      putInPit(r, 0.25, 0);
      for (let k = 0; k < 60 * 30 && (k < 60 || r.shortcut >= 0); k++) stepWorld(world, {}, DT);
      expect(r.shortcut).toBe(-1);
      expect(corridorClearance(track, r.state.x, r.state.y)).toBeLessThan(0);
    }, 30_000);

    it("an online client predicts the braking from a snapshot", () => {
      const server = worldWith("rakete");
      const client = worldWith("rakete");
      client.predicted = true;
      putInPit(server.racers[0], 0.35, 40);
      stepWorld(server, { 0: GAS }, DT);
      applySnapshot(client, writeSnapshot(server));
      for (let k = 0; k < 30; k++) {
        stepWorld(server, { 0: GAS }, DT);
        stepWorld(client, { 0: GAS }, DT);
      }
      expect(speed(server.racers[0])).toBeLessThan(35);
      expect(client.racers[0].state.x).toBeCloseTo(server.racers[0].state.x, 2);
      expect(client.racers[0].state.y).toBeCloseTo(server.racers[0].state.y, 2);
    });
  });

  describe("closed with pylons", () => {
    const closed = (carId: string, x: number, y: number, heading: number, v: number) => {
      const world = createWorld({ track, totalLaps: 3, skipCountdown: true, racers: [{ name: "P", isPlayer: true, car: carById(carId), color: 0, tuning: FULL }] });
      const r = world.racers[0];
      Object.assign(r.state, { x, y, heading, vx: Math.cos(heading) * v, vy: Math.sin(heading) * v });
      r.nearest = nearestSample(track, x, y);
      return { world, r };
    };
    /** Along the way in and the way out: a point of the closed line, and the road beside it. */
    const spots = track.pitGates.flatMap((line) =>
      [0.1, 0.3, 0.5, 0.7, 0.9].map((u) => {
        const p = line[Math.round(u * (line.length - 1))];
        return { p, i: nearestSample(track, p.x, p.y) };
      }),
    );

    it("there is one gate at each end, joined to the barriers without a gap", () => {
      expect(track.pitGates).toHaveLength(2);
      const ends = track.wallRuns.flatMap((w) => [w.points[0], w.points.at(-1)!]);
      for (const line of track.pitGates)
        for (const p of [line[0], line.at(-1)!]) expect(Math.min(...ends.map((e) => Math.hypot(e.x - p.x, e.y - p.y)))).toBeLessThan(0.1);
    });

    it("nobody gets in, neither forwards nor backwards, however fast and at whatever angle", () => {
      for (const id of ["flitzer", "seifenkiste", "brummi", "rakete"])
        for (const { p, i } of spots)
          for (const way of [0, Math.PI])
            for (const angle of [0.1, 0.4, 1, 1.57]) {
              const along = Math.atan2(track.ty[i], track.tx[i]) + way;
              const { x, y } = { x: track.xs[i], y: track.ys[i] };
              const to = Math.atan2(p.y - y, p.x - x);
              const side = Math.sign(Math.sin(to - along));
              const { world, r } = closed(id, x, y, along + side * angle, 50);
              for (let k = 0; k < 90; k++) {
                stepWorld(world, { 0: GAS }, DT);
                expect(r.shortcut, `${id} ${angle}`).toBe(-1);
                expect(corridorClearance(track, r.state.x, r.state.y)).toBeLessThan(0);
              }
            }
    });

    it("scraping along the pylons is no worse than along the barrier opposite", () => {
      /** Ticks to get past the gate between these samples, always leaning on one side. */
      const scrape = (from: number, span: number, side: number, lean: number) => {
        const off = (track.hw[from] + track.ro[from] - 1.6) * side;
        const { world, r } = closed("flitzer", track.xs[from] + track.nx[from] * off, track.ys[from] + track.ny[from] * off, Math.atan2(track.ty[from], track.tx[from]) + side * lean, 40);
        for (let k = 0; k < 400; k++) {
          if ((r.nearest - from + track.count) % track.count >= span) return k;
          const want = Math.atan2(track.ty[r.nearest], track.tx[r.nearest]) + side * lean - r.state.heading;
          const err = Math.atan2(Math.sin(want), Math.cos(want));
          stepWorld(world, { 0: { ...GAS, steer: err > 0.03 ? 1 : err < -0.03 ? -1 : 0 } }, DT);
        }
        return 400;
      };
      const pitSide = def.id === "karlmayring" ? 1 : -1;
      const total = { pylons: 0, barrier: 0 };
      for (const line of track.pitGates) {
        const ends = [line[0], line.at(-1)!].map((p) => nearestSample(track, p.x, p.y));
        const [a, b] = (ends[1] - ends[0] + track.count) % track.count < track.count / 2 ? ends : ends.reverse();
        const from = (a - 6 + track.count) % track.count;
        const span = ((b - from + track.count) % track.count) + 6;
        for (const lean of [0.05, 0.12]) {
          total.pylons += scrape(from, span, pitSide, lean);
          total.barrier += scrape(from, span, -pitSide, lean);
        }
      }
      expect(total.pylons).toBeLessThanOrEqual(total.barrier);
    });

    it("nothing loose lies in the way of the pylons, and no fuel is used", () => {
      const { world, r } = closed("flitzer", track.xs[0], track.ys[0], Math.atan2(track.ty[0], track.tx[0]), 30);
      for (const d of world.props) for (const line of track.pitGates) for (const p of line) expect(Math.hypot(d.x - p.x, d.y - p.y)).toBeGreaterThan(d.radius);
      const bot = botDriver();
      for (let k = 0; k < 600; k++) stepCommands(world, { 0: bot(world, 0) });
      expect(r.fuel).toBe(1);
      expect(needsFuel(world, r)).toBe(false);
    });
  });

  describe("fuel stop", () => {
    /** Four laps with stops at the end of the given ones. */
    function race(carId: string, tuning: CarTuning, stops: number[]) {
      const world = createWorld({ track, totalLaps: 4, skipCountdown: true, fuelStop: true, racers: [{ name: "P", isPlayer: true, car: carById(carId), color: 0, tuning }] });
      const r = world.racers[0];
      const bot = botDriver(7, 0.9, stops);
      const needed = needsFuel(world, r);
      let least = 1;
      let after = 0;
      for (let was = -1; !r.finished && world.tick < 60 * 600; was = r.shortcut) {
        stepCommands(world, { 0: bot(world, 0) });
        least = Math.min(least, r.fuel);
        if (was === pit.index && r.shortcut < 0) after = r.fuel;
      }
      expect(r.finished).toBe(true);
      return { time: r.finishTime, needed, least, after };
    }

    it.each([["seifenkiste", NO_TUNING], ["brummi", NO_TUNING], ["rakete", FULL]] as const)("%s: one stop is enough, after whichever lap, and pays off", (id, tuning) => {
      const dry = race(id, tuning, []);
      expect(dry.needed).toBe(true);
      expect(dry.least).toBe(0);
      for (const lap of [1, 2, 3]) {
        const run = race(id, tuning, [lap]);
        // Filled up by the time it leaves, and never down to where the engine fades.
        expect(run.after).toBe(1);
        expect(run.least).toBeGreaterThan(fuelTuning.reserve);
        expect(run.time).toBeLessThan(dry.time - 5);
      }
    }, 60_000);

    it("knows whether the tank lasts to the finish", () => {
      const world = worldWith("flitzer", 4);
      const r = world.racers[0];
      Object.assign(r, { lap: 2, nextGate: 1, nearest: 0 });
      expect(needsFuel(world, r)).toBe(false);
      expect(fuelRange(world, r) / track.length).toBeCloseTo(3.2, 1);
      r.fuel = 0.8;
      expect(needsFuel(world, r)).toBe(true);
      r.finished = true;
      expect(needsFuel(world, r)).toBe(false);
    });

    it("without fuel a car still moves, at half its speed", () => {
      const top = (fuel: number) => {
        const world = worldWith("rakete");
        const r = world.racers[0];
        let best = 0;
        for (let k = 0; k < 60 * 20; k++) {
          r.fuel = fuel;
          stepCommands(world, { 0: bot(world, 0) });
          if (k > 300) best = Math.max(best, speed(r));
        }
        return best;
      };
      const bot = botDriver();
      expect(top(0) / top(1)).toBeGreaterThan(0.4);
      expect(top(0) / top(1)).toBeLessThan(0.7);
    });

    it("going back on the track is no way out of the pit lane", () => {
      const world = worldWith();
      const r = world.racers[0];
      putInPit(r, 0.5, LIMIT);
      stepWorld(world, { 0: GAS }, DT);
      resetRacer(world, r);
      expect(projectOnPath(pit, r.state.x, r.state.y).d).toBeLessThan(0.01);
      stepWorld(world, { 0: GAS }, DT);
      expect(r.shortcut).toBe(pit.index);
    });

    it("the tank is part of a snapshot, and an online client predicts it", () => {
      const server = worldWith();
      const client = worldWith();
      client.predicted = true;
      server.racers[0].fuel = 0.4;
      putInPit(server.racers[0], 0.4, LIMIT);
      applySnapshot(client, writeSnapshot(server));
      expect(client.racers[0].fuel).toBeCloseTo(0.4, 6);
      for (let k = 0; k < 30; k++) for (const w of [server, client]) stepWorld(w, { 0: GAS }, DT);
      expect(server.racers[0].fuel).toBeGreaterThan(0.41);
      expect(client.racers[0].fuel).toBeCloseTo(server.racers[0].fuel, 4);
    });
  });
});

it("tracks without a pit lane have no fuel stop", () => {
  const track = buildTrack(TRACKS.find((d) => d.id === "waldpark")!);
  expect(track.pitGates).toEqual([]);
  const world = createWorld({ track, totalLaps: 4, fuelStop: true, racers: [{ name: "P", isPlayer: true, car: CARS[0], color: 0 }] });
  expect(world.fuelStop).toBe(false);
});
