import { describe, expect, it } from "vitest";
import {
  angleDiff, applySnapshot, buildTrack, CARS, corridorClearance, createOnlineWorld, DT, NO_INPUT, NO_TUNING, propExtent, raceProgress, resetRacer,
  stepWorld, TICK_RATE, TRACKS, writeSnapshot, type Input, type Path, type World,
} from "../src";

const track = buildTrack(TRACKS.find((d) => d.id === "deutschlandring")!);
const [end] = track.deadEnds;
const wood = track.shortcuts[end.side];

const world = (carId = "flitzer", { cup = true, treasure = true } = {}) => {
  const w = createOnlineWorld(track, [{ name: "A", carId, color: 0, tuning: NO_TUNING, treasure }], 1, cup);
  w.phase = "racing";
  w.time = 0;
  return w;
};

/** Puts the car on sample `k` of the forest course (or of the alley), standing. */
function place(w: World, k: number, p: Path = wood): void {
  const r = w.racers[0];
  Object.assign(r.state, { x: p.xs[k], y: p.ys[k], vx: 0, vy: 0, heading: Math.atan2(p.ty[k], p.tx[k]) });
  if (p === wood) Object.assign(r, { nearest: wood.from + 5, shortcut: wood.index, lap: 1, nextGate: 1, gatesPassed: 1 });
}

const steerTo = (err: number): Input["steer"] => (err > 0.05 ? 1 : err < -0.05 ? -1 : 0);

/** Forwards to a point, never faster than `limit` (m/s). */
function towards(w: World, x: number, y: number, limit: number): Input {
  const s = w.racers[0].state;
  const speed = Math.hypot(s.vx, s.vy);
  return { ...NO_INPUT, steer: steerTo(angleDiff(Math.atan2(y - s.y, x - s.x), s.heading)), throttle: speed < limit, brake: speed > limit + 1 };
}

/** Backwards to a point, after coming to a halt: the nose swings the other way. */
function backTo(w: World, x: number, y: number): Input {
  const s = w.racers[0].state;
  if (s.vx * Math.cos(s.heading) + s.vy * Math.sin(s.heading) > 0.2) return { ...NO_INPUT, brake: true };
  return { ...NO_INPUT, brake: true, steer: steerTo(angleDiff(s.heading + Math.PI, Math.atan2(y - s.y, x - s.x))) };
}

/** Drives along the points until the last one is reached or `done` says so. False: it took too long. */
function follow(w: World, points: [number, number][], drive: (x: number, y: number) => Input, done = () => false, each = () => {}): boolean {
  let k = 0;
  for (let n = 0; n < 40 * TICK_RATE; n++) {
    const { x, y } = w.racers[0].state;
    while (k < points.length && Math.hypot(points[k][0] - x, points[k][1] - y) < (k === points.length - 1 ? 2 : 4)) k++;
    if (k === points.length || done()) return true;
    stepWorld(w, { 0: drive(...points[k]) }, DT);
    each();
  }
  return false;
}

const line = (p: Path, from: number, to: number, step = 2) => {
  const out: [number, number][] = [];
  for (let k = from; from < to ? k <= to : k >= to; k += from < to ? step : -step) out.push([p.xs[k], p.ys[k]]);
  return out;
};

const way = [...line(wood, end.sample - 40, end.sample - 4), ...line(end, 3, end.count - 1)];
const [tx, ty] = end.def.treasure;
/** On the road, a little beyond its middle as seen from the alley. */
const across: [number, number] = [end.xs[0] - end.tx[0] * 3, end.ys[0] - end.ty[0] * 3];

