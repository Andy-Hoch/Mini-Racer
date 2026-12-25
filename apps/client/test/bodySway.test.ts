import { afterEach, describe, expect, it } from "vitest";
import { Mesh, Vector3 } from "three";
import { buildTrack, CARS, createWorld, DT, NO_TUNING, stepWorld, TRACKS, type CarState, type World } from "@mini-racer/sim";
import { BodySway, swayMode, swayTuning } from "../src/render/bodySway";
import { buildCarModel } from "../src/render/carModel";
import { CarView } from "../src/render/carView";

const DEG = 180 / Math.PI;
const LIMIT = swayTuning.limit + 1e-6;
/** Driving straight ahead along +x. */
const driving = (speed: number) => ({ x: 0, y: 0, heading: 0, vx: speed, vy: 0 }) as CarState;

/** Angles in degrees, one per frame. */
function drive(sway: BodySway, steer: (t: number) => number, seconds: number, dt = 1 / 60, speed = 30): number[] {
  const out: number[] = [];
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    sway.update(driving(speed), steer(i * dt), dt);
    out.push(sway.angle * DEG);
  }
  return out;
}

afterEach(() => {
  swayMode.calm = false;
});

describe("body sway", () => {
  it("tips out of the corner: right when turning left, and the other way round", () => {
    expect(drive(new BodySway(), () => 1, 3).at(-1)).toBeCloseTo(swayTuning.lean, 0);
    expect(drive(new BodySway(), () => -1, 3).at(-1)).toBeCloseTo(-swayTuning.lean, 0);
  });

  it("tips the roof to the car's right for a positive angle", () => {
    const { group, body } = buildCarModel("hatch", 0, NO_TUNING, "race");
    body.rotation.x = 0.2;
    group.updateMatrixWorld(true);
    // Nose along +x, sim y points to -z: the right-hand side is +z.
    expect(new Vector3(0, 1, 0).applyMatrix4(body.matrixWorld).z).toBeGreaterThan(0);
  });

  it("stays level at a standstill and on a straight", () => {
    expect(drive(new BodySway(), () => 1, 1, 1 / 60, 0).at(-1)).toBeCloseTo(0);
    expect(drive(new BodySway(), () => 0, 1).at(-1)).toBeCloseTo(0);
  });

  it("swings past the middle when the steering is released, then settles", () => {
    const angles = drive(new BodySway(), (t) => (t < 1.5 ? 1 : 0), 5);
    const after = angles.slice(90);
    expect(Math.min(...after)).toBeLessThan(-2);
    expect(Math.max(...after.slice(-30).map(Math.abs))).toBeLessThan(0.1);
  });

  it("still bounces visibly while the car slides on after a corner", () => {
    const [car] = CARS;
    const world = createWorld({
      track: buildTrack(TRACKS.find((t) => t.id === "beachcity")!),
      racers: [{ name: car.name, isPlayer: true, car, color: 0 }],
      totalLaps: 1,
      seed: 5,
      skipCountdown: true,
    });
    const sway = new BodySway();
    const angles: number[] = [];
    for (let t = 0; t < 3; t += DT) {
      const steer = t > 1.5 && t < 2 ? 1 : 0;
      stepWorld(world, { 0: { throttle: true, brake: false, steer, item: false } }, DT);
      const me = world.racers[0];
      sway.update(me.state, me.input.steer, DT);
      if (t > 2) angles.push(sway.angle * DEG);
    }
    expect(Math.max(...angles)).toBeGreaterThan(10);
    // Down past the middle, then up again.
    const low = Math.min(...angles.slice(0, 40));
    expect(low).toBeLessThan(-2);
    expect(Math.max(...angles.slice(angles.indexOf(low)))).toBeGreaterThan(low + 3);
  });

  it("never tips past the limit, even when flung from side to side", () => {
    const angles = drive(new BodySway(), (t) => (Math.floor(t * 3) % 2 ? 1 : -1), 10);
    expect(Math.max(...angles.map(Math.abs))).toBeLessThanOrEqual(LIMIT);
  });

  it("does not twitch when the steering is only tapped left and right", () => {
    const angles = drive(new BodySway(), (t) => (Math.round(t * 60) % 6 < 3 ? 1 : -1), 4);
    expect(Math.max(...angles.slice(120).map(Math.abs))).toBeLessThan(1);
  });

  it("looks the same at 30, 60 and 120 frames per second, and freezes while paused", () => {
    const at = (fps: number) => drive(new BodySway(), (t) => (t < 0.999 ? 1 : 0), 1.5, 1 / fps).at(-1)!;
    expect(at(30)).toBeCloseTo(at(60), 5);
    expect(at(120)).toBeCloseTo(at(60), 5);

    const sway = new BodySway();
    drive(sway, () => 1, 0.2);
    const before = sway.angle;
    sway.update(driving(30), -1, 0);
    expect(sway.angle).toBe(before);
  });

  it("leans half as far and does not bounce when less motion is wanted", () => {
    swayMode.calm = true;
    const angles = drive(new BodySway(), (t) => (t < 2 ? 1 : 0), 5);
    expect(Math.max(...angles)).toBeLessThan(swayTuning.lean / 2 + 0.1);
    expect(Math.min(...angles)).toBeGreaterThan(-0.1);
  });

  it("keeps every car out of the ground", () => {
    const v = new Vector3();
    for (const car of CARS) {
      // The rocket already dips in a little when level; tipping must not make that worse.
      for (const level of [0, 1, 2, 3, 4, 5]) {
        const m = buildCarModel(car.shape, 0, { engine: level, gearbox: level, tires: level }, "race");
        const lowest = (deg: number) => {
          m.body.rotation.x = deg / DEG;
          m.group.updateMatrixWorld(true);
          let min = Infinity;
          m.body.traverse((o) => {
            const mesh = o as Mesh;
            if (!mesh.isMesh) return;
            const p = mesh.geometry.getAttribute("position");
            for (let i = 0; i < p.count; i++) min = Math.min(min, v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).y);
          });
          return min;
        };
        const level0 = Math.min(0, lowest(0));
        for (const side of [-1, 1]) expect(lowest(side * swayTuning.limit), `${car.id} ${level}`).toBeGreaterThan(level0 - 0.01);
      }
    }
  });

  it("leaves the race itself alone", () => {
    const race = (): World =>
      createWorld({
        track: buildTrack(TRACKS.find((t) => t.id === "monaco")!),
        racers: CARS.map((car) => ({ name: car.name, isPlayer: false, car, color: 0, aiSkill: 0.9 })),
        totalLaps: 1,
        seed: 5,
        skipCountdown: true,
      });
    const plain = race();
    const shown = race();
    const views = shown.racers.map((r) => new CarView(r.car.shape, 0, r.tuning));
    let tipped = 0;
    for (let t = 0; t < 30; t += DT) {
      stepWorld(plain, {}, DT);
      stepWorld(shown, {}, DT);
      shown.racers.forEach((r, i) => views[i].update(r, 0.5, DT));
      tipped = Math.max(tipped, ...views.map((v) => Math.abs(v.group.children.at(-1)!.rotation.x) * DEG));
    }
    expect(tipped).toBeGreaterThan(10);
    expect(shown.racers.map((r) => r.state)).toEqual(plain.racers.map((r) => r.state));
  });
});
