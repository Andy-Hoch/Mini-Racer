import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, TRACKS } from "@mini-racer/sim";
import { ambientAfloat } from "../src/render/ambientView";
import { bankCircles, bankProfile, BEHIND } from "../src/render/bankLayout";
import { BEACH, duneHeight, landDistance, planBeach, PROMENADE } from "../src/render/beachLayout";
import { BARRIER_SPACE, outline, overlaps } from "../src/render/plots";
import { decorPlan } from "../src/render/themeDecor";

const t = buildTrack(TRACKS.find((d) => d.id === "beachcity")!);
const { actors, scenes, clearings } = decorPlan(t);
const plan = planBeach(t, clearings);
const built = [...plan.landmarks, ...plan.garages, ...plan.stands, ...plan.hotels];

describe("Beach-City: the beach and the resort", () => {
  it("has dunes, a busy beach, a resort and people", () => {
    expect(plan.dunes.length).toBeGreaterThan(150);
    expect(plan.chairs.length).toBeGreaterThan(80);
    expect(plan.parasols.length).toBeGreaterThan(60);
    expect(plan.people.length).toBeGreaterThan(120);
    expect(plan.hotels.length).toBeGreaterThan(60);
    expect(plan.garages.length).toBeGreaterThan(8);
    expect(plan.stands.length).toBeGreaterThan(20);
    expect(plan.boats.length).toBeGreaterThan(25);
  });

  it("the whole track lies on dry land, the straight right beside the beach", () => {
    for (let i = 0; i < t.count; i++)
      for (const side of [1, -1]) {
        const off = (t.hw[i] + t.ro[i]) * side;
        expect(landDistance(t.xs[i] + t.nx[i] * off, t.ys[i] + t.ny[i] * off), `sample ${i}`).toBeGreaterThan(PROMENADE);
      }
    expect(landDistance(t.xs[0], t.ys[0])).toBeLessThan(60);
  });

  it("nothing reaches over the barriers or into each other", () => {
    for (const b of built) for (const p of outline(b)) expect(corridorClearance(t, p.x, p.y)).toBeGreaterThan(BARRIER_SPACE - 0.5);
    for (let i = 0; i < built.length; i++) for (let j = 0; j < i; j++) expect(overlaps(built[i], built[j], -0.5), `${i} ${j}`).toBe(false);
    for (const p of [...plan.tufts, ...plan.shrubs, ...plan.chairs, ...plan.parasols, ...plan.people]) expect(corridorClearance(t, p.x, p.y)).toBeGreaterThan(1.7);
    for (const d of plan.dunes) expect(corridorClearance(t, d.x, d.y) - d.rx).toBeGreaterThan(BARRIER_SPACE - 0.01);
  });

  it("next to the road everything stays low, so it does not hide it from above", () => {
    for (const h of plan.hotels) {
      const room = Math.min(...outline(h).map((p) => corridorClearance(t, p.x, p.y)));
      if (room < 8) expect(h.h).toBeLessThanOrEqual(12);
    }
    for (const d of plan.dunes) if (corridorClearance(t, d.x, d.y) - d.rx < 4) expect(d.h).toBeLessThan(1.7);
  });

  it("chairs and parasols stand on the beach, boats float, everybody else stays dry", () => {
    for (const p of [...plan.chairs, ...plan.parasols]) {
      expect(landDistance(p.x, p.y)).toBeGreaterThan(5);
      expect(landDistance(p.x, p.y)).toBeLessThan(BEACH);
    }
    for (const b of plan.boats) expect(landDistance(b.x, b.y)).toBeLessThan(-10);
    for (const s of scenes) expect(landDistance(s.x, s.y)).toBeGreaterThan(0);
    expect(actors.some((a) => ambientAfloat("beachcity", a.kind))).toBe(true);
    for (const a of actors) {
      const afloat = ambientAfloat("beachcity", a.kind);
      if (afloat === undefined) continue;
      if (afloat) expect(landDistance(a.x, a.y) + a.r).toBeLessThan(0);
      else expect(landDistance(a.x, a.y) - a.r).toBeGreaterThan(0);
    }
  });

  it("grass on a dune stands on its slope", () => {
    const d = plan.dunes[0];
    expect(duneHeight(d, d.x, d.y)).toBeCloseTo(d.h);
    expect(duneHeight(d, d.x + d.rx * 1.01, d.y + d.rx * 1.01)).toBe(0);
    expect(plan.tufts.some((p) => p.z > 0.5)).toBe(true);
  });
});

describe("Beach-City: the banked corners", () => {
  it("are two, on the outside of their bend, and touch no other road", () => {
    const banks = bankProfile(t);
    expect(banks.map((b) => b.outside)).toEqual([-1, 1]);
    for (const { list, outside, reach } of banks) {
      expect(list.length).toBeGreaterThan(25);
      expect(Math.max(...reach)).toBeGreaterThan(3);
      list.forEach((i, k) => {
        const off = (t.hw[i] + t.ro[i] + BEHIND + reach[k]) * outside;
        expect(corridorClearance(t, t.xs[i] + t.nx[i] * off, t.ys[i] + t.ny[i] * off)).toBeGreaterThan(0.3);
      });
    }
  });

  it("nothing stands on them", () => {
    const things = [...built.flatMap((b) => outline(b)), ...plan.tufts, ...plan.shrubs];
    for (const c of bankCircles(t)) for (const p of things) expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeGreaterThan(c.r);
  });
});
