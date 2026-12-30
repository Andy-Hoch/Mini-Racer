import { decodeFrame, type RaceStart } from "@mini-racer/protocol";
import { applySnapshot, createOnlineWorld, lerp, lerpAngle, TICK_RATE, type Track, type World } from "@mini-racer/sim";

/** Shown this many ticks behind the newest snapshot, at best and on a bad line. */
const DELAY = 6;
const MAX_DELAY = 30;
/** Off by more than this: jump instead of running faster or slower. */
const JUMP = 40;
/** Cars that moved this much further than their speed explains were put somewhere else. */
const TELEPORT = 3;
/** A knock changes a car's speed by at least this much (m/s) between two snapshots. */
const KNOCK = 5;
/** What the finish in slow motion shows, in ticks before and after the line. */
const PHOTO_BEFORE = Math.round(1.7 * TICK_RATE);
const PHOTO_AFTER = Math.round(0.6 * TICK_RATE);

/** The race at one moment, as the server saw it. */
export type Frame = Pick<World, "tick" | "time" | "phase" | "racers" | "props">;

/** Something worth a look. `other`: who was overtaken. */
export interface Highlight {
  type: "go" | "lap" | "finish" | "pass" | "crash";
  racer: number;
  other?: number;
  strength?: number;
}

function freeze(w: World): Frame {
  return {
    tick: w.tick,
    time: w.time,
    phase: w.phase,
    racers: w.racers.map((r) => ({ ...r, state: { ...r.state }, prev: { ...r.prev }, coat: { ...r.coat }, lapTimes: [...r.lapTimes] })),
    props: w.props.map((p) => ({ ...p })),
  };
}

/** Puts `w` between two frames, `tick` may be a fraction. What it showed before becomes `prev`. */
export function showFrame(w: World, a: Frame, b: Frame, tick: number): void {
  const span = b.tick - a.tick;
  const u = span > 0 ? Math.max(0, Math.min(1, (tick - a.tick) / span)) : 1;
  const seconds = span / TICK_RATE;
  const now = u >= 1 ? b : a;
  w.tick = Math.floor(tick);
  w.time = lerp(a.time, b.time, u);
  w.phase = now.phase;
  w.racers.forEach((r, i) => {
    const from = a.racers[i];
    const to = b.racers[i];
    const s = r.state;
    const prev = { x: s.x, y: s.y, heading: s.heading };
    const [p, q] = [from.state, to.state];
    const jump = Math.hypot(q.x - p.x, q.y - p.y) > Math.max(Math.hypot(p.vx, p.vy), Math.hypot(q.vx, q.vy)) * seconds + TELEPORT;
    const { state, prev: _, lapTimes, coat, ...rest } = now.racers[i];
    Object.assign(r, rest, { lapTimes: [...lapTimes], coat: { ...coat } });
    if (jump) Object.assign(s, state);
    else {
      for (const k of ["x", "y", "vx", "vy", "spin"] as const) s[k] = lerp(p[k], q[k], u);
      s.heading = lerpAngle(p.heading, q.heading, u);
    }
    r.prev = Math.hypot(s.x - prev.x, s.y - prev.y) > TELEPORT ? { x: s.x, y: s.y, heading: s.heading } : prev;
  });
  w.props.forEach((d, i) => {
    const [p, q] = [a.props[i], b.props[i]];
    const prev = { x: d.x, y: d.y, yaw: d.yaw };
    Object.assign(d, now.props[i], { prev });
    for (const k of ["x", "y", "vx", "vy", "rolled"] as const) d[k] = lerp(p[k], q[k], u);
    d.yaw = lerpAngle(p.yaw, q.yaw, u);
  });
}

/**
 * An online race as a TV sees it. Nobody is driving here, so nothing has to be
 * guessed: it stays a moment behind the server and moves smoothly from one
 * snapshot to the next.
 */
export class WatchRace {
  readonly world: World;
  /** Run the clock this much faster or slower to keep the distance to the server. */
  pace = 1;
  /** What happened since it was last read. */
  highlights: Highlight[] = [];
  /** The winner crossing the line, once it has been shown. */
  photo: Frame[] | null = null;
  /** No more news will come: the race is over on the server. */
  over = false;

  private scratch: World;
  private frames: Frame[] = [];
  private past: Frame[] = [];
  private tickNow = -1;
  private delay = DELAY;
  private lineTick = -1;

  constructor(
    readonly start: RaceStart,
    track: Track,
  ) {
    this.world = createOnlineWorld(track, start.entrants, start.seed, start.cup !== null);
    this.scratch = createOnlineWorld(track, start.entrants, start.seed, start.cup !== null);
  }

