import { describe, expect, it } from "vitest";
import {
  buildTrack,
  CARS,
  carById,
  carOn,
  createWorld,
  DT,
  headingAt,
  NO_INPUT,
  slipSpeed,
  stepWorld,
  raceLaps,
  TRACKS,
  type Input,
  type World,
} from "../src";

const GAS: Input = { ...NO_INPUT, throttle: true };
const kids = TRACKS.find((t) => t.id === "kinderzimmer")!;
const kitchen = TRACKS.find((t) => t.id === "kueche")!;

/** Three human cars on the grid: 0 in front, 2 right behind it (8 units), 1 parked far away. */
function draftWorld(withLeader: boolean): World {
  const track = buildTrack(kids);
  const car = carById("flitzer");
  const world = createWorld({
    track,
    totalLaps: 3,
    skipCountdown: true,
    racers: [0, 1, 2].map((i) => ({ name: `P${i}`, isPlayer: true, car, color: 0 })),
  });
  const park = (i: number) => {
    const s = world.racers[i].state;
    const k = Math.floor(track.count / 2);
    s.x = track.xs[k];
    s.y = track.ys[k];
  };
  park(1);
  if (!withLeader) park(0);
  return world;
}

describe("slipstream", () => {
  it("a car right behind another builds up draft and goes faster", () => {
    const withLead = draftWorld(true);
    const alone = draftWorld(false);
    for (let i = 0; i < 90; i++) {
      stepWorld(withLead, { 0: GAS, 2: GAS }, DT);
      stepWorld(alone, { 2: GAS }, DT);
    }
    const f = withLead.racers[2];
    const a = alone.racers[2];
    expect(f.draft).toBeGreaterThan(0.4);
    expect(a.draft).toBe(0);
    expect(Math.hypot(f.state.vx, f.state.vy)).toBeGreaterThan(Math.hypot(a.state.vx, a.state.vy));
  });
});

describe("tyre coat", () => {
  function coatWorld(): World {
    const track = buildTrack(kitchen);
    return createWorld({
      track,
      totalLaps: 3,
      skipCountdown: true,
      racers: [{ name: "P", isPlayer: true, car: carById("flitzer"), color: 0 }],
    });
  }

  /** Puts the car on the centreline at sample k, rolling forward with a sideways kick. */
  function launch(world: World, k: number): void {
    const t = world.track;
    const r = world.racers[0];
    const h = headingAt(t, k);
    r.state.x = t.xs[k];
    r.state.y = t.ys[k];
    r.state.heading = h;
    r.state.vx = Math.cos(h) * 15 - Math.sin(h) * 10;
    r.state.vy = Math.sin(h) * 15 + Math.cos(h) * 10;
    r.nearest = k;
  }

  it("milk on the tyres keeps the car sliding for a moment, then wears off", () => {
    const coated = coatWorld();
    const clean = coatWorld();
    // Dip the tyres in the milk puddle.
    const r = coated.racers[0];
    r.state.x = -78;
    r.state.y = 26;
    stepWorld(coated, { 0: NO_INPUT }, DT);
    expect(r.coat.look).toBe("milk");
    expect(r.coat.amount).toBe(1);

    launch(coated, 5);
    launch(clean, 5);
    for (let i = 0; i < 20; i++) {
      stepWorld(coated, { 0: NO_INPUT }, DT);
      stepWorld(clean, { 0: NO_INPUT }, DT);
    }
    expect(Math.abs(slipSpeed(r.state))).toBeGreaterThan(Math.abs(slipSpeed(clean.racers[0].state)) * 1.2);

    for (let i = 0; i < 180; i++) stepWorld(coated, { 0: NO_INPUT }, DT);
    expect(r.coat.amount).toBe(0);
    expect(r.coat.look).toBeNull();
  });
});

describe("racecraft", () => {
  for (const def of TRACKS) {
    it(`${def.name}: computer drivers swap places during the race`, () => {
      const track = buildTrack(def);
      const world = createWorld({
        track,
        totalLaps: Math.min(3, raceLaps(def)),
        seed: 11,
        racers: CARS.map((c, i) => ({ name: c.name, isPlayer: false, car: carById(carOn(def, c.id)), color: 0, aiSkill: 0.4 + i * 0.1 })),
      });
      let swaps = 0;
      let order = "";
      let ticks = 0;
      while (world.phase !== "done" && ticks < 60 * 60 * 7) {
        stepWorld(world, {}, DT);
        ticks++;
        // Ignore the start scramble; count overtakes after the first 10 s.
        if (world.time < 10 || ticks % 30) continue;
        const now = world.racers.map((r) => r.place).join();
        if (order && now !== order) swaps++;
        order = now;
      }
      expect(world.racers.filter((r) => !r.finished)).toEqual([]);
      expect(swaps).toBeGreaterThan(0);
    }, 60_000);
  }

  it("is deterministic: the same seed gives the same race", () => {
    const run = () => {
      const world = createWorld({
        track: buildTrack(kids),
        totalLaps: 2,
        seed: 3,
        racers: CARS.map((c) => ({ name: c.name, isPlayer: false, car: c, color: 0, aiSkill: 0.3 })),
      });
      while (world.phase !== "done") stepWorld(world, {}, DT);
      return world.racers.map((r) => r.finishTime.toFixed(4)).join();
    };
    expect(run()).toBe(run());
  }, 60_000);
});

describe("ghost recording", () => {
  it("survives encoding with sub-decimetre error", async () => {
    const { encodeGhost, decodeGhost, ghostPose } = await import("../src");
    const samples = new Float32Array(600 * 3);
    for (let i = 0; i < 600; i++) {
      samples[i * 3] = Math.cos(i / 50) * 120.37;
      samples[i * 3 + 1] = Math.sin(i / 50) * -85.11;
      samples[i * 3 + 2] = ((i / 40) % (Math.PI * 2)) - Math.PI;
    }
    const back = decodeGhost(encodeGhost({ lapTime: 19.87, step: 2, samples }))!;
    expect(back.lapTime).toBe(19.87);
    expect(back.samples.length).toBe(samples.length);
    let worst = 0;
    for (let i = 0; i < samples.length; i++) worst = Math.max(worst, Math.abs(back.samples[i] - samples[i]));
    expect(worst).toBeLessThan(0.1);
    // Interpolation half-way between sample 10 and 11 (ticks 20..22).
    const p = ghostPose(back, 21)!;
    expect(p.x).toBeCloseTo((back.samples[30] + back.samples[33]) / 2, 5);
    expect(ghostPose(back, 600 * 2)).toBeNull();
    expect(decodeGhost("kaputt")).toBeNull();
  });
});
