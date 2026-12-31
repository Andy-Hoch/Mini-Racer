import type { GhostLap } from "./ghost";
import type { Input } from "./physics";
import { createRunWorld, type RunSetup } from "./raceSetup";
import { decodeCommand, RESET, type Command } from "./replay";
import type { Track } from "./track";
import { resetRacer, stepWorld, TICK_RATE, type World } from "./world";

/** Seconds a race goes on after the player finished, so the others can still come in. */
const AFTER_FINISH = 8;
/** Longest run the server accepts (and the client drives). A race in a kart through the old forest course takes almost ten minutes. */
export const MAX_RUN_TICKS = { race: 12 * 60 * TICK_RATE, timeTrial: 60 * 60 * TICK_RATE };
/** Ticks between two ghost samples. */
const GHOST_STEP = 2;

/** One tick with packed commands, for every kind of race: resets first, then the simulation. */
export function stepCommands(world: World, commands: Record<number, Command>): void {
  const inputs: Record<number, Input> = {};
  for (const r of world.racers) {
    const c = commands[r.id];
    if (c === undefined) continue;
    if (c & RESET && world.phase === "racing" && !r.finished) resetRacer(world, r);
    inputs[r.id] = decodeCommand(c);
  }
  stepWorld(world, inputs);
}

/** Records one driver's laps and keeps the best one as a ghost. */
export class GhostRecorder {
  private samples: number[] = [];
  best: GhostLap | null = null;

  constructor(private racer: number) {}

  /** Call after every tick. */
  update(world: World): void {
    const r = world.racers[this.racer];
    for (const e of world.events) {
      if (e.racer !== r.id || (e.type !== "lap" && e.type !== "finish")) continue;
      const lapTime = r.lapTimes[r.lapTimes.length - 1];
      if (!this.best || lapTime < this.best.lapTime) this.best = this.lap(lapTime);
      this.samples = [];
    }
    if (r.lap >= 1 && !r.finished) this.samples.push(r.state.x, r.state.y, r.state.heading);
  }

  private lap(lapTime: number): GhostLap {
    const n = Math.floor(this.samples.length / 3 / GHOST_STEP);
    const samples = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) for (let k = 0; k < 3; k++) samples[j * 3 + k] = this.samples[j * GHOST_STEP * 3 + k];
    return { lapTime, step: GHOST_STEP, samples };
  }
}

/**
 * A single-player run. The client drives it live, the server replays it from
 * the recorded commands. Both get the same result, tick for tick.
 */
export class SoloRun {
  readonly world: World;
  readonly playerId: number;
  readonly ghost: GhostRecorder;
  ended = false;
  private finishedAt = -1;

  constructor(
    readonly setup: RunSetup,
    track: Track,
  ) {
    this.world = createRunWorld(setup, track);
    this.playerId = this.world.racers.length - 1;
    this.ghost = new GhostRecorder(this.playerId);
  }

  get player() {
    return this.world.racers[this.playerId];
  }

  /** One tick. Once the player is through, commands no longer matter. */
  step(c: Command): void {
    if (this.ended) return;
    const w = this.world;
    stepCommands(w, { [this.playerId]: c });
    this.ghost.update(w);
    if (this.player.finished && this.finishedAt < 0) this.finishedAt = w.time;
    this.ended =
      w.phase === "done" || (this.finishedAt >= 0 && w.time - this.finishedAt > AFTER_FINISH) || w.tick >= MAX_RUN_TICKS[this.setup.mode];
  }
}

/** Plays a recorded run to its end. */
export function replayRun(setup: RunSetup, track: Track, commands: Uint8Array): SoloRun {
  const run = new SoloRun(setup, track);
  for (const c of commands) {
    if (run.ended) break;
    run.step(c);
  }
  // The client stops recording at the finish line: the rest of the race drives itself.
  while (run.player.finished && !run.ended) run.step(0);
  return run;
}
