import { describe, expect, it } from "vitest";
import { buildTrack, carById, createWorld, DT, headingAt, NO_INPUT, stepWorld, TRACKS, type Input, type World } from "../src";

/** One car standing at sample `i`, `lat` metres left of the centre, turned by `angle` from the track direction. */
function standing(track: ReturnType<typeof buildTrack>, i: number, lat: number, angle: number, isPlayer: boolean): World {
  const world = createWorld({
    track,
    totalLaps: 3,
    seed: 3,
    skipCountdown: true,
    racers: [{ name: "A", isPlayer, car: carById("flitzer"), color: 0, aiSkill: 0.6 }],
  });
  const r = world.racers[0];
  r.state.x = track.xs[i] + track.nx[i] * lat;
  r.state.y = track.ys[i] + track.ny[i] * lat;
  r.state.heading = headingAt(track, i) + angle;
  r.nearest = i;
  return world;
}

describe("getting going again from a standstill", () => {
  for (const def of TRACKS) {
    it(`${def.name}: a computer driver frees itself from the barrier, whichever way it faces`, () => {
      const track = buildTrack(def);
      for (let k = 0; k < 12; k++) {
        const i = Math.floor((k * track.count) / 12);
        for (const side of [-1, 1]) {
          for (const angle of [0.5, 1.57, 2.2, 3.1]) {
            const world = standing(track, i, side * (track.hw[i] + track.ro[i] - 2.3), side * angle, false);
            const r = world.racers[0];
            let travelled = 0;
            let last = r.nearest;
            for (let n = 0; n < 60 * 25 && travelled < 20; n++) {
              stepWorld(world, {}, DT);
              let d = r.nearest - last;
              if (d > track.count / 2) d -= track.count;
              if (d < -track.count / 2) d += track.count;
              travelled += d * track.spacing;
              last = r.nearest;
            }
            expect(travelled, `sample ${i}, side ${side}, angle ${angle}`).toBeGreaterThanOrEqual(20);
          }
        }
      }
    }, 30_000);
  }

  it("a computer driver that slid onto a side road without meaning to follows it instead of pushing against its barrier for ever", () => {
    const track = buildTrack(TRACKS.find((t) => t.id === "eifelschleife")!);
    const world = standing(track, track.shortcuts[0].from, 0, 0, false);
    const r = world.racers[0];
    // Just behind the fork, nose towards the main road.
    Object.assign(r.state, { x: 419.5, y: 576.4, heading: 1.1 });
    Object.assign(r, { nearest: 2127, shortcut: 0 });
    for (let n = 0; n < 60 * 40 && r.shortcut === 0; n++) stepWorld(world, {}, DT);
    expect(r.shortcut).toBe(-1);
    expect(r.nearest).toBeGreaterThan(track.shortcuts[0].to - 30);
  });

  it("the player gets off a wall by reversing with the steering held, then driving on", () => {
    const track = buildTrack(TRACKS[0]);
    const i = 20;
    for (const side of [-1, 1] as const) {
      const world = standing(track, i, side * (track.hw[i] + track.ro[i] - 2.5), side * 1.57, true);
      const r = world.racers[0];
      const drive = (input: Partial<Input>, seconds: number) => {
        for (let n = 0; n < seconds * 60; n++) stepWorld(world, { 0: { ...NO_INPUT, ...input } }, DT);
      };
      drive({ throttle: true }, 1); // nose pressed against the wall
      const from = Math.abs(r.state.heading - headingAt(track, i));
      drive({ brake: true, steer: side }, 1.5);
      expect(Math.abs(r.state.heading - headingAt(track, i))).toBeLessThan(from - 0.7);
      const { x, y } = r.state;
      drive({ throttle: true }, 1);
      expect(Math.hypot(r.state.x - x, r.state.y - y)).toBeGreaterThan(4);
    }
  });
});
