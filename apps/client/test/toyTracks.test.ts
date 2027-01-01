import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, PROP_ROOFS, roadClearance, TRACKS } from "@mini-racer/sim";
import * as farm from "../src/render/farmLayout";
import { BARRIER_SPACE, outline, overlaps } from "../src/render/plots";
import * as sandpit from "../src/render/sandpitLayout";
import { decorPlan, inClearing } from "../src/render/themeDecor";

const build = (id: string) => buildTrack(TRACKS.find((d) => d.id === id)!);

describe("the sandpit", () => {
  const t = build("sandkasten");

  it("lies inside its wooden frame, with room between beam and barrier", () => {
    const { x0, y0, x1, y1 } = sandpit.FRAME;
    expect(t.bounds.minX - x0).toBeGreaterThan(8);
    expect(t.bounds.minY - y0).toBeGreaterThan(8);
    expect(x1 - t.bounds.maxX).toBeGreaterThan(8);
    expect(y1 - t.bounds.maxY).toBeGreaterThan(8);
  });

  it("the castle never reaches over a barrier", () => {
    expect(sandpit.castleRoom(t)).toBeGreaterThan(0.8);
  });
});

describe("the farm", () => {
  const t = build("bauernhof");

  it("no building reaches over the barriers or into another one", () => {
    for (const b of farm.BUILDINGS) for (const p of outline(b)) expect(corridorClearance(t, p.x, p.y), b.kind).toBeGreaterThan(BARRIER_SPACE);
    farm.BUILDINGS.forEach((a, i) => farm.BUILDINGS.slice(0, i).forEach((b) => expect(overlaps(a, b, 0.5), `${a.kind} ${b.kind}`).toBe(false)));
  });

  it("the filling station stands right beside the pit lane", () => {
    const pump = farm.BUILDINGS.find((b) => b.kind === "pump")!;
    expect(corridorClearance(t, pump.x, pump.y)).toBeLessThan(9);
    expect(Math.abs(pump.x - t.xs[0])).toBeLessThan(40);
  });

  it("the maize lines the maze on both sides, but never stands on it", () => {
    const maize = farm.planMaize(t);
    expect(maize.length).toBeGreaterThan(900);
    expect(maize.length).toBeLessThan(1600);
    for (const p of maize) expect(corridorClearance(t, p.x, p.y)).toBeGreaterThan(1.4);
    const maze = t.shortcuts.find((s) => !s.def.pit)!;
    for (let k = Math.round(maze.count * 0.25); k < maze.count * 0.75; k++)
      for (const side of [1, -1]) {
        const off = (maze.hw[k] + maze.ro[k] + 2.5) * side;
        const [x, y] = [maze.xs[k] + maze.nx[k] * off, maze.ys[k] + maze.ny[k] * off];
        expect(Math.min(...maize.map((p) => Math.hypot(p.x - x, p.y - y))), `${k} ${side}`).toBeLessThan(4);
      }
  });

  it("the grass between the ruts stays on the road and out of puddles", () => {
    const tufts = farm.planTufts(t);
    expect(tufts.length).toBeGreaterThan(600);
    for (const p of tufts) {
      expect(roadClearance(t, p.x, p.y)).toBeLessThan(-3);
      for (const z of t.zones) expect(Math.hypot(z.x - p.x, z.y - p.y)).toBeGreaterThan(Math.max(z.rx, z.ry) - 1.5);
    }
  });

  it("trees, scenes and animals keep out of buildings, maize and pond", () => {
    const trees = t.props.filter((p) => !p.reachable && !inClearing(t, p.x, p.y, 1));
    expect(trees.length).toBeGreaterThan(150);
    const { scenes, actors, water } = decorPlan(t);
    expect(water).toEqual({ pond: farm.POND, bridge: null });
    // The ducks swim on it.
    expect(actors.some((a) => a.x === farm.POND.x && a.y === farm.POND.y)).toBe(true);
    for (const b of farm.BUILDINGS) for (const s of scenes) expect(Math.hypot(s.x - b.x, s.y - b.y), b.kind).toBeGreaterThan(s.r);
    for (const s of scenes) expect(Math.hypot(s.x - farm.POND.x, s.y - farm.POND.y)).toBeGreaterThan(s.r + farm.POND.r);
  });
});

it("whatever you drive under lets you see your car from above", () => {
  for (const id of ["sandkasten", "bauernhof"]) for (const p of build(id).props) if (PROP_ROOFS[p.kind]) expect(PROP_ROOFS[p.kind]!.under, p.kind).toBeLessThan(0.5);
});
