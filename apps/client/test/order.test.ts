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

/** The lists on a day for somebody with these EP and tracks (bought or given), who bought the last car. */
async function listsOn(day: string, xp = 0, tracks: string[] = []) {
  vi.setSystemTime(new Date(`${day}T12:00:00Z`));
  const m = await import("../src/profile");
  const car = CARS.at(-1)!.id;
  m.setProfile({ ...m.getProfile(), xp, tracks, owned: ["flitzer", car] }, true);
  return { ...m, car };
}

/** By EP, then coins, then length. */
const BY_COST = [
  "kinderzimmer", "schumiring", "kueche", "schreibtisch", "bad", "weihnachten", "sandkasten", "waldpark", "bauernhof",
  "monaco", "beachcity", "karlmayring", "deutschlandring", "eifelgp", "eifelschleife",
];

const ids = (list: readonly { id: string }[]) => list.map((x) => x.id);

it("a new driver sees the free tracks first, then the locked ones by cost and length", async () => {
  const { sortedTracks, trackUnlocked } = await listsOn("2026-07-01");
  expect(ids(sortedTracks())).toEqual(BY_COST);
  expect(ids(sortedTracks().filter((t) => trackUnlocked(t.id)))).toEqual(["kinderzimmer", "schumiring"]);
  // The default track and the server rely on the order of TRACKS itself.
  expect(TRACKS[0].id).toBe("kinderzimmer");
  expect(TRACKS.at(-1)!.id).toBe("schumiring");
});

it("tracks you were given come before all locked ones, sorted by what they would cost", async () => {
  const { sortedTracks } = await listsOn("2026-07-01", 0, ["eifelschleife", "monaco", "bad"]);
  const open = ["kinderzimmer", "schumiring", "bad", "monaco", "eifelschleife"];
  expect(ids(sortedTracks())).toEqual([...open, ...BY_COST.filter((id) => !open.includes(id))]);
});

it("premium tracks not bought yet stay behind, even with enough EP", async () => {
  const { sortedTracks, trackBuyable } = await listsOn("2026-07-01", 4000, ["eifelgp"]);
  const list = ids(sortedTracks());
  expect(list.slice(8)).toEqual(["bauernhof", "eifelgp", "monaco", "beachcity", "karlmayring", "deutschlandring", "eifelschleife"]);
  expect(list.slice(10).every(trackBuyable)).toBe(true);
});

it("your own cars come first, otherwise the order stays", async () => {
  const { sortedCars, owns, car } = await listsOn("2026-07-01");
  expect(ids(sortedCars()).slice(0, 2)).toEqual(["flitzer", car]);
  expect(ids(sortedCars())).toEqual(ids([...CARS.filter((c) => owns(c.id)), ...CARS.filter((c) => !owns(c.id))]));
  const some: CarDef[] = CARS.slice(1);
  expect(sortedCars(some)[0].id).toBe(car);
});

it("at Christmas all tracks are open, and your own cars come before the borrowed ones", async () => {
  const { sortedTracks, sortedCars, car } = await listsOn("2026-12-25", 0, ["eifelschleife"]);
  expect(ids(sortedTracks())).toEqual(BY_COST);
  expect(ids(sortedCars()).slice(0, 2)).toEqual(["flitzer", car]);
});
