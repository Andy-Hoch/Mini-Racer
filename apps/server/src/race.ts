import {
  afterWinnerTicks, createOnlineWorld, GhostRecorder, MAX_RUN_TICKS, RESET, stepCommands, TICK_RATE, writeSnapshot, type OnlineDriver, type World,
} from "@mini-racer/sim";
import { getTrack } from "./tracks";

/** Time to load the track before the countdown starts. */
const LOAD_MS = 1500;
const MAX_TICKS = MAX_RUN_TICKS.race;
/** Ticks between two snapshots: 20 per second. */
export const SNAPSHOT_TICKS = 3;
/** Keys for ticks further ahead than this are nonsense. */
const MAX_AHEAD = TICK_RATE;
/** After a hiccup the race catches up this much at most and then goes on from there. */
const MAX_CATCH_UP = 15;

/** One online race. The server's world is the real one; clients only send keys. */
export class OnlineRace {
  readonly world: World;
  readonly ghosts: GhostRecorder[];
  ended = false;
  /** Racers who picked up the treasure since this was last read. */
  found: number[] = [];
  /** Drivers who left for good: nobody waits for them. */
  private gone = new Set<number>();
  private pending: Map<number, number>[];
  private held: number[];
  private newest: number[];
  private winnerTick = -1;
  private clock: number;

  /** `fuelStop`: a race of a grand prix. */
  constructor(trackId: string, drivers: OnlineDriver[], seed: number, now: number, fuelStop = false) {
    this.world = createOnlineWorld(getTrack(trackId), drivers, seed, fuelStop);
    this.ghosts = drivers.map((_, i) => new GhostRecorder(i));
    this.pending = drivers.map(() => new Map());
    this.held = drivers.map(() => 0);
    this.newest = drivers.map(() => 0);
    this.clock = now + LOAD_MS;
  }

  input(racer: number, firstTick: number, commands: Uint8Array): void {
    const now = this.world.tick;
    commands.forEach((c, i) => {
      const tick = firstTick + i;
      // Too late: that tick has been driven. The driver sees the correction in the next snapshot.
      if (tick <= now || tick > now + MAX_AHEAD || c > 63) return;
      this.pending[racer].set(tick, c);
      this.newest[racer] = Math.max(this.newest[racer], tick);
    });
  }

  /** The driver's connection is gone: the car rolls out. */
  release(racer: number): void {
    this.pending[racer].clear();
    this.held[racer] = 0;
  }

  abandon(racer: number): void {
    this.release(racer);
    this.gone.add(racer);
  }

  /** Runs the race up to `now` (ms). Returns true when it is time for a snapshot. */
  advance(now: number): boolean {
    let due = Math.floor((now - this.clock) / (1000 / TICK_RATE));
    if (due <= 0 || this.ended) return false;
    if (due > MAX_CATCH_UP) {
      this.clock = now - MAX_CATCH_UP * (1000 / TICK_RATE);
      due = MAX_CATCH_UP;
    }
    this.clock += due * (1000 / TICK_RATE);
    let snapshot = false;
    while (due-- > 0 && !this.ended) {
      this.tick();
      snapshot ||= this.world.tick % SNAPSHOT_TICKS === 0 || this.ended;
    }
    return snapshot;
  }

  private tick(): void {
    const w = this.world;
    const commands = this.held.map((held, i) => {
      const c = this.pending[i].get(w.tick + 1);
      if (c === undefined) return held;
      this.pending[i].delete(w.tick + 1);
      // Keys stay down until told otherwise; "back on the track" happens once.
      this.held[i] = c & ~RESET;
      return c;
    });
    stepCommands(w, commands);
    for (const g of this.ghosts) g.update(w);
    for (const e of w.events) if (e.type === "treasure") this.found.push(e.racer);
    if (this.winnerTick < 0 && w.finishOrder.length) this.winnerTick = w.tick;
    this.ended =
      w.racers.every((r) => r.finished || this.gone.has(r.id)) ||
      (this.winnerTick >= 0 && w.tick - this.winnerTick >= afterWinnerTicks(w.track)) ||
      w.tick >= MAX_TICKS;
  }

  snapshot(): Uint8Array {
    return writeSnapshot(this.world);
  }

  /** How far ahead of the race a driver's newest keys are. */
  lead(racer: number): number {
    return this.newest[racer] - this.world.tick;
  }
}
