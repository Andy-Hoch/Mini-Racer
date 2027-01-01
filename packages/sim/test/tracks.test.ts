import { describe, expect, it } from "vitest";
import {
  buildTrack,
  CARS,
  carById,
  createWorld,
  DT,
  NO_INPUT,
  PROP_ROOFS,
  raceLaps,
  stepWorld,
  TRACKS,
  type Shortcut,
  type Track,
  type World,
} from "../src";

const WIDEST_CAR_RADIUS = 1.9;
// Pit lanes and detours are no shortcuts, see pit.test.ts and detour.test.ts.
const withShortcuts = TRACKS.filter((d) => d.shortcuts?.some((s) => !s.pit && !s.detour));
const realShortcuts = (t: Track) => t.shortcuts.filter((s) => !s.def.pit && !s.def.detour);

/** True if main sample i lies strictly inside the stretch a shortcut skips. */
function skipped(t: Track, sc: Shortcut, i: number): boolean {
  const d = (i - sc.from + t.count) % t.count;
  return d > 0 && d < sc.span;
}

describe("track character", () => {
  it("every track has its own width profile (not one width everywhere)", () => {
    for (const def of TRACKS) {
      const t = buildTrack(def);
      const hw = Array.from(t.hw);
      expect(Math.max(...hw) - Math.min(...hw), def.id).toBeGreaterThan(2.5);
    }
  });

  it("every track has something you drive under or around", () => {
    for (const def of TRACKS) {
      const t = buildTrack(def);
      const roof = t.props.some((p) => p.reachable && PROP_ROOFS[p.kind]);
      const island = t.props.some((p) => p.island);
      expect(roof || island || t.shortcuts.length > 0, def.id).toBe(true);
    }
  });

  it("roofs only collide at their legs: the space underneath is free", () => {
    for (const def of TRACKS) {
      const t = buildTrack(def);
      for (const p of t.props.filter((q) => PROP_ROOFS[q.kind])) {
        for (const c of p.colliders) {
          expect(Math.hypot(c.x - p.x, c.y - p.y) - c.r, `${def.id} ${p.kind}`).toBeGreaterThan(3.5);
        }
      }
    }
  });
});

describe("shortcuts", () => {
  for (const def of withShortcuts) {
    it(`${def.name}: shortcuts are shorter than what they skip, and wide enough for every car`, () => {
      const t = buildTrack(def);
      for (const sc of realShortcuts(t)) {
        expect(sc.length, sc.def.id).toBeLessThan(sc.span * t.spacing);
        expect(sc.length, sc.def.id).toBeGreaterThan(sc.span * t.spacing * 0.6);
        expect(2 * Math.min(...sc.hw), sc.def.id).toBeGreaterThan(2 * WIDEST_CAR_RADIUS + 1);
      }
    });

    it(`${def.name}: no checkpoint gate lies in a stretch a shortcut skips`, () => {
      const t = buildTrack(def);
      for (const sc of realShortcuts(t)) for (const g of t.gates) expect(skipped(t, sc, g.sample), `gate ${g.sample}`).toBe(false);
    });

    it(`${def.name}: driving through the shortcut counts the lap and keeps progress moving`, () => {
      const t = buildTrack(def);
      const world: World = createWorld({
        track: t,
        totalLaps: 3,
        skipCountdown: true,
        racers: [{ name: "P", isPlayer: true, car: carById("flitzer"), color: 0 }],
      });
      const r = world.racers[0];
      const sc = realShortcuts(t)[0];
      // Path for one lap: main road up to the fork, the side road, then main road to the start.
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= sc.from; i++) pts.push({ x: t.xs[i], y: t.ys[i] });
      for (let k = 0; k < sc.count; k++) pts.push({ x: sc.xs[k], y: sc.ys[k] });
      for (let i = sc.to; i < t.count; i++) pts.push({ x: t.xs[i], y: t.ys[i] });
      pts.push({ x: t.xs[1], y: t.ys[1] });
      // Start just before the line.
      r.nearest = t.count - 1;
      let lastNearest = r.nearest;
      let wentBack = 0;
      const mid = (k: number) => ({ x: (pts[k].x + pts[k + 1].x) / 2, y: (pts[k].y + pts[k + 1].y) / 2 });
      for (let k = 0; k < pts.length - 1; k++) {
        // Each tick moves the car from one midpoint to the next, so gate lines on samples are crossed cleanly.
        const a = k === 0 ? { x: t.xs[t.count - 1], y: t.ys[t.count - 1] } : mid(k - 1);
        const b = mid(k);
        r.state.x = a.x;
        r.state.y = a.y;
        r.state.heading = Math.atan2(b.y - a.y, b.x - a.x);
        // A bit faster, so that the speed cap and the air drag (a lot at this speed) can't leave it short of the line.
        r.state.vx = ((b.x - a.x) / DT) * 1.1;
        r.state.vy = ((b.y - a.y) / DT) * 1.1;
        stepWorld(world, { 0: NO_INPUT }, DT);
        const step = (r.nearest - lastNearest + t.count) % t.count;
        // A sample of jitter in tight corners is fine; a real jump back is not.
        if (step > t.count / 2 && step < t.count - 2) wentBack++;
        lastNearest = r.nearest;
      }
      // Crossed the line at the start (lap 1) and again after the lap through the side road (lap 2).
      expect(r.lap).toBe(2);
      expect(wentBack).toBe(0);
    });

    it(`${def.name}: good computer drivers take the shortcut now and then`, () => {
      const t = buildTrack(def);
      let onShortcut = 0;
      // In a race of a single lap everybody decides only once: now and then nobody takes it.
      for (let seed = 3; seed < 6 && !onShortcut; seed++) {
        const world = createWorld({
          track: t,
          totalLaps: Math.min(3, raceLaps(def)),
          seed,
          racers: CARS.map((c) => ({ name: c.name, isPlayer: false, car: c, color: 0, aiSkill: 0.9 })),
        });
        while (world.phase !== "done" && world.tick < 60 * 60 * 7) {
          stepWorld(world, {}, DT);
          for (const r of world.racers) if (r.shortcut >= 0 && !t.shortcuts[r.shortcut].def.pit) onShortcut++;
        }
        expect(world.racers.every((r) => r.finished)).toBe(true);
      }
      expect(onShortcut).toBeGreaterThan(0);
    }, 60_000);
  }
});
