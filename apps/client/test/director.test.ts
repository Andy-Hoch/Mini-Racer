import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { encodeFrame, type RaceStart } from "@mini-racer/protocol";
import { buildTrack, carById, carOn, CARS, createWorld, DT, NO_TUNING, raceLaps, stepWorld, TICK_RATE, TRACKS, writeSnapshot, type Racer, type Track, type World } from "@mini-racer/sim";
import { WatchRace, type Highlight } from "../src/net/watchRace";
import { findCeilings } from "../src/render/ceilings";
import { PropsView } from "../src/render/propsView";
import { Director, MIN_SHOT, type Shot } from "../src/tv/director";
import { TvShow } from "../src/tv/show";
import { caption } from "../src/tv/tvHud";

const tracks = new Map<string, Track>();
const trackOf = (id: string) => tracks.get(id) ?? tracks.set(id, buildTrack(TRACKS.find((t) => t.id === id)!)).get(id)!;

/** Computer drivers race on a "server"; a TV watches through snapshots. */
function broadcast(trackId: string, cars: number, laps = Math.min(2, raceLaps(trackOf(trackId).def)), seed = 5) {
  const track = trackOf(trackId);
  const drivers = CARS.slice(0, cars).map((c) => carById(carOn(track.def, c.id)));
  const server = createWorld({
    track,
    racers: drivers.map((car, i) => ({ name: `Fahrer ${i}`, isPlayer: false, car, color: 0, aiSkill: 0.7 + (i % 3) * 0.12 })),
    totalLaps: laps,
    seed,
  });
  const start: RaceStart = { id: "x", trackId, seed, you: -1, entrants: drivers.map((c, i) => ({ userId: i, name: `Fahrer ${i}`, carId: c.id, color: 0, tuning: NO_TUNING })) };
  const race = new WatchRace(start, track);
  race.world.totalLaps = laps;
  const show = new TvShow(race);
  const step = () => {
    const ended = server.racers.every((r) => r.finished);
    if (!ended) {
      stepWorld(server, {}, DT);
      if (server.tick % 3 === 0 || server.racers.every((r) => r.finished)) race.receive(encodeFrame(0, writeSnapshot(server)));
    } else race.over = true;
    show.tick();
  };
  return { server, race, show, step };
}

/** A made-up moment of a race: cars somewhere on the track, everything else quiet. */
class Scene {
  world: World;
  director = new Director();
  constructor(n: number) {
    const cars = CARS.slice(0, n);
    this.world = createWorld({ track: trackOf("waldpark"), racers: cars.map((car, i) => ({ name: `F${i}`, isPlayer: true, car, color: 0 })), totalLaps: 4, seed: 1, skipCountdown: true });
  }
  /** Puts car `i` so many metres into lap `lap`. */
  put(i: number, lap: number, metres: number, speed = 25): void {
    const { track: t } = this.world;
    const r: Racer = this.world.racers[i];
    const k = t.s.findIndex((s) => s >= metres);
    Object.assign(r, { nearest: k, lap, nextGate: 1 });
    Object.assign(r.state, { x: t.xs[k], y: t.ys[k], vx: t.tx[k] * speed, vy: t.ty[k] * speed });
    if (metres > t.length / 2) r.nextGate = 0;
  }
  run(seconds: number, highlights: Highlight[] = []): Shot {
    for (let k = 0; k < seconds * TICK_RATE; k++) this.director.update(this.world, k ? [] : highlights, DT);
    return this.director.shot;
  }
}

