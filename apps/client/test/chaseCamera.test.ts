import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { angleDiff, buildTrack, CARS, createWorld, DT, PROP_ROOFS, stepWorld, TRACKS } from "@mini-racer/sim";
import { findCeilings } from "../src/render/ceilings";
import { ChaseCamera, chaseHeading } from "../src/render/chaseCamera";
import { PropsView } from "../src/render/propsView";

const still = { x: 0, y: 0, heading: 0, vx: 0, vy: 0 };
/** Where a point on the ground plane ends up on screen (-1..1, y up). */
function onScreen(cam: ChaseCamera, x: number, y: number, h = 0.8): Vector3 {
  cam.camera.updateMatrixWorld(true);
  return new Vector3(x, h, -y).project(cam.camera);
}

describe("chase view: direction", () => {
  it("looks along the nose when standing, driving straight or reversing", () => {
    expect(chaseHeading(1, 0, 0)).toBeCloseTo(1);
    expect(chaseHeading(0, 30, 0)).toBeCloseTo(0);
    expect(Math.abs(chaseHeading(0, -8, 0.01))).toBeLessThan(0.01);
  });

  it("looks between nose and slide while drifting", () => {
    const a = chaseHeading(0, 20 * Math.cos(0.8), 20 * Math.sin(0.8));
    expect(a).toBeGreaterThan(0.2);
    expect(a).toBeLessThan(0.8);
  });

  it("never jumps while the car spins all the way round", () => {
    let last = chaseHeading(0, 25, 0);
    for (let h = 0; h < Math.PI * 4; h += 0.01) {
      const a = chaseHeading(h, 25, 0);
      expect(Math.abs(angleDiff(a, last))).toBeLessThan(0.05);
      last = a;
    }
  });
});

describe("chase view: movement", () => {
  it("starts right behind the car and keeps it in the lower half of the screen, on wide and upright screens", () => {
    for (const [w, h] of [[1440, 900], [375, 812], [812, 375], [2400, 1000]]) {
      const cam = new ChaseCamera();
      cam.resize(w, h);
      cam.update({ ...still, heading: 1.2 }, DT);
      const p = onScreen(cam, 0, 0);
      expect(p.x).toBeCloseTo(0, 5);
      expect(p.y).toBeLessThan(0);
      expect(p.y).toBeGreaterThan(-0.8);
      // 60 m of road ahead are in the picture.
      const far = onScreen(cam, Math.cos(1.2) * 60, Math.sin(1.2) * 60);
      expect(far.y).toBeGreaterThan(p.y);
      expect(far.y).toBeLessThan(0.9);
    }
  });

  it("cuts behind the car after a reset instead of swooping across the map", () => {
    const cam = new ChaseCamera();
    cam.update(still, DT);
    cam.update({ ...still, x: 80, y: 40, heading: 3 }, DT);
    expect(angleDiff(cam.heading, 3)).toBeCloseTo(0);
    expect(cam.camera.position.x).toBeGreaterThan(80);
  });

  it("does not cut at top speed, not even with a slow frame", () => {
    const cam = new ChaseCamera();
    cam.update({ ...still, vx: 60 }, DT);
    cam.update({ x: 6.5, y: 0, heading: 0.5, vx: 60, vy: 0 }, 0.1);
    expect(cam.heading).toBeLessThan(0.4);
  });

  it("swings round smoothly and equally at any frame rate", () => {
    const run = (fps: number) => {
      const cam = new ChaseCamera();
      cam.update(still, 1 / fps);
      for (let i = 0; i < fps * 0.5; i++) cam.update({ ...still, heading: 2 }, 1 / fps);
      return cam.heading;
    };
    expect(run(60)).toBeGreaterThan(0.5);
    expect(Math.abs(run(30) - run(120))).toBeLessThan(0.05);
  });

  it("stands still while paused", () => {
    const cam = new ChaseCamera();
    cam.update(still, DT);
    cam.bump(1);
    const before = cam.camera.position.clone();
    cam.update({ ...still, heading: 1 }, 0);
    expect(cam.camera.position.distanceTo(before)).toBeLessThan(1e-9);
  });

  it("does not shake when reduced motion is asked for", () => {
    const cam = new ChaseCamera();
    cam.calm = true;
    cam.update(still, DT);
    const y = cam.camera.position.y;
    cam.bump(1);
    for (let i = 0; i < 20; i++) {
      cam.update(still, DT);
      expect(cam.camera.position.y).toBeCloseTo(y, 6);
    }
  });
});

describe("chase view: on the tracks", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    const ceilings = findCeilings(t, new PropsView(t).group);

    it(`${def.name}: knows its roofs`, () => {
      const roofed = t.props.some((p) => PROP_ROOFS[p.kind] && p.reachable);
      expect(ceilings.length > 0).toBe(roofed || !!def.tunnels);
    });

    it(`${def.name}: a lap stays smooth, below the roofs and keeps the car in view`, () => {
      const world = createWorld({
        track: t,
        racers: CARS.slice(0, 4).map((car) => ({ name: car.name, isPlayer: false, car, color: 0, aiSkill: 0.9 })),
        totalLaps: 2,
        seed: 5,
        skipCountdown: true,
      });
      const cam = new ChaseCamera();
      cam.resize(1440, 900);
      cam.ceilings = ceilings;
      const me = world.racers[1];
      let yaw: number | null = null;
      let x = me.state.x;
      let y = me.state.y;
      for (let i = 0; i < 60 / DT; i++) {
        stepWorld(world, {}, DT);
        const s = me.state;
        const reset = Math.hypot(s.x - x, s.y - y) > 3;
        x = s.x;
        y = s.y;
        cam.update(s, DT);
        if (yaw !== null && !reset) expect(Math.abs(angleDiff(cam.heading, yaw)) / DT).toBeLessThan(2.7);
        yaw = cam.heading;
        const c = cam.camera.position;
        // Under a roof the lens stays clear of it.
        for (const r of ceilings) if (!reset && Math.hypot(r.x - c.x, r.y + c.z) < 2.5) expect(c.y).toBeLessThan(r.height - 0.3);
        const p = onScreen(cam, s.x, s.y);
        expect(Math.abs(p.x)).toBeLessThan(0.7);
        expect(p.y).toBeGreaterThan(-0.9);
        expect(p.y).toBeLessThan(0.3);
      }
    });
  }
});
