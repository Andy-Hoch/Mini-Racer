import { describe, expect, it } from "vitest";
import {
  dynCircles,
  boxCircleContact,
  buildTrack,
  carBody,

  CARS,
  collideCarProp,
  createWorld,
  DT,
  dhypot,
  lateralOffset,
  nearestSample,
  NO_INPUT,
  PROP_DYNAMICS,
  stepWorld,
  TRACKS,
  type DynProp,
  type World,
} from "../src";

const kinderzimmer = buildTrack(TRACKS.find((t) => t.id === "kinderzimmer")!);

function world(trackId = "kinderzimmer", racers = 1): World {
  const track = trackId === "kinderzimmer" ? kinderzimmer : buildTrack(TRACKS.find((t) => t.id === trackId)!);
  return createWorld({
    track,
    racers: CARS.slice(0, racers).map((car, i) => ({ name: car.name, isPlayer: i === 0, car, color: 0 })),
    totalLaps: 3,
    skipCountdown: true,
  });
}

/** Gives a loose object a shove and lets the world run. Returns how far it went. */
function shove(w: World, d: DynProp, speed: number, seconds: number): number {
  const x0 = d.x;
  const y0 = d.y;
  const i = nearestSample(w.track, d.x, d.y);
  d.vx = w.track.tx[i] * speed;
  d.vy = w.track.ty[i] * speed;
  d.asleep = false;
  // Park the car far away so it does not interfere.
  w.racers[0].state.x = 1e4;
  for (let k = 0; k < seconds * 60; k++) stepWorld(w, {}, DT);
  return Math.hypot(d.x - x0, d.y - y0);
}