describe("director: what is worth showing", () => {
  it("prefers a close duel to a lonely leader, and says what it is about", () => {
    const s = new Scene(4);
    s.put(0, 2, 300);
    s.put(1, 2, 200);
    s.put(2, 2, 192);
    s.put(3, 2, 40);
    const shot = s.run(6);
    expect(shot.kind).toBe("duel");
    expect(shot.cars).toEqual([2, 1]);
    expect(caption(shot, s.world, s.director)).toMatchObject({ title: "Duell um Platz 2" });
  });

  it("the fight for the lead beats the same fight further down", () => {
    const s = new Scene(4);
    s.put(0, 2, 300);
    s.put(1, 2, 292);
    s.put(2, 2, 100);
    s.put(3, 2, 92);
    expect(s.run(6).cars).toEqual([1, 0]);
  });

  it("shows parked cars last, even side by side", () => {
    const s = new Scene(3);
    s.put(0, 2, 300);
    s.put(1, 1, 50, 0);
    s.put(2, 1, 48, 0);
    for (let k = 0; k < 6; k++) expect(s.run(5).cars).toEqual([0]);
  });

  it("leaves even the closest duel for a car that has been off air for long, but not in a hurry", () => {
    const s = new Scene(3);
    s.put(0, 2, 300);
    s.put(1, 2, 299);
    s.put(2, 2, 40);
    let shown = Infinity;
    let away = 0;
    let last = { ...s.run(0) };
    for (let k = 0; k < 120 * TICK_RATE; k++) {
      const shot = s.run(DT);
      if (shot.cars.length <= 3 && shot.cars.includes(2)) shown = Math.min(shown, k * DT);
      if (shot.id !== last.id && last.kind !== "grid") expect(last.age).toBeGreaterThanOrEqual(MIN_SHOT - 0.05);
      if (shot.kind === "solo") away += DT;
      last = { ...shot };
    }
    expect(shown).toBeGreaterThan(30);
    expect(shown).toBeLessThan(60);
    // The duel remains the main thing.
    expect(away).toBeLessThan(30);
  });

  it("of two duels it also shows the one further down", () => {
    const s = new Scene(4);
    s.put(0, 2, 300);
    s.put(1, 2, 299);
    s.put(2, 2, 100);
    s.put(3, 2, 85);
    const seen = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const { kind, cars } = s.run(1);
      seen.add(`${kind} ${cars}`);
    }
    expect([...seen]).toContain("duel 1,0");
    expect([...seen]).toContain("duel 3,2");
  });

  it("goes to the finish line before the leader gets there, whatever else is on", () => {
    const s = new Scene(4);
    const { length } = s.world.track;
    s.put(0, 4, length - 85);
    s.put(1, 3, 200);
    s.put(2, 3, 194);
    s.put(3, 3, 40);
    expect(s.run(1)).toMatchObject({ kind: "finish", cars: [0] });
  });

  it("an overtake turns the duel round and is announced", () => {
    const s = new Scene(2);
    s.put(0, 2, 200);
    s.put(1, 2, 192);
    expect(s.run(6).cars).toEqual([1, 0]);
    s.put(1, 2, 204);
    s.world.racers[1].place = 1;
    s.world.racers[0].place = 2;
    const shot = s.run(0.2, [{ type: "pass", racer: 1, other: 0 }]);
    expect(shot).toMatchObject({ kind: "duel", cars: [0, 1], why: "pass", angle: "air" });
    expect(caption(shot, s.world, s.director)).toEqual({ title: "Überholt!", text: "F1 ist an F0 vorbei" });
  });
});

