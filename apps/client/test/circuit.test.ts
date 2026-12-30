import { describe, expect, it } from "vitest";
import { buildTrack, corridorClearance, createOnlineWorld, NO_TUNING, projectOnPath, TRACKS } from "@mini-racer/sim";
import { bankCircles } from "../src/render/bankLayout";
import { planCircuit } from "../src/render/circuitLayout";
import { BARRIER_SPACE, outline, overlaps } from "../src/render/plots";
import { decorPlan, inClearing } from "../src/render/themeDecor";
import { regions } from "../src/render/util";
import { kmLeft } from "../src/ui/format";

const build = (id: string) => {
  const t = buildTrack(TRACKS.find((d) => d.id === id)!);
  return { t, plan: planCircuit(t, decorPlan(t).clearings) };
};
const gp = build("eifelgp");
const loop = build("eifelschleife");
const forest = build("deutschlandring");
const saxon = build("karlmayring");
const kart = build("schumiring");

describe("around the race circuits", () => {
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

  for (const { t, plan } of [gp, loop, forest, saxon, kart]) {
    it(`${t.def.name}: nothing reaches over the barriers or into each other`, () => {
      const built = [...plan.garages, ...plan.stands, ...plan.trucks, ...plan.signs];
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

  it("the new circuits have garages, trucks, full grandstands and people on the meadows", () => {
    for (const { t, plan } of [forest, saxon]) {
      expect(plan.garages.length, t.def.id).toBeGreaterThan(15);
      expect(plan.trucks.length, t.def.id).toBeGreaterThan(5);
      expect(plan.stands.length, t.def.id).toBeGreaterThan(30);
      expect(plan.stands.length, t.def.id).toBeLessThan(90);
      expect(plan.fans.length, t.def.id).toBeGreaterThan(150);
    }
  });

  it("the kart track has a few small stands and parents along the fence, but no garages", () => {
    expect(kart.plan.garages.length).toBe(0);
    expect(kart.plan.stands.length).toBeGreaterThan(8);
    expect(kart.plan.stands.length).toBeLessThan(40);
    expect(kart.plan.fans.length).toBeGreaterThan(100);
  });

  it("garages stand behind the pit lane with their doors towards it, whichever side it is on", () => {
    for (const { t, plan } of [gp, forest, saxon]) {
      const pit = t.shortcuts.find((s) => s.def.pit)!;
      for (const g of plan.garages) {
        const q = projectOnPath(pit, g.x, g.y);
        // A garage's door is on the left of its direction.
        const door = -Math.sin(g.yaw) * (pit.xs[q.i] - g.x) + Math.cos(g.yaw) * (pit.ys[q.i] - g.y);
        expect(door, t.def.id).toBeGreaterThan(5);
        expect(projectOnPath(t, g.x, g.y).d, t.def.id).toBeGreaterThan(q.d);
        expect(q.lat > 0, t.def.id).toBe(t.def.id === "karlmayring");
      }
      for (const b of plan.trucks) expect(projectOnPath(pit, b.x, b.y).d, t.def.id).toBeGreaterThan(14);
    }
  });

  it("a sign shows the way to the old forest course, readable for those who come along", () => {
    expect(gp.plan.signs.length + loop.plan.signs.length + saxon.plan.signs.length).toBe(0);
    const [sign] = forest.plan.signs;
    const wood = forest.t.shortcuts.find((s) => s.def.detour)!;
    const q = projectOnPath(wood, sign.x, sign.y);
    expect(q.along).toBeLessThan(120);
    // The written side is on the right of its direction and looks back along the road.
    expect(Math.sin(sign.yaw) * wood.tx[q.i] - Math.cos(sign.yaw) * wood.ty[q.i]).toBeLessThan(-0.9);
  });

  it("nothing stands on the banked Karussell", () => {
    const bank = bankCircles(loop.t);
    expect(bank.length).toBeGreaterThan(5);
    for (const c of bank) for (const f of loop.plan.fans) expect(Math.hypot(f.x - c.x, f.y - c.y)).toBeGreaterThan(c.r);
  });

  it("only huge tracks are drawn region by region, and nothing gets lost", () => {
    const at = (p: { x: number; y: number }) => p;
    expect(regions(gp.t, gp.t.props, at)).toEqual([gp.t.props]);
    const split = regions(loop.t, loop.t.props, at);
    expect(split.length).toBeGreaterThan(20);
    expect(split.flat().length).toBe(loop.t.props.length);
    expect(regions(gp.t, [], at)).toEqual([]);
    // With its forest course the Deutschlandring is as large.
    expect(regions(forest.t, forest.t.props, at).flat().length).toBe(forest.t.props.length);
    expect(regions(forest.t, forest.t.props, at).length).toBeGreaterThan(8);
  });

  it("the display counts down the kilometres", () => {
    const w = createOnlineWorld(loop.t, [{ name: "A", carId: "flitzer", color: 0, tuning: NO_TUNING }], 1);
    const me = w.racers[0];
    expect(kmLeft(w, me)).toBe("Noch 6,9 km");
    Object.assign(me, { lap: 1, nextGate: 13, nearest: Math.floor(loop.t.count / 2) });
    expect(kmLeft(w, me)).toBe("Noch 3,4 km");
  });
});
