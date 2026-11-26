import { describe, expect, it } from "vitest";
import { buildTrack, carById, createWorld, DT, NO_INPUT, stepWorld, TRACKS, type Input } from "../src";

function world(flip: boolean) {
  const track = buildTrack(TRACKS[0]);
  const w = createWorld({
    track,
    racers: [{ name: "Du", isPlayer: true, car: carById("flitzer"), color: 0xe8452c }],
    totalLaps: 3,
    skipCountdown: true,
  });
  if (flip) w.racers[0].state.heading += Math.PI;
  return w;
}

function drive(w: ReturnType<typeof world>, input: Input, seconds: number): number {
  let firstWrong = -1;
  for (let i = 0; i < seconds * 60; i++) {
    stepWorld(w, { 0: input }, DT);
    if (w.racers[0].wrongWay && firstWrong < 0) firstWrong = i / 60;
  }
  return firstWrong;
}

describe("wrong-way warning", () => {
  it("shows up within a second when driving against the race direction", () => {
    const t = drive(world(true), { ...NO_INPUT, throttle: true }, 1.5);
    expect(t).toBeGreaterThan(0.5);
    expect(t).toBeLessThan(1);
  });

  it("never shows when driving the right way", () => {
    expect(drive(world(false), { ...NO_INPUT, throttle: true }, 4)).toBe(-1);
  });

  it("does not show when reversing with the nose pointing the right way", () => {
    expect(drive(world(false), { ...NO_INPUT, brake: true }, 3)).toBe(-1);
  });

  it("goes away again after turning back round", () => {
    const w = world(true);
    drive(w, { ...NO_INPUT, throttle: true }, 1.5);
    expect(w.racers[0].wrongWay).toBe(true);
    w.racers[0].state.heading -= Math.PI;
    drive(w, { ...NO_INPUT, throttle: true }, 0.5);
    expect(w.racers[0].wrongWay).toBe(false);
  });
});
