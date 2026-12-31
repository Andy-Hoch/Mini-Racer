import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CARS, TRACKS, type CarDef } from "@mini-racer/sim";

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The lists on a day for somebody who was given the last track and bought the last car. */
async function listsOn(day: string) {
  vi.setSystemTime(new Date(`${day}T12:00:00Z`));
  const m = await import("../src/profile");
  const [track, car] = [TRACKS.at(-1)!.id, CARS.at(-1)!.id];
  m.setProfile({ ...m.getProfile(), xp: 0, tracks: [track], owned: ["flitzer", car] }, true);
  return { ...m, track, car };
}

const ids = (list: readonly { id: string }[]) => list.map((x) => x.id);

it("what you can play comes first, otherwise the order stays", async () => {
  const { sortedTracks, sortedCars, trackUnlocked, owns, track, car } = await listsOn("2026-07-01");
  const open = TRACKS.filter((t) => trackUnlocked(t.id));
  expect(open.at(-1)!.id).toBe(track);
  expect(ids(sortedTracks())).toEqual(ids([...open, ...TRACKS.filter((t) => !trackUnlocked(t.id))]));
  expect(ids(sortedCars()).slice(0, 2)).toEqual(["flitzer", car]);
  expect(ids(sortedCars())).toEqual(ids([...CARS.filter((c) => owns(c.id)), ...CARS.filter((c) => !owns(c.id))]));
  const some: CarDef[] = CARS.slice(1);
  expect(sortedCars(some)[0].id).toBe(car);
});

it("at Christmas all tracks are open, and your own cars come before the borrowed ones", async () => {
  const { sortedTracks, sortedCars, car } = await listsOn("2026-12-25");
  expect(ids(sortedTracks())).toEqual(ids(TRACKS));
  expect(ids(sortedCars()).slice(0, 2)).toEqual(["flitzer", car]);
});