describe("loose objects", () => {
  it("every track has some", () => {
    for (const def of TRACKS) {
      const t = buildTrack(def);
      expect(t.props.filter((p) => p.dynamic).length, def.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("a marble rolls much further than a block after the same shove, and both come to rest", () => {
    const w = world();
    const marble = w.props.find((d) => d.kind === "marble")!;
    const block = w.props.find((d) => d.kind === "block")!;
    const dm = shove(w, marble, 12, 6);
    const w2 = world();
    const db = shove(w2, w2.props.find((d) => d.index === block.index)!, 12, 6);
    expect(dm).toBeGreaterThan(db * 2);
    expect(marble.asleep).toBe(true);
  });

  it("loose objects stay inside the barriers, however hard they are hit", () => {
    const w = world();
    for (const d of w.props) {
      const i = nearestSample(w.track, d.x, d.y);
      d.vx = -w.track.ny[i] * 30;
      d.vy = w.track.nx[i] * 30;
      d.asleep = false;
    }
    w.racers[0].state.x = 1e4;
    for (let k = 0; k < 8 * 60; k++) stepWorld(w, {}, DT);
    for (const d of w.props) {
      const i = nearestSample(w.track, d.x, d.y);
      const lat = Math.abs(lateralOffset(w.track, i, d.x, d.y));
      expect(lat, `${d.kind}`).toBeLessThan(w.track.hw[i] + w.track.ro[i] + 0.5);
    }
  });

  it("a car pushes a block away and keeps most of its own speed against a marble", () => {
    const w = world();
    const block = w.props.find((d) => d.kind === "block")!;
    const car = carBody(block.x - 4, block.y, 0, { halfL: 1.95, halfW: 0.95, offX: 0 }, 1.2);
    car.vx = 15;
    for (let k = 0; k < 30; k++) {
      car.x += car.vx * DT;
      collideCarProp(car, block);
    }
    expect(Math.hypot(block.vx, block.vy)).toBeGreaterThan(5);
    const marble = w.props.find((d) => d.kind === "marble")!;
    const car2 = carBody(marble.x - 3, marble.y, 0, { halfL: 1.95, halfW: 0.95, offX: 0 }, 1.2);
    car2.vx = 15;
    for (let k = 0; k < 30; k++) {
      car2.x += car2.vx * DT;
      collideCarProp(car2, marble);
    }
    expect(car2.vx).toBeGreaterThan(12);
    expect(Math.hypot(marble.vx, marble.vy)).toBeGreaterThan(15);
  });

  it("a hard hit knocks things over that can fall, a soft one does not", () => {
    const w = world("weihnachten");
    const nut = w.props.find((d) => d.kind === "nutcracker")!;
    expect(PROP_DYNAMICS.nutcracker?.tipSpeed).toBeDefined();
    const soft = carBody(nut.x - 3, nut.y, 0, { halfL: 1.95, halfW: 0.95, offX: 0 }, 1.2);
    soft.vx = 3;
    for (let k = 0; k < 40; k++) {
      soft.x += soft.vx * DT;
      collideCarProp(soft, nut);
    }
    expect(nut.tipped).toBe(false);
    const hard = carBody(nut.x - 3.5, nut.y, 0, { halfL: 1.95, halfW: 0.95, offX: 0 }, 1.2);
    hard.vx = 20;
    for (let k = 0; k < 20; k++) {
      hard.x += hard.vx * DT;
      collideCarProp(hard, nut);
    }
    expect(nut.tipped).toBe(true);
    // It falls the way it was pushed (+x).
    expect(Math.cos(nut.tipDir)).toBeGreaterThan(0.5);
  });

  it("is deterministic: the same race twice puts every object in the same place", () => {
    const run = () => {
      const w = world("kinderzimmer", 6);
      for (let k = 0; k < 20 * 60; k++) stepWorld(w, { 0: { ...NO_INPUT, throttle: true } }, DT);
      return w.props.map((d) => [d.x, d.y, d.yaw]);
    };
    expect(run()).toEqual(run());
  });

  it("a new race starts with everything back in place", () => {
    const w = world();
    const marble = w.props.find((d) => d.kind === "marble")!;
    const home = { x: marble.x, y: marble.y };
    shove(w, marble, 15, 2);
    expect(Math.hypot(marble.x - home.x, marble.y - home.y)).toBeGreaterThan(1);
    const fresh = world();
    const again = fresh.props.find((d) => d.index === marble.index)!;
    expect(again.x).toBe(home.x);
    expect(again.y).toBe(home.y);
  });

  it("computer drivers still finish a race with things flying around", () => {
    const track = kinderzimmer;
    const w = createWorld({
      track,
      racers: CARS.map((car) => ({ name: car.name, isPlayer: false, car, color: 0, aiSkill: 0.8 })),
      totalLaps: 2,
      skipCountdown: true,
    });
    for (let k = 0; k < 240 * 60 && w.phase !== "done"; k++) stepWorld(w, {}, DT);
    expect(w.racers.every((r) => r.finished)).toBe(true);
    expect(w.props.some((d) => d.x !== track.props[d.index].x)).toBe(true);
  });

});

describe("the hens on the farm", () => {
  const farm = buildTrack(TRACKS.find((t) => t.id === "bauernhof")!);
  const farmRace = (seed: number) => {
    const w = createWorld({ track: farm, racers: [{ name: "P", isPlayer: true, car: CARS[0], color: 0 }], totalLaps: 3, seed, skipCountdown: true });
    w.racers[0].state.x = 1e4;
    return { w, hens: w.props.filter((d) => d.kind === "hen") };
  };
  const along = (d: DynProp) => {
    const home = farm.props[d.index];
    const gap = Math.abs(nearestSample(farm, d.x, d.y) - nearestSample(farm, home.x, home.y));
    return Math.min(gap, farm.count - gap) * farm.spacing;
  };

  it("walk at all sorts of speeds, stop now and then and stay around their place", () => {
    for (const seed of [1, 2, 3]) {
      const { w, hens } = farmRace(seed);
      expect(hens.length).toBe(4);
      const seen = hens.map(() => ({ still: 0, slow: 0, fast: 0 }));
      let [top, far, room] = [0, 0, Infinity];
      for (let k = 0; k < 120 * 60; k++) {
        stepWorld(w, {}, DT);
        hens.forEach((d, n) => {
          const v = dhypot(d.vx, d.vy);
          if (v < 0.1) seen[n].still++;
          else if (v < 2) seen[n].slow++;
          else if (v > 3.5) seen[n].fast++;
          top = Math.max(top, v);
          if (k % 6) return;
          far = Math.max(far, along(d));
          const i = nearestSample(farm, d.x, d.y);
          room = Math.min(room, farm.hw[i] + farm.ro[i] - Math.abs(lateralOffset(farm, i, d.x, d.y)) - d.radius);
        });
      }
      expect(top).toBeLessThan(5.5);
      expect(far).toBeLessThan(30);
      expect(room).toBeGreaterThan(0);
      for (const s of seen) for (const n of Object.values(s)) expect(n).toBeGreaterThan(120);
    }
  });

  it("go by the seed of the race: the same again, or other ways", () => {
    const after = (seed: number) => {
      const { w, hens } = farmRace(seed);
      for (let k = 0; k < 20 * 60; k++) stepWorld(w, {}, DT);
      return hens.map((d) => [d.x, d.y, d.yaw]);
    };
    expect(after(7)).toEqual(after(7));
    expect(after(7)).not.toEqual(after(8));
  });

  it("slide off when hit, and walk back to their place", () => {
    const { w, hens } = farmRace(4);
    for (const d of hens) {
      const i = nearestSample(farm, d.x, d.y);
      const far = (i + 40) % farm.count;
      // Far down the road, still flying.
      Object.assign(d, { x: farm.xs[far], y: farm.ys[far], vx: farm.tx[far] * 20, vy: farm.ty[far] * 20, asleep: false });
    }
    stepWorld(w, {}, DT);
    for (const d of hens) expect(dhypot(d.vx, d.vy)).toBeGreaterThan(19);
    for (let k = 0; k < 120 * 60; k++) stepWorld(w, {}, DT);
    for (const d of hens) expect(along(d)).toBeLessThan(30);
  });

  it("keep walking when they were knocked into the maze", () => {
    const { w, hens } = farmRace(4);
    const maze = farm.shortcuts.find((s) => s.def.id === "maislabyrinth")!;
    const m = Math.floor(maze.count / 2);
    const d = hens[0];
    Object.assign(d, { x: maze.xs[m], y: maze.ys[m], asleep: false });
    for (let k = 0; k < 20 * 60; k++) stepWorld(w, {}, DT);
    expect(Number.isFinite(d.x + d.y + d.yaw)).toBe(true);
    expect(dhypot(d.x - maze.xs[m], d.y - maze.ys[m])).toBeGreaterThan(0.5);
  });
});

describe("a sturdy thing pressed against the barrier", () => {
  it("stops the car instead of letting it through", () => {
    const w = world();
    const t = w.track;
    const bricks = w.props.filter((d) => d.kind === "lego" && !t.props[d.index].island);
    expect(bricks.length).toBeGreaterThan(2);
    for (const d of bricks) {
      const home = { x: d.x, y: d.y, yaw: d.yaw };
      const i = nearestSample(t, d.x, d.y);
      const side = (d.x - t.xs[i]) * t.nx[i] + (d.y - t.ys[i]) * t.ny[i] > 0 ? 1 : -1;
      // Straight at it from the road, and at a slant.
      for (const slant of [0, 0.5, -0.5]) {
        Object.assign(d, home, { vx: 0, vy: 0, spin: 0, asleep: true });
        const a = Math.atan2(t.ny[i] * side, t.nx[i] * side) + slant;
        const c = w.racers[0].state;
        Object.assign(c, { x: d.x - Math.cos(a) * 7, y: d.y - Math.sin(a) * 7, heading: a, vx: Math.cos(a) * 35, vy: Math.sin(a) * 35, spin: 0 });
        for (let k = 0; k < 60; k++) {
          stepWorld(w, { 0: { ...NO_INPUT, throttle: true } }, DT);
          for (const q of dynCircles(d)) expect(boxCircleContact(c, q.x, q.y, q.r)?.pen ?? 0).toBeLessThan(0.45);
        }
      }
    }
  });
});
