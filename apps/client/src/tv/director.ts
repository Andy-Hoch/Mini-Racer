import { driven, type World } from "@mini-racer/sim";
import type { Highlight } from "../net/watchRace";

/**
 * Decides what a TV shows: pure logic, no pictures. It scores everything that
 * goes on and cuts to the most exciting thing, but not all the time.
 */

export type ShotKind = "grid" | "field" | "duel" | "solo" | "finish" | "winner" | "photo";

export interface Shot {
  /** Counts up with every cut. */
  id: number;
  kind: ShotKind;
  /** Whom it is about, most important first. In a duel: chaser, then chased. */
  cars: number[];
  /** Along behind the car, or from a helicopter. Only for duels and single cars. */
  angle: "chase" | "air";
  /** Why it was picked, if there is something to say. */
  why: "pass" | "crash" | null;
  /** Seconds since that happened. */
  news: number;
  /** Seconds on air. */
  age: number;
}

/** Nothing but the finish interrupts a shot before this (seconds). */
export const MIN_SHOT = 4;
/** From one lonely car to the next there is no hurry. */
const MIN_SOLO = 6.5;
/** After a change of angle in a duel, the new picture gets at least this long. */
const MIN_ANGLE = 2.5;
/** Two cars this close (seconds) are having a duel. */
export const DUEL_GAP = 1.2;
const START_SHOT = 6;
const WINNER_SHOT = 5;
/** To the finish line this long before the leader gets there. */
const FINISH_LEAD = 4;
/** Stays on the line for a moment after a car crossed it, or if the next one is about to. */
const FINISH_HOLD = 1.3;
const FINISH_NEXT = 2.5;
/** The slow motion waits while somebody is this close to the line (seconds). */
const PHOTO_ROOM = 9;
/** A new idea has to be this much better than what is on. */
const MARGIN = 18;
/** On air for longer than this, a shot loses its appeal. */
const TIRED = { duel: 11, solo: 7 };
/** With nothing better to show, the same again from another angle after this long. */
const NEW_ANGLE = 14;
/**
 * Off air for longer than this (seconds), a car is overdue. From then on every
 * second counts this much, alone or in a duel: soon no duel without it can
 * compete, however close the rest of the field is.
 */
const OVERDUE = 30;
const OVERDUE_RATE = 3;
const OVERDUE_MAX = 90;

/** How a car is doing, smoothed over about a second. */
interface Form {
  driven: number;
  speed: number;
  /** Seconds to the finish at this speed. */
  eta: number;
}

interface Idea {
  kind: "duel" | "solo" | "finish";
  cars: number[];
  score: number;
  why: Shot["why"];
}

export class Director {
  shot: Shot = { id: 0, kind: "grid", cars: [], angle: "chase", why: null, news: 0, age: 0 };
  /** Everything has been shown: time for the results. */
  finished = false;
  form: Form[] = [];

  private time = 0;
  private startedAt = -Infinity;
  private lastSeen: number[] = [];
  private pass = { racer: -1, other: -1, at: -Infinity };
  private crash = { racer: -1, at: -Infinity, strength: 0 };
  private finishAt = -Infinity;
  private winner = -1;
  private winnerShown = false;
  private photoShown = false;
  private air = false;

  /** One step on. `over`: no more news, `photo`: the finish is ready to be shown again. */
  update(w: World, highlights: Highlight[], dt: number, over = false, photo = false): Shot {
    this.time += dt;
    this.shot.age += dt;
    this.shot.news += dt;
    this.measure(w, dt);
    for (const h of highlights) this.note(h);
    if (this.shot.cars.length <= 3 && this.shot.kind !== "photo") for (const id of this.shot.cars) this.lastSeen[id] = this.time;
    this.choose(w, over, photo);
    return this.shot;
  }

  /** The slow motion has run. */
  photoDone(): void {
    this.photoShown = true;
    if (this.shot.kind === "photo") this.shot.age = Infinity;
  }

  /** Behind the ceremony of a grand prix: the winner of it all, who need not have won the last race. */
  celebrate(racer: number): void {
    if (this.shot.cars[0] !== racer) this.cut("winner", [racer]);
  }

