import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, createOnlineWorld, NO_TUNING, TRACKS } from "@mini-racer/sim";
import { bankCircles } from "../src/render/bankLayout";
import { planEifel } from "../src/render/eifelLayout";
import { BARRIER_SPACE, outline, overlaps } from "../src/render/plots";
import { decorPlan, inClearing } from "../src/render/themeDecor";
import { regions } from "../src/render/util";
import { kmLeft } from "../src/ui/format";

const build = (id: string) => {
  const t = buildTrack(TRACKS.find((d) => d.id === id)!);
  return { t, plan: planEifel(t, decorPlan(t).clearings) };
};
const gp = build("eifelgp");
const loop = build("eifelschleife");

describe("in the Eifel", () => {
  it("the Grand Prix circuit has garages, trucks and grandstands, but not more people than a phone can draw", () => {
    expect(gp.plan.garages.length).toBeGreaterThan(20);
    expect(gp.plan.trucks.length).toBeGreaterThan(8);
    expect(gp.plan.stands.length).toBeGreaterThan(35);
    expect(gp.plan.stands.length).toBeLessThan(90);
    expect(gp.plan.fans.length).toBeGreaterThan(100);
  });

  it("people stand all around the Eifel-Schleife", () => {
    expect(loop.plan.fans.length).toBeGreaterThan(400);
    expect(loop.plan.stands.length).toBeGreaterThan(8);
  });

  for (const { t, plan } of [gp, loop]) {
    it(`${t.def.name}: nothing reaches over the barriers or into each other`, () => {
      const built = [...plan.garages, ...plan.stands, ...plan.trucks];
      for (const b of built) for (const p of outline(b)) expect(corridorClearance(t, p.x, p.y)).toBeGreaterThan(BARRIER_SPACE - 0.5);
      for (let i = 0; i < built.length; i++) for (let j = 0; j < i; j++) expect(overlaps(built[i], built[j], -0.5), `${i} ${j}`).toBe(false);
      for (const f of plan.fans) expect(corridorClearance(t, f.x, f.y)).toBeGreaterThan(1.6);
    });

    it(`${t.def.name}: trees make way for what is built, and there are plenty left`, () => {
      const trees = t.props.filter((p) => !p.reachable && !inClearing(t, p.x, p.y, 1));
      expect(trees.length).toBeGreaterThan(300);
      for (const b of [...plan.garages, ...plan.stands]) for (const p of trees) expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeGreaterThan(3);
    });
  }

  it("nothing stands on the banked Karussell", () => {
    const bank = bankCircles(loop.t);
    expect(bank.length).toBeGreaterThan(5);
    for (const c of bank) for (const f of loop.plan.fans) expect(Math.hypot(f.x - c.x, f.y - c.y)).toBeGreaterThan(c.r);
  });

  it("only the huge track is drawn region by region, and nothing gets lost", () => {
    const at = (p: { x: number; y: number }) => p;
    expect(regions(gp.t, gp.t.props, at)).toEqual([gp.t.props]);
    const split = regions(loop.t, loop.t.props, at);
    expect(split.length).toBeGreaterThan(20);
    expect(split.flat().length).toBe(loop.t.props.length);
    expect(regions(gp.t, [], at)).toEqual([]);
  });

  it("the display counts down the kilometres", () => {
    const w = createOnlineWorld(loop.t, [{ name: "A", carId: "flitzer", color: 0, tuning: NO_TUNING }], 1);
    const me = w.racers[0];
    expect(kmLeft(w, me)).toBe("Noch 6,9 km");
    Object.assign(me, { lap: 1, nextGate: 13, nearest: Math.floor(loop.t.count / 2) });
    expect(kmLeft(w, me)).toBe("Noch 3,4 km");
  });
});
