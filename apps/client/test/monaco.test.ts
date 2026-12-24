import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, TRACKS } from "@mini-racer/sim";
import { landDistance, planCity } from "../src/render/monacoLayout";
import { BARRIER_SPACE, outline, overlaps } from "../src/render/plots";
import { decorPlan } from "../src/render/themeDecor";
import { tunnelSamples } from "../src/render/tunnel";
import { ambientAfloat } from "../src/render/ambientView";

const t = buildTrack(TRACKS.find((d) => d.id === "monaco")!);
const { actors, scenes, clearings } = decorPlan(t);
const city = planCity(t, clearings);
const blocks = [...city.landmarks, ...city.garages, ...city.stands, ...city.houses];

describe("Monaco: the town", () => {
  it("has a harbour, a skyline and people", () => {
    expect(city.houses.length).toBeGreaterThan(150);
    expect(city.garages.length).toBeGreaterThan(8);
    expect(city.stands.length).toBeGreaterThan(14);
    expect(city.boats.length).toBeGreaterThan(50);
    expect(city.palms.length).toBeGreaterThan(80);
  });

  it("the whole track lies on dry land", () => {
    for (let i = 0; i < t.count; i++)
      for (const side of [1, -1]) {
        const off = (t.hw[i] + t.ro[i]) * side;
        expect(landDistance(t.xs[i] + t.nx[i] * off, t.ys[i] + t.ny[i] * off), `sample ${i}`).toBeGreaterThan(4);
      }
  });

  it("buildings stand behind the barriers, on land and not in each other", () => {
    for (const b of blocks)
      for (const p of outline(b)) {
        expect(corridorClearance(t, p.x, p.y)).toBeGreaterThan(BARRIER_SPACE - 0.5);
        expect(landDistance(p.x, p.y)).toBeGreaterThan(0.9);
      }
    for (let i = 0; i < blocks.length; i++) for (let j = 0; j < i; j++) expect(overlaps(blocks[i], blocks[j], -0.5)).toBe(false);
  });

  it("next to the road houses stay low, so they do not hide it from above", () => {
    for (const h of city.houses) {
      const room = Math.min(...outline(h).map((p) => corridorClearance(t, p.x, p.y)));
      if (room < 8) expect(h.h).toBeLessThanOrEqual(12);
    }
  });

  it("boats float, everybody else stays dry", () => {
    for (const b of city.boats) expect(landDistance(b.x, b.y)).toBeLessThan(0);
    for (const s of scenes) expect(landDistance(s.x, s.y)).toBeGreaterThan(0);
    expect(actors.some((a) => ambientAfloat("monaco", a.kind))).toBe(true);
    for (const a of actors) {
      const afloat = ambientAfloat("monaco", a.kind);
      if (afloat === undefined) continue;
      if (afloat) expect(landDistance(a.x, a.y) + a.r).toBeLessThan(0);
      else expect(landDistance(a.x, a.y) - a.r).toBeGreaterThan(0);
    }
  });

  it("the tunnel covers about 150 m and never the start", () => {
    const [list] = tunnelSamples(t);
    expect(list.length * t.spacing).toBeGreaterThan(140);
    expect(list.length * t.spacing).toBeLessThan(200);
    expect(list).not.toContain(0);
  });
});