  /** Seconds between two cars, the first one being behind. */
  gap(behind: number, ahead: number): number {
    return (this.form[ahead].driven - this.form[behind].driven) / Math.max(8, this.form[behind].speed);
  }

  private measure(w: World, dt: number): void {
    w.racers.forEach((r, i) => {
      const speed = Math.hypot(r.state.vx, r.state.vy);
      const f = (this.form[i] ??= { driven: 0, speed, eta: Infinity });
      f.driven = driven(w, r);
      f.speed += (speed - f.speed) * (1 - Math.exp(-dt / 0.6));
      f.eta = r.finished || w.phase === "countdown" ? Infinity : (w.totalLaps * w.track.length - f.driven) / Math.max(5, f.speed);
      this.lastSeen[i] ??= 0;
    });
  }

  private note(h: Highlight): void {
    if (h.type === "go") this.startedAt = this.time;
    if (h.type === "pass") this.pass = { racer: h.racer, other: h.other!, at: this.time };
    if (h.type === "crash" && (h.strength! > this.crash.strength || this.time - this.crash.at > 3)) this.crash = { racer: h.racer, at: this.time, strength: h.strength! };
    if (h.type === "finish") {
      this.finishAt = this.time;
      if (this.winner < 0) this.winner = h.racer;
    }
  }

  private cut(kind: ShotKind, cars: number[], why: Shot["why"] = null): void {
    // Turn and turn about, so it does not always look the same.
    if (kind === "duel" || kind === "solo") this.air = !this.air;
    this.shot = { id: this.shot.id + 1, kind, cars, angle: this.air ? "air" : "chase", why, news: 0, age: 0 };
  }

  private choose(w: World, over: boolean, photo: boolean): void {
    const { shot } = this;
    const order = [...w.racers].sort((a, b) => a.place - b.place).map((r) => r.id);
    if (w.phase === "countdown") {
      if (shot.kind !== "grid" || !shot.cars.length) this.cut("grid", order);
      return;
    }
    const driving = order.filter((id) => !w.racers[id].finished);
    const leader = driving[0];

    // The finish: nothing is more important.
    if (this.winner < 0 && !over && this.form[leader]?.eta < FINISH_LEAD) {
      if (shot.kind !== "finish") this.cut("finish", [leader]);
      this.shot.cars = this.closeBehind(driving);
      return;
    }
    const next = Math.min(Infinity, ...driving.map((id) => this.form[id].eta));
    if (shot.kind === "finish") {
      // Everybody gets a moment on the line before the next one is due.
      if (!over && next < FINISH_NEXT) {
        const due = this.closeBehind(driving);
        if (this.time - this.finishAt > 0.5) shot.cars = due;
        // A photo finish: whoever has just crossed the line stays in the picture.
        else if (next < 0.4) shot.cars = [...new Set([...shot.cars, ...due])];
      }
      if (this.time - this.finishAt < FINISH_HOLD || (!over && next < FINISH_NEXT)) return;
    }
    if (this.winner >= 0 && !this.winnerShown) {
      this.winnerShown = true;
      return this.cut("winner", [this.winner]);
    }
    if (shot.kind === "winner" && shot.age < WINNER_SHOT) return;
    if (shot.kind === "photo" && !this.photoShown) return;
    const ideas = this.ideas(w, driving, next);
    if (over || !driving.length) {
      if (photo && !this.photoShown) {
        // The last car home gets its time on air, too.
        if ((shot.kind !== "duel" && shot.kind !== "solo") || shot.age >= MIN_SHOT) this.cut("photo", [this.winner]);
      }
      else if (over) {
        this.finished = true;
        // Behind the results the winner goes on celebrating.
        if (shot.kind !== "winner") this.cut("winner", [this.winner >= 0 ? this.winner : order[0]]);
      } else if (shot.kind === "photo") this.cut("winner", [this.winner]);
      return;
    }
    if (photo && !this.photoShown && next > PHOTO_ROOM && shot.age >= MIN_SHOT && !ideas.some((i) => i.kind === "duel" && i.score > 70)) return this.cut("photo", [this.winner]);

    if (this.time - this.startedAt < START_SHOT) {
      if (shot.kind !== "field") this.cut("field", order);
      return;
    }

    const best = ideas[0];
    if (!best) return;
    const current = ideas.find((i) => this.same(i, shot));
    if (current && shot.kind === "duel") {
      // The order may change, the shot goes on: from above, where both can be seen.
      if (shot.cars[0] !== current.cars[0]) {
        const { age } = shot;
        shot.cars = current.cars;
        if (shot.angle === "chase") this.shot = { ...shot, id: shot.id + 1, angle: "air", why: "pass", news: 0, age: Math.min(age, MIN_SHOT - MIN_ANGLE) };
        else Object.assign(shot, { why: "pass", news: 0 });
      }
    }
    // Whoever it was about is through, or it was only a filler.
    const stale = !current && shot.kind !== "duel" && shot.kind !== "solo";
    const least = shot.kind === "solo" && best.kind === "solo" && best.why === null ? MIN_SOLO : MIN_SHOT;
    if (!stale && shot.age < least && !(best.kind === "finish" && best.score > 90)) return;
    if (current && best.score < current.score + MARGIN) {
      // Not when somebody is about to finish: that shot would be over before it began.
      if (shot.age > NEW_ANGLE && next > MIN_SHOT + 3) this.cut(shot.kind, shot.cars);
      return;
    }
    this.cut(best.kind, best.cars, best.why);
  }

