import { describe, expect, it } from "vitest";
import {
  buildTrack,
  carBody,
  carById,
  carParams,
  collideCircle,
  NO_INPUT,
  roundCorners,
  slipSpeed,
  stepCar,
  SURFACES,
  TRACKS,
  zoneAt,
  type CarState,
} from "../src";

const kitchen = TRACKS.find((t) => t.id === "kueche")!;
const desk = TRACKS.find((t) => t.id === "schreibtisch")!;

describe("surfaces and zones", () => {
  it("finds the milk puddle and nothing next to it", () => {
    const t = buildTrack(kitchen);
    expect(zoneAt(t, -78, 26)?.surface).toBe("slick");
    expect(zoneAt(t, -78, 26)?.look).toBe("milk");
    expect(zoneAt(t, 0, -50)).toBeNull();
  });

  it("keeps much more sideways slide on a slick surface", () => {
    const p = carParams(carById("flitzer"));
    const onRoad: CarState = { ...carBody(0, 0, 0, { halfL: 1.95, halfW: 0.95, offX: 0 }, 1), vy: 20 };
    const onMilk: CarState = { ...onRoad };
    for (let i = 0; i < 40; i++) {
      stepCar(onRoad, NO_INPUT, p, SURFACES.road, 1 / 60);
      stepCar(onMilk, NO_INPUT, p, SURFACES.slick, 1 / 60);
    }
    expect(Math.abs(slipSpeed(onMilk))).toBeGreaterThan(Math.abs(slipSpeed(onRoad)) * 1.5);
  });
});

describe("rotated props", () => {
  it("a pencil collides along its whole length, following its yaw", () => {
    const t = buildTrack(desk);
    const pencil = t.props.find((p) => p.kind === "pencil" && Math.abs(p.yaw - 1.45) < 0.01)!;
    expect(pencil.colliders.length).toBeGreaterThan(5);
    // A point 3.5 units along the pencil's axis must be covered.
    const x = pencil.x + Math.cos(pencil.yaw) * 3.5;
    const y = pencil.y + Math.sin(pencil.yaw) * 3.5;
    const car: CarState = carBody(x, y, 0, { halfL: 1, halfW: 1, offX: 0 }, 1);
    let pushed = 0;
    for (const c of pencil.colliders) pushed += collideCircle(car, c) >= 0 && Math.hypot(car.x - x, car.y - y) > 0 ? 1 : 0;
    expect(Math.hypot(car.x - x, car.y - y)).toBeGreaterThan(0.5);
    // ...but a point 3.5 units sideways is free.
    const sx = pencil.x - Math.sin(pencil.yaw) * 3.5;
    const sy = pencil.y + Math.cos(pencil.yaw) * 3.5;
    const free = pencil.colliders.every((c) => Math.hypot(c.x - sx, c.y - sy) > c.r + 1);
    expect(free).toBe(true);
    expect(pushed).toBeGreaterThan(0);
  });

  it("flat decoration has no colliders", () => {
    const t = buildTrack(desk);
    const clips = t.props.filter((p) => p.kind === "paperclip");
    expect(clips.length).toBeGreaterThan(0);
    expect(clips.every((p) => !p.solid && p.colliders.length === 0)).toBe(true);
  });
});

describe("roundCorners", () => {
  it("rounds a square into arcs of the given radius", () => {
    const pts = roundCorners(
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      20,
    );
    // Every point stays inside the square and the corner itself is cut off.
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(-1e-9);
      expect(x).toBeLessThanOrEqual(100 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(-1e-9);
      expect(y).toBeLessThanOrEqual(100 + 1e-9);
    }
    const nearCorner = Math.min(...pts.map(([x, y]) => Math.hypot(100 - x, y)));
    expect(nearCorner).toBeGreaterThan(5);
  });
});