describe("the blind alley off the forest course", () => {
  it("only exists there, and nothing else about the track changes", () => {
    expect(TRACKS.filter((d) => d.deadEnds).map((d) => d.id)).toEqual(["deutschlandring"]);
    const { deadEnds: _, ...rest } = track.def;
    const before = buildTrack(rest);
    expect(track.bounds).toEqual(before.bounds);
    expect(track.gates).toEqual(before.gates);
    expect(track.shortcuts.length).toBe(before.shortcuts.length);
    const key = (p: { x: number; y: number }) => `${p.x}:${p.y}`;
    const now = new Set(track.props.map(key));
    const gone = before.props.filter((p) => !now.has(key(p)));
    expect(gone.length).toBeLessThan(30);
    for (const p of gone) expect(Math.hypot(p.x - 846, p.y - 396)).toBeLessThan(40);
  });

  it("is closed all round: no car gets through its barrier", () => {
    const w = world("rakete");
    const s = w.racers[0].state;
    for (let a = 0; a < 24; a++)
      for (const k of [6, 12, 18, end.count - 1]) {
        place(w, wood.count >> 1);
        place(w, k, end);
        s.heading = (a / 24) * Math.PI * 2;
        s.vx = Math.cos(s.heading) * 40;
        s.vy = Math.sin(s.heading) * 40;
        let worst = -Infinity;
        for (let n = 0; n < 1.5 * TICK_RATE; n++) {
          stepWorld(w, { 0: { ...NO_INPUT, throttle: true } }, DT);
          worst = Math.max(worst, corridorClearance(track, s.x, s.y));
        }
        expect(worst, `sample ${k}, direction ${a}`).toBeLessThan(0);
      }
  }, 30_000);

  it("is hidden by trees that stand clear of every barrier", () => {
    for (const s of end.def.screen) {
      const p = track.props.find((q) => q.x === s.x && q.y === s.y)!;
      expect(p.reachable).toBe(false);
      expect(corridorClearance(track, p.x, p.y) - propExtent(p.kind, p.scale), `${p.kind} ${p.x} ${p.y}`).toBeGreaterThan(1.2);
      for (const q of track.props) if (q !== p) expect(Math.hypot(q.x - p.x, q.y - p.y), `${q.kind} ${q.x} ${q.y}`).toBeGreaterThan(propExtent(q.kind, q.scale) + propExtent(p.kind, p.scale));
    }
  });

  it("every car gets in, to the treasure and out again; the race does not notice", () => {
    for (const { id } of CARS) {
      const w = world(id);
      const r = w.racers[0];
      place(w, end.sample - 44);
      // One tick to find out where it is.
      stepWorld(w, {}, DT);
      let found = 0;
      let warned = 0;
      let last = raceProgress(w, r);
      let jump = 0;
      let lost = 0;
      const each = () => {
        found += w.events.filter((e) => e.type === "treasure" && e.racer === 0).length;
        if (r.wrongWay) warned++;
        if (r.shortcut !== wood.index) lost++;
        jump = Math.max(jump, Math.abs(raceProgress(w, r) - last));
        last = raceProgress(w, r);
      };
      expect(follow(w, way, (x, y) => towards(w, x, y, 7), () => !r.treasure, each), `${id} in`).toBe(true);
      expect(Math.hypot(r.state.x - tx, r.state.y - ty), id).toBeLessThan(3);
      expect(follow(w, [...line(end, end.count - 6, 1), across], (x, y) => backTo(w, x, y), undefined, each), `${id} back`).toBe(true);
      expect(follow(w, line(wood, end.sample + 6, end.sample + 40), (x, y) => towards(w, x, y, 12), undefined, each), `${id} out`).toBe(true);
      expect({ id, found, warned, lost }).toEqual({ id, found: 1, warned: 0, lost: 0 });
      expect(jump, id).toBeLessThan(12);
    }
  }, 30_000);

  it("back on the track means back to where it branches off", () => {
    const w = world();
    place(w, end.sample);
    place(w, end.count - 3, end);
    stepWorld(w, {}, DT);
    const r = w.racers[0];
    resetRacer(w, r);
    expect([r.state.x, r.state.y]).toEqual([wood.xs[end.sample], wood.ys[end.sample]]);
    stepWorld(w, {}, DT);
    expect(r.shortcut).toBe(wood.index);
  });
});

describe("the treasure", () => {
  const drive = (w: World) => {
    place(w, end.sample);
    place(w, end.count - 1, end);
    let found = 0;
    for (let n = 0; n < 30; n++) {
      stepWorld(w, {}, DT);
      found += w.events.filter((e) => e.type === "treasure").length;
    }
    return found;
  };

  it("lies there once, in a grand prix, for those who have not found it", () => {
    expect(drive(world())).toBe(1);
    expect(drive(world("flitzer", { cup: false }))).toBe(0);
    expect(drive(world("flitzer", { treasure: false }))).toBe(0);
    // Nor on a track without a blind alley.
    const other = createOnlineWorld(buildTrack(TRACKS.find((d) => d.id === "monaco")!), [{ name: "A", carId: "flitzer", color: 0, tuning: NO_TUNING, treasure: true }], 1, true);
    expect(other.racers[0].treasure).toBe(false);
  });

  it("everybody finds their own", () => {
    const drivers = ["A", "B"].map((name) => ({ name, carId: "flitzer", color: 0, tuning: NO_TUNING, treasure: true }));
    const w = createOnlineWorld(track, drivers, 1, true);
    w.phase = "racing";
    expect(drive(w)).toBe(1);
    expect(w.racers.map((r) => r.treasure)).toEqual([false, true]);
  });

  it("only the server hands it out; the look-ahead hears of it with the next snapshot", () => {
    const [server, client] = [world(), world()];
    client.predicted = true;
    expect(drive(client)).toBe(0);
    expect(client.racers[0].treasure).toBe(true);
    applySnapshot(client, writeSnapshot(server));
    expect(client.racers[0].treasure).toBe(true);
    drive(server);
    applySnapshot(client, writeSnapshot(server));
    expect(client.racers[0].treasure).toBe(false);
  });
});

