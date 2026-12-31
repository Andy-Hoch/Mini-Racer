import { describe, expect, it } from "vitest";
import {
  CARS,
  driverLevel,
  driverTitle,
  DRIVER_TITLES,
  isTrackUnlocked,
  newlyUnlocked,
  nextUnlock,
  RACE_LAPS,
  raceXp,
  timeTrialXp,
  trackAccess,
  trackPrice,
  TRACK_UNLOCK_XP,
  TRACKS,
  tracksByUnlock,
} from "../src";

const xp = (place: number, field: number, laps = RACE_LAPS, mul = 1) => raceXp({ place, field, laps, difficultyMul: mul });

describe("track unlocks", () => {
  it("a fresh profile can drive the first track and the kart track, which brings no title", () => {
    const open = TRACKS.filter((t) => isTrackUnlocked(t.id, 0)).map((t) => t.id);
    expect(open).toEqual(["kinderzimmer", "schumiring"]);
    expect(tracksByUnlock().map((t) => t.id)).not.toContain("schumiring");
    expect(nextUnlock(0)!.from).toBe(0);
    expect(driverLevel(0)).toBe(1);
  });

  it("every track has a threshold, and they rise in menu order", () => {
    for (const t of TRACKS) expect(TRACK_UNLOCK_XP[t.id], t.id).toBeTypeOf("number");
    const free = TRACKS.filter((t) => !trackPrice(t.id) && t.id !== "schumiring");
    const xs = free.map((t) => TRACK_UNLOCK_XP[t.id]);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    expect(tracksByUnlock().map((t) => t.id)).toEqual(free.map((t) => t.id));
  });

  it("the last track takes about 70 to 100 average races", () => {
    const average = xp(3, 6);
    const races = Math.max(...Object.values(TRACK_UNLOCK_XP)) / average;
    expect(races).toBeGreaterThanOrEqual(70);
    expect(races).toBeLessThanOrEqual(100);
  });

  it("each gap between two tracks is at least 1.5 times the one before", () => {
    const xs = tracksByUnlock().map((t) => TRACK_UNLOCK_XP[t.id]);
    for (let i = 2; i < xs.length; i++) expect(xs[i] - xs[i - 1], `gap ${i}`).toBeGreaterThanOrEqual(1.5 * (xs[i - 1] - xs[i - 2]));
  });

  it("nextUnlock counts down and ends with null", () => {
    expect(nextUnlock(0)).toMatchObject({ at: 200, missing: 200, from: 0 });
    expect(nextUnlock(0)!.track.id).toBe("kueche");
    expect(nextUnlock(620)).toMatchObject({ at: 1100, missing: 480, from: 500 });
    expect(nextUnlock(620)!.track.id).toBe("bad");
    expect(nextUnlock(4000)).toBeNull();
    expect(driverLevel(4000)).toBe(tracksByUnlock().length);
  });

  it("tracks a save kept from older thresholds stay open and are skipped", () => {
    expect(isTrackUnlocked("bad", 0, ["bad"])).toBe(true);
    expect(nextUnlock(620, ["bad"])!.track.id).toBe("weihnachten");
    expect(newlyUnlocked(1000, 200, ["bad"])).toEqual([]);
  });

  it("premium tracks need EP first, then coins", () => {
    expect(trackPrice("monaco")).toBeGreaterThan(Math.max(...CARS.map((c) => c.price)));
    expect(trackAccess("monaco", 3999, [])).toBe("locked");
    expect(trackAccess("monaco", 4000, [])).toBe("buyable");
    expect(trackAccess("monaco", 4000, ["monaco"])).toBe("open");
    // Each one is bought on its own.
    expect(trackPrice("beachcity")).toBe(trackPrice("monaco"));
    expect(trackAccess("beachcity", 3999, [])).toBe("locked");
    expect(trackAccess("beachcity", 4000, ["monaco"])).toBe("buyable");
    expect(trackAccess("beachcity", 4000, ["beachcity"])).toBe("open");
    for (const id of ["eifelgp", "eifelschleife", "deutschlandring", "karlmayring"]) {
      expect(trackPrice(id), id).toBe(trackPrice("monaco"));
      expect(trackAccess(id, 3999, []), id).toBe("locked");
      expect(trackAccess(id, 4000, ["monaco"]), id).toBe("buyable");
      expect(trackAccess(id, 4000, [id]), id).toBe("open");
    }
    expect(trackAccess("waldpark", 4000, [])).toBe("open");
    expect(trackAccess("waldpark", 3999, [])).toBe("locked");
    // The banner after a race announces only what is really open.
    expect(newlyUnlocked(3990, 30).map((t) => t.id)).toEqual(["waldpark"]);
  });

  it("newlyUnlocked reports only the tracks crossed by this gain", () => {
    expect(newlyUnlocked(100, 30)).toEqual([]);
    expect(newlyUnlocked(180, 30).map((t) => t.id)).toEqual(["kueche"]);
    expect(newlyUnlocked(0, 550).map((t) => t.id)).toEqual(["kueche", "schreibtisch"]);
  });
});

describe("experience points", () => {
  it("matches the examples", () => {
    expect(xp(6, 6)).toBe(20);
    expect(xp(3, 6)).toBe(50);
    expect(xp(1, 6)).toBe(70);
    expect(xp(1, 2, 4, 0.7)).toBe(20);
  });

  it("more opponents behind you never give fewer EP", () => {
    for (let field = 2; field <= 6; field++) {
      for (let place = 2; place <= field; place++) expect(xp(place - 1, field)).toBeGreaterThanOrEqual(xp(place, field));
    }
    expect(xp(1, 3)).toBe(xp(3, 5));
  });

  it("scales with laps and difficulty, always at least 5", () => {
    expect(xp(1, 6, 5)).toBeGreaterThan(xp(1, 6, 4));
    expect(xp(1, 6, 4, 1.5)).toBeGreaterThan(xp(1, 6, 4, 1));
    expect(xp(2, 2, 3, 0.7)).toBe(10);
    expect(xp(2, 2, 1, 0.7)).toBe(5);
    expect(xp(9, 2)).toBe(20);
  });

  it("time trial: 5 per lap, up to ten laps", () => {
    expect(timeTrialXp(0)).toBe(0);
    expect(timeTrialXp(3)).toBe(15);
    expect(timeTrialXp(25)).toBe(50);
  });

  it("has a title for every driver level", () => {
    expect(DRIVER_TITLES.length).toBe(tracksByUnlock().length);
    expect(new Set(DRIVER_TITLES).size).toBe(DRIVER_TITLES.length);
    expect(driverTitle(0)).toBe(DRIVER_TITLES[0]);
    expect(driverTitle(200)).toBe(DRIVER_TITLES[1]);
    expect(driverTitle(99999)).toBe(DRIVER_TITLES[DRIVER_TITLES.length - 1]);
  });
});
