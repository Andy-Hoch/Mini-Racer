import type { CupState } from "@mini-racer/protocol";
import { compareScores, cupPoints, type CupScore } from "@mini-racer/sim";

/** From one race to the next, unless everybody is ready earlier. */
export const BREAK_MS = 30_000;
/** With a TV watching nobody cuts off the winner, the slow motion (15 s at most) and the standings. */
export const TV_BREAK_MS = 20_000;
/** After a pause, or once there are enough drivers again. */
export const RESUME_MS = 10_000;

export interface Finisher {
  id: number;
  /** Null: not in the finish. */
  place: number | null;
}

/** One grand prix: tracks, scores, and when the next race starts. Knows nothing of connections and accounts. */
export class Cup {
  phase: CupState["phase"] = "planned";
  /** The race going on or, before it, the next one. Counted from 0. */
  race = 0;
  /** When the next race starts; null: not before something happens. */
  nextAt: number | null = null;
  /** Everybody who drove a race, also those who left: coming back brings the points back. */
  readonly scores = new Map<number, CupScore>();
  private endedAt = 0;
  private gained = new Map<number, number>();

  constructor(
    readonly id: string,
    readonly tracks: readonly string[],
  ) {}

  get trackId(): string {
    return this.tracks[this.race];
  }

  get final(): boolean {
    return this.race === this.tracks.length - 1;
  }

  /** Between two races, whether the clock runs or not. */
  get between(): boolean {
    return this.phase === "break" || this.phase === "paused";
  }

  /** Tracks can still be changed: not started yet, or over. */
  get open(): boolean {
    return this.phase === "planned" || this.phase === "over";
  }

  /** All races were driven. Only then there are trophies. */
  get complete(): boolean {
    return this.scores.size > 0 && [...this.scores.values()][0].places.length === this.tracks.length;
  }

  start(): void {
    this.phase = "racing";
    this.nextAt = null;
  }

  /** Points for the race that just ended. */
  score(finishers: Finisher[], now: number): void {
    this.gained.clear();
    for (const { id, place } of finishers) {
      if (!this.scores.has(id)) this.scores.set(id, { points: 0, places: new Array<null>(this.race).fill(null) });
      const s = this.scores.get(id)!;
      s.places.push(place);
      const points = cupPoints(place, this.final);
      s.points += points;
      this.gained.set(id, points);
    }
    for (const s of this.scores.values()) if (s.places.length === this.race) s.places.push(null);
    this.endedAt = now;
    if (this.final) {
      this.phase = "over";
      return;
    }
    this.race++;
    this.phase = "break";
    this.nextAt = now + BREAK_MS;
  }

  /** The race broke off without a result: it is driven again. */
  repeat(now: number): void {
    this.phase = "break";
    this.endedAt = now;
    this.nextAt = now + RESUME_MS;
  }

  pause(): void {
    this.phase = "paused";
    this.nextAt = null;
  }

  resume(now: number): void {
    this.phase = "break";
    this.nextAt = now + RESUME_MS;
  }

  /** Ended early. */
  end(): void {
    this.phase = "over";
    this.nextAt = null;
  }

  /**
   * Who is there: with fewer than two drivers the clock stands still, and once
   * all are ready it goes faster. That cannot be taken back.
   */
  drivers(ready: boolean[], watched: boolean, now: number): void {
    if (this.phase !== "break") return;
    if (ready.length < 2) this.nextAt = null;
    else {
      this.nextAt ??= now + RESUME_MS;
      if (ready.every(Boolean)) this.nextAt = Math.min(this.nextAt, watched ? Math.max(now, this.endedAt + TV_BREAK_MS) : now);
    }
  }

  /** Whether the next race starts now. */
  due(now: number): boolean {
    return this.phase === "break" && this.nextAt !== null && now >= this.nextAt;
  }

  /** The server has no room for a race right now. */
  postpone(ms: number, now: number): void {
    this.nextAt = now + ms;
  }

  /** The best first, out of those still there. Who has not driven yet comes last. */
  ranking(present: number[]): number[] {
    const none: CupScore = { points: 0, places: [] };
    return [...present].sort((a, b) => compareScores(this.scores.get(a) ?? none, this.scores.get(b) ?? none));
  }

  state(present: number[], now: number): CupState {
    return {
      tracks: [...this.tracks],
      race: this.race,
      phase: this.phase,
      startsIn: this.nextAt === null ? null : Math.max(0, Math.round(this.nextAt - now)),
      complete: this.phase === "over" && this.complete,
      table: this.scores.size
        ? this.ranking(present).map((id) => ({ id, points: this.scores.get(id)?.points ?? 0, gained: this.gained.get(id) ?? 0, places: this.scores.get(id)?.places ?? [] }))
        : [],
    };
  }
}
