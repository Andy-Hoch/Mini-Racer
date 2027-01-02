import { describe, expect, it } from "vitest";
import {
  applySnapshot, buildTrack, CommandLog, createWorld, CARS, decodeCommand, decodeLog, encodeCommand, NO_TUNING, onlineResult, replayRun, RESET, runResult,
  SoloRun, stepCommands, TRACKS, writeSnapshot, type RunSetup, type World,
} from "../src";
import { botDriver } from "./bot";

const setup = (o: Partial<RunSetup> = {}): RunSetup => ({
  mode: "race", trackId: "kinderzimmer", carId: "flitzer", difficulty: "normal", seed: 11, tuning: NO_TUNING, color: 0, ...o,
});

function drive(s: RunSetup, laps = Infinity) {
  const track = buildTrack(TRACKS.find((t) => t.id === s.trackId)!);
  const run = new SoloRun(s, track);
  const bot = botDriver();
  const log = new CommandLog();
  while (!run.ended && run.player.lapTimes.length < laps) {
    const c = bot(run.world, run.playerId) | (run.world.tick === 700 ? RESET : 0);
    if (!run.player.finished) log.push(c);
    run.step(c);
  }
  return { track, run, log };
}

/** FNV-1a over the exact bits of every car. */
export function checksum(w: World): string {
  const f = new Float64Array(w.racers.flatMap((r) => [r.state.x, r.state.y, r.state.vx, r.state.vy, r.state.heading, r.finishTime]));
  let h = 0x811c9dc5;
  for (const b of new Uint8Array(f.buffer)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16);
}

describe("Replay", () => {
  it("Eingaben überstehen das Packen", () => {
    for (let c = 0; c < 64; c++) if ((c & 12) !== 12) expect(encodeCommand(decodeCommand(c), (c & RESET) !== 0)).toBe(c);
    const log = new CommandLog();
    const all = Array.from({ length: 70000 }, (_, i) => (i < 66000 ? 1 : i % 7));
    all.forEach((c) => log.push(c));
    expect(Array.from(decodeLog(log.encode(), 70000)!)).toEqual(all);
    expect(decodeLog(log.encode(), 69999)).toBeNull();
    expect(decodeLog("%%%", 10)).toBeNull();
    expect(decodeLog("AAAA", 10)).toBeNull();
  });

  for (const t of TRACKS)
    it(`${t.name}: die Nachrechnung trifft jedes Bit`, () => {
      const s = setup({ trackId: t.id });
      const { track, run, log } = drive(s);
      const again = replayRun(s, track, decodeLog(log.encode(), 1e6)!);
      expect(run.player.finished).toBe(true);
      expect(checksum(again.world)).toBe(checksum(run.world));
      expect(runResult(again, null)).toEqual(runResult(run, null));
      expect(again.ghost.best!.samples).toEqual(run.ghost.best!.samples);
      // Changes when physics, tracks or computer drivers change. It must never differ between browsers.
      expect(checksum(run.world)).toMatchSnapshot();
    }, 60_000);

  it("wer aufgibt, bekommt keine Münzen, behält aber den Rundenrekord", () => {
    const { run } = drive(setup(), 1);
    const r = runResult(run, null);
    expect(r).toMatchObject({ finished: false, xp: 0, newRecord: true });
    expect(r.reward.total).toBe(0);
  });

  it("Zeitfahren zählt jede Runde", () => {
    const { run } = drive(setup({ mode: "timeTrial" }), 2);
    expect(runResult(run, 1)).toMatchObject({ newRecord: false, xp: 10, reward: { total: 16 } });
  });
});

describe("Snapshots und Online-Rennen", () => {
  const track = buildTrack(TRACKS[0]);
  const make = (n = 3) =>
    createWorld({ track, totalLaps: 1, seed: 3, racers: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, isPlayer: true, car: CARS[i], color: 0 })) });

  it("ein geladener Stand rechnet fast genauso weiter wie das Original", () => {
    const a = make();
    const bots = a.racers.map((_, i) => botDriver(i));
    const cmds = () => Object.fromEntries(bots.map((b, i) => [i, b(a, i)]));
    for (let i = 0; i < 900; i++) stepCommands(a, cmds());
    const b = make();
    b.predicted = true;
    applySnapshot(b, writeSnapshot(a));
    expect(writeSnapshot(b)).toEqual(writeSnapshot(a));
    for (let i = 0; i < 12; i++) {
      const c = cmds();
      stepCommands(a, c);
      stepCommands(b, c);
    }
    a.racers.forEach((r, i) => {
      expect(Math.hypot(r.state.x - b.racers[i].state.x, r.state.y - b.racers[i].state.y)).toBeLessThan(0.01);
    });
  });

  it("auch die Hühner auf dem Bauernhof laufen nach einem geladenen Stand denselben Weg weiter", () => {
    const farm = buildTrack(TRACKS.find((t) => t.id === "bauernhof")!);
    const race = () => createWorld({ track: farm, totalLaps: 1, seed: 21, racers: [{ name: "P", isPlayer: true, car: CARS[0], color: 0 }] });
    const a = race();
    for (let i = 0; i < 900; i++) stepCommands(a, {});
    const b = race();
    b.predicted = true;
    applySnapshot(b, writeSnapshot(a));
    for (let i = 0; i < 60; i++) {
      stepCommands(a, {});
      stepCommands(b, {});
    }
    const hens = a.props.map((d, i) => [d, b.props[i]]).filter(([d]) => d.kind === "hen");
    expect(hens.length).toBe(4);
    for (const [d, e] of hens) expect(Math.hypot(d.x - e.x, d.y - e.y)).toBeLessThan(0.01);
    expect(hens.some(([d]) => d.x !== farm.props[d.index].x)).toBe(true);
  });

  it("geparkte Autos zählen nicht als geschlagen", () => {
    const w = make(3);
    const bots = [botDriver(1), botDriver(2)];
    for (let i = 0; i < 6000 && !(w.racers[0].finished && w.racers[1].finished); i++) stepCommands(w, { 0: bots[0](w, 0), 1: bots[1](w, 1) });
    const [first, second] = [...w.racers].sort((a, b) => a.place - b.place);
    const win = onlineResult(w, first.id, null);
    expect(win.finished).toBe(true);
    expect(win.reward.lines[0].label).toContain("Platz 1 von 2");
    expect(onlineResult(w, second.id, null).xp).toBeLessThan(win.xp);
    expect(onlineResult(w, 2, null)).toMatchObject({ finished: false, xp: 0 });
  });
});
