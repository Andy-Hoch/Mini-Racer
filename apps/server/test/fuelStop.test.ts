import { expect, it } from "vitest";
import { needsFuel } from "@mini-racer/sim";
import { botDriver } from "../../../packages/sim/test/bot";
import { Browser, db, go, lobbyOf, Tv } from "./onlineHelpers";

it("Tankstopp: im Grand Prix offen für alle Bildschirme, im einzelnen Rennen zu", async () => {
  const a = new Browser("Anna", 40);
  const [host, code] = await lobbyOf(a);
  db.prepare("INSERT INTO tracks (user_id, track) VALUES (?, 'monaco')").run(host.lobby!.hostId);
  const tv = await new Tv().open();
  await tv.say({ t: "watch", code }).until(() => tv.lobby);

  // Same car, same driver: only one of them stops for fuel.
  host.drive = botDriver(3, 0.9, [2]);
  a.drive = botDriver(3, 0.9);
  await host.say({ t: "cup", tracks: ["monaco", "kinderzimmer", "kinderzimmer"] }).until(() => host.lobby!.cup);
  await go(host, a);
  await tv.until(() => tv.race);
  for (const b of [host, a, tv]) expect(b.race!.world.fuelStop).toBe(true);
  const id = host.race!.playerId;
  const other = a.race!.playerId;

  await host.until(() => host.race!.player.lap === 2 && host.race!.player.fuel < 0.6, 30_000);
  expect(needsFuel(host.race!.world, host.race!.player)).toBe(true);
  await host.until(() => host.race!.player.shortcut >= 0, 20_000);
  await host.until(() => host.race!.player.shortcut < 0 && host.race!.player.fuel > 0.95, 10_000);
  // Everybody sees who has been in the pit lane.
  for (const b of [a, tv]) {
    await b.until(() => b.race!.world.racers[id].fuel > 0.9);
    expect(needsFuel(b.race!.world, b.race!.world.racers[id])).toBe(false);
    expect(needsFuel(b.race!.world, b.race!.world.racers[other])).toBe(true);
  }
  await a.until(() => a.race!.player.fuel === 0, 30_000);
  expect(host.race!.player.fuel).toBeGreaterThan(0.3);

  await a.until(() => a.result, 40_000);
  const { standings } = a.result!;
  expect(standings.map((s) => s.finishTime !== null)).toEqual([true, true]);
  expect(standings[other].finishTime! - standings[id].finishTime!).toBeGreaterThan(8);
  // Mostly smooth, as in any other race: the look-ahead knows about the pit lane and the tank.
  for (const b of [host, a]) {
    const sorted = b.jumps.map(Math.abs).sort((x, y) => x - y);
    expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(0.15);
  }

  // The same track as a single race.
  await host.until(() => host.lobby!.cup!.phase === "break");
  host.say({ t: "endCup" });
  await host.until(() => host.lobby!.cup!.phase === "over");
  await host.say({ t: "track", trackId: "monaco" }).until(() => host.lobby!.cup === null);
  const last = host.race!.start.id;
  a.say({ t: "ready", ready: true });
  await host.until(() => host.lobby!.members.every((m) => m.ready || m.id === host.lobby!.hostId));
  host.say({ t: "start" });
  await host.until(() => host.race!.start.id !== last);
  expect(host.race!.world.fuelStop).toBe(false);
}, 150_000);
