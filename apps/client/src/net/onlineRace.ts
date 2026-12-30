import { MAX_INPUTS, decodeFrame, type RaceStart } from "@mini-racer/protocol";
import {
  applySnapshot, createOnlineWorld, encodeCommand, lerpAngle, angleDiff, RESET, snapshotTick, stepCommands, TICK_RATE,
  type Command, type Track, type World,
} from "@mini-racer/sim";

/** Ticks our keys should reach the server ahead of time: room for small delays on the way. */
const WANTED_LEAD = 3;
/** The look-ahead never gets longer than this; without news the race waits. */
const MAX_AHEAD = 45;
/** Off by more than this: jump instead of running faster or slower. */
const JUMP = 15;
/** Corrections fade out over about this many seconds ... */
const SMOOTH = 0.12;
/** ... unless they are so large (metres) that sliding there would look odd. */
const TELEPORT = 8;

export type Cue = "go" | "lap" | "finish";

/**
 * An online race as one driver sees it. The server decides everything, but
 * its news are always a little old. So from every snapshot the same
 * simulation runs ahead to the present: your own car with the keys you
 * pressed since, the others with the keys they held last. When the next
 * snapshot disagrees, the cars glide to where they belong.
 */
export class OnlineRace {
  /** What to show: the looked-ahead world with softened corrections. */
  readonly world: World;
  readonly playerId: number;
  /** Run the clock this much faster or slower to stay in step with the server. */
  pace = 1;
  /** Things that happened since they were last read. */
  cues: Cue[] = [];

  private sim: World;
  private mine = new Map<number, Command>();
  private last: Command = 0;
  private unsent: Command[] = [];
  private tickNow = 0;
  private serverTick = -1;
  private margin = WANTED_LEAD;
  /** Shown position minus simulated position, per car. */
  private offsets: { x: number; y: number; heading: number }[];
  /** Round trip in ms. */
  rtt = 100;

  constructor(
    readonly start: RaceStart,
    track: Track,
    private send: (firstTick: number, commands: Command[]) => void,
  ) {
    this.sim = createOnlineWorld(track, start.entrants, start.seed, start.cup !== null);
    this.sim.predicted = true;
    this.playerId = start.you;
    this.offsets = this.sim.racers.map(() => ({ x: 0, y: 0, heading: 0 }));
    this.world = { ...this.sim, racers: this.sim.racers.map((r) => ({ ...r, state: { ...r.state }, prev: { ...r.prev } })) };
  }

  get player() {
    return this.world.racers[this.playerId];
  }

  /** Waiting for the server: before the first snapshot, or when none arrives any more. */
  get stalled(): boolean {
    return this.serverTick < 0 || (this.tickNow - this.serverTick >= MAX_AHEAD && this.sim.phase !== "done");
  }

  /** One tick with the keys pressed right now. False while there is nothing to go on. */
  tick(c: Command): boolean {
    if (this.stalled) return false;
    this.press(c);
    this.advance();
    this.publish(1 / TICK_RATE);
    if (this.unsent.length >= 2) this.flush();
    return true;
  }

  private press(c: Command): void {
    this.tickNow++;
    this.mine.set(this.tickNow, c);
    this.last = c & ~RESET;
    this.unsent.push(c);
  }

  private flush(): void {
    const first = this.tickNow - this.unsent.length + 1;
    for (let i = 0; i < this.unsent.length; i += MAX_INPUTS) this.send(first + i, this.unsent.slice(i, i + MAX_INPUTS));
    this.unsent = [];
  }

  /** Steps the simulation to the next tick. */
  private advance(): void {
    const w = this.sim;
    const commands: Record<number, Command> = {};
    for (const r of w.racers) commands[r.id] = encodeCommand(r.input);
    // After the finish the computer drives on: its keys are in the snapshots.
    if (!w.racers[this.playerId].finished) commands[this.playerId] = this.mine.get(w.tick + 1) ?? this.last;
    const before = w.phase;
    stepCommands(w, commands);
    if (before === "countdown" && w.phase === "racing") this.cue("go");
  }

  private said = new Set<string>();
  /** Looking ahead again and again must not announce anything twice. */
  private cue(c: Cue, key: string = c): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.cues.push(c);
  }

  /** Takes in a frame from the server. */
  receive(bytes: Uint8Array): void {
    const { lead, snapshot } = decodeFrame(bytes);
    const tick = snapshotTick(snapshot);
    if (tick <= this.serverTick) return;
    const first = this.serverTick < 0;
    this.serverTick = tick;
    const shown = this.world.racers.map((r) => ({ x: r.state.x, y: r.state.y, heading: r.state.heading }));

    const me = this.sim.racers[this.playerId];
    const laps = me.lapTimes.length;
    const finished = me.finished;
    applySnapshot(this.sim, snapshot);
    if (me.lapTimes.length > laps && !me.finished) this.cue("lap", `lap ${me.lapTimes.length}`);
    if (me.finished && !finished) this.cue("finish");
    for (const t of this.mine.keys()) if (t <= tick) this.mine.delete(t);

    this.keepPace(tick, lead, first);
    while (this.sim.tick < this.tickNow) this.advance();

    this.sim.racers.forEach((r, i) => {
      const o = this.offsets[i];
      o.x = shown[i].x - r.state.x;
      o.y = shown[i].y - r.state.y;
      o.heading = angleDiff(shown[i].heading, r.state.heading);
      if (first || Math.hypot(o.x, o.y) > TELEPORT) o.x = o.y = o.heading = 0;
    });
  }

  /** Runs just so far ahead of the server that our keys arrive in time. */
  private keepPace(tick: number, lead: number, first: boolean): void {
    // `lead` is how early our newest keys were; before any arrived it says nothing.
    if (!first && lead > -MAX_AHEAD) this.margin = Math.min(20, Math.max(1, this.margin + (WANTED_LEAD - lead) * 0.04));
    const want = tick + Math.min(MAX_AHEAD - 5, Math.round((this.rtt / 1000) * TICK_RATE + this.margin));
    const off = want - this.tickNow;
    if (first || Math.abs(off) > JUMP) {
      this.flush();
      if (off > 0) {
        // Skipped ticks: the keys held last count for them too.
        while (this.tickNow < want) this.press(this.last);
        this.flush();
      } else this.tickNow = Math.max(tick, want);
      this.pace = 1;
    } else this.pace = 1 + Math.max(-0.08, Math.min(0.08, off * 0.02));
  }

  /** Copies the simulation to the shown world, corrections softened. */
  private publish(dt: number): void {
    const { world, sim } = this;
    world.tick = sim.tick;
    world.time = sim.time;
    world.phase = sim.phase;
    world.events = sim.events;
    const fade = Math.exp(-dt / SMOOTH);
    sim.racers.forEach((r, i) => {
      const v = world.racers[i];
      const { state, prev } = v;
      const o = this.offsets[i];
      o.x *= fade;
      o.y *= fade;
      o.heading *= fade;
      prev.x = state.x;
      prev.y = state.y;
      prev.heading = state.heading;
      Object.assign(state, r.state);
      state.x += o.x;
      state.y += o.y;
      state.heading = lerpAngle(r.state.heading, r.state.heading + o.heading, 1);
      Object.assign(v, r);
      v.state = state;
      v.prev = prev;
    });
  }
}
