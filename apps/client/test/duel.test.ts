import { describe, expect, it } from "vitest";
import { buildTrack, encodeCommand, NO_INPUT, RACE_LAPS, TICK_RATE, TRACKS } from "@mini-racer/sim";
import { Duel, DUEL_SIDES } from "../src/duel";
import { botDriver } from "../../../packages/sim/test/bot";

const track = buildTrack(TRACKS[0]);
const setup = { trackId: TRACKS[0].id, carId: "flitzer", seed: 3, swapped: false };
const GAS = encodeCommand({ ...NO_INPUT, throttle: true });

function drive(duel: Duel, seconds: number, left: number, right: number): void {
  for (let i = 0; i < seconds * TICK_RATE; i++) duel.step(left, right);
}

describe("duel", () => {
  it("is just two people in the same car with different paint", () => {
    const { world } = new Duel(setup, track);
    expect(world.racers).toHaveLength(2);
    expect(world.racers.every((r) => r.isPlayer && r.car.id === "flitzer")).toBe(true);
    expect(world.racers[0].params).toEqual(world.racers[1].params);
    expect(world.racers[0].color).not.toBe(world.racers[1].color);
    expect(world.totalLaps).toBe(RACE_LAPS);
  });

  it("each driver moves only their own car, also after swapping the grid", () => {
    for (const swapped of [false, true]) {
      const duel = new Duel({ ...setup, swapped }, track);
      const [left, right] = duel.players.map((id) => duel.world.racers[id]);
      expect([left.name, right.name]).toEqual(DUEL_SIDES.map((s) => s.name));
      expect(left.id).toBe(swapped ? 1 : 0);
      const start = [right.state.x, right.state.y];
      drive(duel, 3.5, GAS, 0);
      expect(Math.hypot(left.state.vx, left.state.vy)).toBeGreaterThan(1);
      expect([right.state.x, right.state.y]).toEqual(start);
    }
  });

  it("ends as soon as both are through", () => {
    const duel = new Duel(setup, track);
    const bots = [botDriver(1), botDriver(2)];
    for (let i = 0; i < 600 * TICK_RATE && !duel.ended; i++) duel.step(bots[0](duel.world, 0), bots[1](duel.world, 1));
    expect(duel.ended).toBe(true);
    expect(duel.world.racers.every((r) => r.finished)).toBe(true);
  });

  it("does not wait longer than a minute for the loser", () => {
    const duel = new Duel(setup, track);
    const bot = botDriver(1);
    for (let i = 0; i < 600 * TICK_RATE && !duel.ended; i++) duel.step(bot(duel.world, 0), 0);
    const [winner, loser] = duel.world.racers;
    expect(duel.ended).toBe(true);
    expect(loser.finished).toBe(false);
    expect(winner.place).toBe(1);
    expect(duel.world.time - winner.finishTime).toBeCloseTo(60, 1);
  });
});