  /** The first car and everybody who crosses the line right after it. */
  private closeBehind(driving: number[]): number[] {
    const [first] = driving;
    return driving.filter((id) => this.form[id].eta - this.form[first].eta < 2);
  }

  private same(i: Idea, shot: Shot): boolean {
    return i.kind === shot.kind && i.cars.every((id) => shot.cars.includes(id));
  }

  /** Everything worth showing, best first. */
  private ideas(w: World, driving: number[], next: number): Idea[] {
    const { shot, time, form } = this;
    const out: Idea[] = [];
    const tired = (kind: "duel" | "solo", cars: number[]) => (this.same({ kind, cars, score: 0, why: null }, shot) ? Math.min(40, Math.max(0, shot.age - TIRED[kind]) * 6) : 0);
    const overdue = (id: number) => Math.min(OVERDUE_MAX, Math.max(0, time - this.lastSeen[id] - OVERDUE) * OVERDUE_RATE);
    driving.forEach((id, i) => {
      const r = w.racers[id];
      const parked = form[id].speed < 3;
      const crashed = this.crash.racer === id && time - this.crash.at < 2.5 && this.crash.strength > 8;
      let solo = i === 0 ? 22 : 15;
      solo += Math.min(70, (time - this.lastSeen[id]) * 0.9);
      if (crashed) solo = Math.max(solo, 45 + Math.min(30, this.crash.strength));
      if (!parked) solo += overdue(id);
      // Parked, or the connection is gone.
      else if (!crashed) solo -= 100;
      out.push({ kind: "solo", cars: [id], score: solo - tired("solo", [id]), why: crashed ? "crash" : null });

      const ahead = driving[i - 1];
      if (ahead === undefined) return;
      const gap = Math.max(0, this.gap(id, ahead));
      if (gap > DUEL_GAP || form[id].speed < 5) return;
      const passed = time - this.pass.at < 3 && [this.pass.racer, this.pass.other].every((x) => x === id || x === ahead);
      const place = w.racers[ahead].place;
      const thrill = 40 + 40 * (1 - gap / DUEL_GAP) + 18 / place + (r.lap === w.totalLaps ? 12 : 0) + (passed ? 20 : 0);
      const score = thrill + Math.max(overdue(id), overdue(ahead));
      out.push({ kind: "duel", cars: [id, ahead], score: score - tired("duel", [id, ahead]), why: passed ? "pass" : null });
    });
    if (next < 3) {
      const cars = this.closeBehind(driving);
      // Two for one place on the line beat everything else.
      out.push({ kind: "finish", cars, score: cars.length > 1 ? 110 : 74, why: null });
    }
    return out.sort((a, b) => b.score - a.score);
  }
}
