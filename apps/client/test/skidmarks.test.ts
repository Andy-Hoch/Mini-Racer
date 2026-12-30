import { describe, expect, it } from "vitest";
import { buildTrack, CARS, createWorld, stepWorld, TRACKS } from "@mini-racer/sim";
import { MAX_TILES, Skidmarks } from "../src/render/skidmarks";

const track = (id: string) => buildTrack(TRACKS.find((d) => d.id === id)!);
const sharpness = (t: { w: number; target: { width: number } }) => t.target.width / t.w;

function drive(id: string, seconds: number) {
  const t = track(id);
  const marks = new Skidmarks();
  marks.setTrack(t);
  const world = createWorld({ track: t, totalLaps: 1, seed: 2, skipCountdown: true, racers: CARS.map((car) => ({ name: car.name, isPlayer: false, car, color: 0, aiSkill: 0.8 })) });
  const most = { tiles: 0 };
  for (let k = 0; k < seconds * 60; k++) {
    stepWorld(world, {});
    marks.update(world.racers);
    most.tiles = Math.max(most.tiles, marks["tiles"].size);
  }
  return { marks, world, most, tiles: [...marks["tiles"].values()] };
}

describe("tyre marks", () => {
  it("an ordinary track has one texture that keeps everything", () => {
    const { tiles } = drive("beachcity", 5);
    expect(tiles).toHaveLength(1);
    expect(tiles[0].queue.length).toBeGreaterThan(1000);
    expect(sharpness(tiles[0])).toBeGreaterThan(2);
  });

  it("on the Eifel-Schleife sharp tiles follow the cars, and there are never too many", () => {
    const { marks, tiles, world, most } = drive("eifelschleife", 100);
    expect(most.tiles).toBe(MAX_TILES);
    expect(marks.group.children).toHaveLength(MAX_TILES);
    for (const t of tiles) expect(sharpness(t)).toBeCloseTo(4);
    // Everybody drives on one.
    for (const { state: s } of world.racers) expect(tiles.some((t) => s.x >= t.minX && s.x <= t.minX + t.w && s.y >= t.minY && s.y <= t.minY + t.h)).toBe(true);
  });

  it("a new track or a new race starts clean", () => {
    const { marks, tiles } = drive("eifelschleife", 5);
    marks.clear();
    expect(tiles.every((t) => t.needsClear && !t.queue.length)).toBe(true);
    marks.setTrack(track("kinderzimmer"));
    expect(marks.group.children).toHaveLength(1);
  });
});
