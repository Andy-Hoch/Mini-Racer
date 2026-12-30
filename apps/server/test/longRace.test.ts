import { expect, it } from "vitest";
import { decodeGhost, encodeGhost, NO_TUNING, onlineResult, TICK_RATE } from "@mini-racer/sim";
import { botDriver } from "../../../packages/sim/test/bot";
import { OnlineRace } from "../src/race";

it("Eifel-Schleife online: eine Runde bis ins Ziel, Nachzügler haben zwei Minuten", () => {
  // The rocket wins, the soapbox arrives much later, one never starts.
  const drivers = ["rakete", "seifenkiste", "flitzer"].map((carId, i) => ({ name: `F${i}`, carId, color: 0, tuning: NO_TUNING }));
  const race = new OnlineRace("eifelschleife", drivers, 5, 0);
  const w = race.world;
  const bots = [botDriver(1), botDriver(2)];
  let now = 0;
  while (!race.ended && now < 11 * 60_000) {
    bots.forEach((bot, i) => race.input(i, w.tick + 1, new Uint8Array([bot(w, i)])));
    race.advance((now += 1000 / TICK_RATE + 0.001));
  }
  const [first, second, parked] = w.racers;
  expect([first, second, parked].map((r) => r.finished)).toEqual([true, true, false]);
  expect(second.finishTime - first.finishTime).toBeGreaterThan(30);
  // Two minutes after the winner it is over, although somebody never came.
  expect(w.time - first.finishTime).toBeGreaterThan(119);
  expect(w.time - first.finishTime).toBeLessThan(121);

  const [win, late, none] = [0, 1, 2].map((i) => onlineResult(w, i, null));
  expect(win).toMatchObject({ finished: true, newRecord: true });
  expect(win.lapTimes).toHaveLength(1);
  expect(win.reward.lines[0].label).toContain("Platz 1 von 2");
  expect(late.xp).toBeGreaterThan(0);
  expect(none.reward.total).toBe(0);

  // The ghost of the long lap survives being stored.
  const ghost = race.ghosts[0].best!;
  const text = encodeGhost(ghost);
  expect(text.length).toBeLessThan(100_000);
  const back = decodeGhost(text)!;
  expect(back.samples.length).toBe(ghost.samples.length);
  for (let i = 0; i < ghost.samples.length; i += 301) if (i % 3 < 2) expect(Math.abs(back.samples[i] - ghost.samples[i])).toBeLessThan(0.06);
}, 30_000);