  /** Everything the server sent has been shown. */
  get done(): boolean {
    return this.over && (!this.frames.length || this.tickNow >= this.frames.at(-1)!.tick);
  }

  /** Takes in a frame from the server. */
  receive(bytes: Uint8Array): void {
    applySnapshot(this.scratch, decodeFrame(bytes).snapshot);
    const { tick } = this.scratch;
    if (tick <= (this.frames.at(-1)?.tick ?? -1)) return;
    this.frames.push(freeze(this.scratch));
    const off = tick - this.delay - this.tickNow;
    if (this.tickNow < 0 || Math.abs(off) > JUMP) {
      this.tickNow = Math.max(this.frames[0].tick, tick - this.delay);
      this.pace = 1;
    } else this.pace = 1 + Math.max(-0.1, Math.min(0.1, off * 0.02));
  }

  /**
   * One tick on, or several if the picture had fallen behind and jumped.
   * Returns how many; 0 while there is nothing new to show.
   */
  tick(): number {
    const newest = this.frames.at(-1);
    if (!newest || this.done) return 0;
    if (this.tickNow >= newest.tick) {
      // Ran dry: keep a little more distance from now on.
      if (!this.starved) this.delay = Math.min(MAX_DELAY, this.delay + 3);
      this.starved = true;
      return 0;
    }
    this.starved = false;
    this.delay = Math.max(DELAY, this.delay - 0.002);
    this.tickNow++;
    while (this.frames.length > 1 && this.frames[1].tick <= this.tickNow) {
      this.compare(this.frames[0], this.frames[1]);
      this.remember(this.frames.shift()!);
    }
    showFrame(this.world, this.frames[0], this.frames[1] ?? this.frames[0], this.tickNow);
    const ticks = this.shownTick < 0 ? 1 : Math.max(1, this.tickNow - this.shownTick);
    this.shownTick = this.tickNow;
    return ticks;
  }
  private starved = false;
  private shownTick = -1;

  private compare(a: Frame, b: Frame): void {
    if (a.phase === "countdown" && b.phase === "racing") this.highlights.push({ type: "go", racer: -1 });
    b.racers.forEach((r, i) => {
      const before = a.racers[i];
      if (r.finished && !before.finished) {
        this.highlights.push({ type: "finish", racer: i });
        if (this.lineTick < 0) this.lineTick = b.tick;
      } else if (r.lap > before.lap && r.lap > 1) this.highlights.push({ type: "lap", racer: i });
      if (r.place < before.place && !r.finished && b.phase === "racing") {
        const other = b.racers.findIndex((o, k) => o.place > r.place && a.racers[k].place < before.place && !o.finished);
        if (other >= 0) this.highlights.push({ type: "pass", racer: i, other });
      }
      const knock = Math.hypot(r.state.vx - before.state.vx, r.state.vy - before.state.vy);
      if (knock > KNOCK) this.highlights.push({ type: "crash", racer: i, strength: knock });
    });
  }

  /** Keeps the last moments for the finish in slow motion. */
  private remember(f: Frame): void {
    if (this.photo) return;
    this.past.push(f);
    if (this.lineTick < 0) {
      while (this.past.length > 2 && this.past[1].tick < f.tick - PHOTO_BEFORE) this.past.shift();
    } else if (f.tick >= this.lineTick + PHOTO_AFTER) this.takePhoto();
  }

  /** The race ended right behind the winner: what there is has to do. */
  takePhoto(): void {
    if (this.photo || this.lineTick < 0) return;
    this.photo = this.past.concat(this.frames.slice(0, 1));
  }
}

/** Plays frames again, slowly, in a world of its own. */
export class Replay {
  readonly world: World;
  private at: number;

  constructor(
    { start, world }: WatchRace,
    private frames: Frame[],
    private speed: number,
  ) {
    this.world = createOnlineWorld(world.track, start.entrants, start.seed, start.cup !== null);
    this.at = frames[0].tick;
    this.show();
    this.show();
  }

  get done(): boolean {
    return this.at >= this.frames.at(-1)!.tick;
  }

  tick(): void {
    this.at = Math.min(this.frames.at(-1)!.tick, this.at + this.speed);
    this.show();
  }

  private show(): void {
    let i = 0;
    while (i < this.frames.length - 2 && this.frames[i + 1].tick <= this.at) i++;
    showFrame(this.world, this.frames[i], this.frames[Math.min(i + 1, this.frames.length - 1)], this.at);
  }
}