describe("whole races on TV", () => {
  const cases = TRACKS.flatMap((t, i) => [[t.id, 6] as const, [t.id, 2 + (i % 4)] as const]);
  it.each(cases)("%s with %i cars", (trackId, n) => {
    // Two laps of the bathroom take 40 s, too short to show everybody: there the real distance.
    const { race, show, step } = broadcast(trackId, n, trackId === "bad" ? raceLaps(trackOf(trackId).def) : undefined);
    const props = new PropsView(race.world.track);
    show.camera.ceilings = findCeilings(race.world.track, props.group);
    show.camera.resize(1920, 1080);
    const { director } = show;
    const seen = new Set<number>();
    const kinds: string[] = [];
    let last: Shot = { ...director.shot };
    let lost = 0;
    let frames = 0;
    let winnerSeen = false;
    let afterwards = 0;
    const at = new Vector3();
    for (let k = 0; k < 400 * TICK_RATE && !director.finished; k++) {
      step();
      show.aim(1, DT);
      if (race.over) afterwards += DT;
      const { shot, world } = show;
      if (shot.id !== last.id) {
        // Calm cuts: only the finish and the results interrupt, and the same duel may go on from another angle.
        const same = shot.kind === last.kind && shot.cars.every((c) => last.cars.includes(c));
        if ((last.kind === "duel" || last.kind === "solo") && shot.kind !== "finish" && !same && !director.finished) expect(last.age).toBeGreaterThanOrEqual(MIN_SHOT - 0.05);
        kinds.push(shot.kind);
      }
      last = { ...shot };
      if (shot.cars.length <= 3) for (const c of shot.cars) seen.add(c);
      const { camera } = show.camera;
      expect(camera.position.y).toBeGreaterThan(1.5);
      camera.updateMatrixWorld(true);
      // What it is about is in the picture.
      const s = world.racers[shot.cars[0]].state;
      at.set(s.x, 0.8, -s.y).project(camera);
      frames++;
      if (Math.abs(at.x) > 1 || Math.abs(at.y) > 1 || at.z > 1) lost++;
      const winner = race.world.racers.find((r) => r.finished);
      if (winner && !winnerSeen) {
        winnerSeen = true;
        expect(shot.kind).toBe("finish");
        expect(shot.cars).toContain(winner.id);
      }
    }
    expect(director.finished).toBe(true);
    // In a grand prix the next race may start 20 s after this one: that leaves 5 s for the standings.
    expect(afterwards).toBeLessThan(15);
    expect(winnerSeen).toBe(true);
    expect(lost / frames).toBeLessThan(0.02);
    expect([...seen].sort()).toEqual(race.world.racers.map((r) => r.id));
    for (const k of ["grid", "field", "finish", "winner", "photo"]) expect(kinds).toContain(k);
    expect(kinds.filter((k) => k === "photo")).toHaveLength(1);
    // Behind the ceremony of a grand prix somebody else may be the winner.
    director.celebrate(0);
    step();
    expect(director.shot).toMatchObject({ kind: "winner", cars: [0] });
  }, 60_000);

  // Short and narrow: the field stays together, and there is always a duel at the front.
  // Without a claim to air time, one car was never shown with seeds 5, 11 and 24.
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 24])("shows each of six cars on the Schumi-Ring, seed %i", (seed) => {
    const { race, show, step } = broadcast("schumiring", 6, 2, seed);
    const { director } = show;
    const seen = new Set<number>();
    for (let k = 0; k < 400 * TICK_RATE && !director.finished; k++) {
      step();
      if (show.shot.cars.length <= 3) for (const c of show.shot.cars) seen.add(c);
    }
    expect(director.finished).toBe(true);
    expect([...seen].sort()).toEqual(race.world.racers.map((r) => r.id));
  }, 20_000);

  it("the slow motion shows the winner crossing the line", () => {
    const { show, step } = broadcast("kinderzimmer", 3, 1);
    let before = false;
    let after = false;
    let ticks = 0;
    while (!show.director.finished) {
      step();
      if (!show.inReplay) continue;
      ticks++;
      const winner = show.world.racers[show.shot.cars[0]];
      if (winner.finished) after = true;
      else before = true;
    }
    expect([before, after]).toEqual([true, true]);
    expect(ticks / TICK_RATE).toBeGreaterThan(4);
    expect(ticks / TICK_RATE).toBeLessThan(10);
  });
});

describe("watching over a shaky line", () => {
  it("stays smooth when snapshots come late or not at all", () => {
    const { server, race } = broadcast("waldpark", 4);
    const waiting: { at: number; bytes: Uint8Array }[] = [];
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let worst = 0;
    let stood = 0;
    let clock = 0;
    for (let k = 0; k < 40 * TICK_RATE; k++) {
      stepWorld(server, {}, DT);
      if (server.tick % 3 === 0 && random() > 0.05) waiting.push({ at: k + 2 + random() * 9, bytes: encodeFrame(0, writeSnapshot(server)) });
      while (waiting.length && waiting[0].at <= k) race.receive(waiting.shift()!.bytes);
      for (clock += race.pace; clock >= 1; clock--) {
        if (!race.tick()) {
          stood++;
          continue;
        }
        for (const r of race.world.racers) worst = Math.max(worst, Math.abs(Math.hypot(r.state.x - r.prev.x, r.state.y - r.prev.y) - Math.hypot(r.state.vx, r.state.vy) * DT));
      }
    }
    expect(worst).toBeLessThan(0.6);
    expect(stood).toBeLessThan(60);
    // Still close to live.
    expect(server.tick - race.world.tick).toBeLessThan(45);
  });
});
