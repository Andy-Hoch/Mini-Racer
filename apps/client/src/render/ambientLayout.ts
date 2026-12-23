import { corridorClearance, type Track } from "@mini-racer/sim";
import { thingClearance } from "./decorLayout";

/**
 * Where the moving decoration lives and how it moves. Pure data and maths (no
 * Three.js), so it can be tested. Every actor stays inside a circle that is
 * well clear of the barriers: nothing here can touch, push or hide a car, and
 * the simulation knows nothing about it.
 */

export interface ActorSpot {
  x: number;
  y: number;
  /** The actor never leaves this circle. */
  r: number;
  /** Which kind of actor (index into the theme's list). */
  kind: number;
  /** Own rhythm, orientation and direction, so neighbours do not move in step. */
  phase: number;
  rot: number;
  dir: 1 | -1;
}

/**
 * - loop: round and round (trains, ants, birds), as a line of `count` members
 * - wander: a lazy figure of eight
 * - spin: turning on the spot
 * - swing: like a pendulum around its forward axis
 * - rise: floats up and fades by shrinking (bubbles, steam); a negative `lift` falls (snow)
 */
export type MotionKind = "loop" | "wander" | "spin" | "swing" | "rise";

export interface Motion {
  type: MotionKind;
  /** Metres per second (loop, wander), turns per second (spin), rounds per second (swing, rise). */
  speed: number;
  /** Distance between members of a line, in metres. */
  gap?: number;
  /** Height above the floor. */
  height?: number;
  /** Jumps this high while moving. */
  hop?: number;
  /** Rocks gently up and down. */
  bob?: number;
  /** How far it rises. */
  lift?: number;
  /** Swinging members hang this far left and right of the middle. */
  apart?: number;
  /** Wing beats per second. */
  flap?: number;
}

export interface Pose {
  x: number;
  y: number;
  h: number;
  heading: number;
  /** Tilt around the forward axis. */
  roll: number;
  scale: number;
  /** Width factor (wings folding). */
  wide: number;
}

/** Share of the circle's radius the path uses (the rest is room for the model itself). */
const REACH = 0.8;

/** Where member `k` of an actor is at a moment. Writes into `out` (no garbage per frame). */
export function actorPose(s: ActorSpot, m: Motion, k: number, count: number, time: number, out: Pose): Pose {
  const R = s.r * REACH;
  let lx = 0;
  let ly = 0;
  let head = 0;
  out.h = m.height ?? 0;
  out.roll = 0;
  out.scale = 1;
  out.wide = 1;
  const lag = k * (m.gap ?? 0);
  switch (m.type) {
    case "loop": {
      const a = s.phase * 6.283 + (s.dir * (time * m.speed - lag)) / R;
      lx = Math.cos(a) * R;
      ly = Math.sin(a) * R;
      head = a + (s.dir * Math.PI) / 2;
      break;
    }
    case "wander": {
      const a = s.phase * 6.283 + (s.dir * (time * m.speed - lag)) / (R * 1.25);
      lx = Math.sin(a) * R;
      ly = Math.sin(2 * a) * R * 0.45;
      head = Math.atan2(2 * Math.cos(2 * a) * 0.45 * s.dir, Math.cos(a) * s.dir);
      break;
    }
    case "spin":
      // A negative speed always turns clockwise; the second member turns twelve times as fast (clock hands).
      head = (m.speed < 0 ? 1 : s.dir) * time * m.speed * 6.283 * (1 + k * 11);
      break;
    case "swing": {
      // Two members take turns, like the outer balls of a Newton's cradle.
      const a = Math.sin((time * m.speed + s.phase) * 6.283);
      out.roll = (k === 0 ? Math.max(0, a) : Math.min(0, a)) * 0.75;
      lx = (k === 0 ? 1 : -1) * (m.apart ?? 0);
      break;
    }
    case "rise": {
      const u = (((time * m.speed + s.phase + k / count) % 1) + 1) % 1;
      const a = k * 2.4 + s.phase * 6.283;
      const spread = R * (0.25 + 0.75 * ((k * 0.618) % 1));
      lx = Math.cos(a) * spread * (0.9 + 0.1 * Math.sin(time + k));
      ly = Math.sin(a) * spread * (0.9 + 0.1 * Math.cos(time * 0.8 + k));
      const lift = m.lift ?? 5;
      out.h += lift > 0 ? u * lift : (u - 1) * lift;
      out.scale = Math.min(1, Math.min(u, 1 - u) * 5) * (0.6 + 0.4 * ((k * 0.37) % 1));
      break;
    }
  }
  if (m.hop) out.h += Math.abs(Math.sin(time * 5 + k * 1.3 + s.phase * 9)) * m.hop;
  if (m.bob) {
    out.h += Math.sin(time * 1.6 + k * 1.1 + s.phase * 6) * m.bob;
    out.roll += Math.sin(time * 1.3 + k + s.phase * 4) * m.bob * 0.6;
  }
  if (m.flap) out.wide = 0.35 + 0.65 * Math.abs(Math.sin((time * m.flap + k * 0.23 + s.phase) * Math.PI));
  const c = Math.cos(s.rot);
  const sn = Math.sin(s.rot);
  out.x = s.x + lx * c - ly * sn;
  out.y = s.y + lx * sn + ly * c;
  out.heading = head + s.rot;
  return out;
}

/** Free space between the barrier line and an actor's circle (barrier pieces stand there). */
export const BARRIER_ROOM = 5;

/** How often one kind may appear on a track, unless a stretch would stay lifeless otherwise. */
const MOST = 5;
/** A stretch counts as lifeless if nothing moves within this distance of the road. */
const LONELY = 30;

/**
 * Spreads actors along both sides of the track, near enough to be on screen
 * while driving past. `radii` gives the room each kind needs. Rare kinds get
 * the first pick, so the small ones that fit anywhere do not take over.
 * `allowed` can keep a kind to certain places (boats to the water).
 */
export function planAmbient(t: Track, radii: number[], avoid: { x: number; y: number; r: number }[], rng: () => number, every = 12, allowed: (kind: number, x: number, y: number, r: number) => boolean = () => true): ActorSpot[] {
  const out: ActorSpot[] = [];
  const used = radii.map(() => 0);
  const step = Math.max(1, Math.round(every / t.spacing));
  const fits = (x: number, y: number, r: number) =>
    !out.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 12) &&
    !avoid.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r) &&
    corridorClearance(t, x, y) > r + BARRIER_ROOM &&
    thingClearance(t, x, y) > r + 0.5;
  const place = (i: number, side: number, kind: number): boolean => {
    const r = radii[kind];
    for (let guard = 0; guard < 20; guard++) {
      const j = (i + Math.floor(rng() * step)) % t.count;
      const off = (t.hw[j] + t.ro[j] + BARRIER_ROOM + r + 0.5 + rng() * rng() * 20) * side;
      const x = t.xs[j] + t.nx[j] * off;
      const y = t.ys[j] + t.ny[j] * off;
      if (!allowed(kind, x, y, r) || !fits(x, y, r)) continue;
      out.push({ x, y, r, kind, phase: rng(), rot: rng() * Math.PI * 2, dir: rng() < 0.5 ? 1 : -1 });
      used[kind]++;
      return true;
    }
    return false;
  };
  const byRarity = () => radii.map((_, k) => k).sort((a, b) => used[a] - used[b] || radii[b] - radii[a]);
  // Big round first, then fill the stretches where nothing moves yet with whatever fits.
  for (let i = 0; i < t.count; i += step) for (const side of [1, -1]) byRarity().some((k) => used[k] < MOST && place(i, side, k));
  for (let i = 0; i < t.count; i += step) {
    if (out.some((o) => Math.hypot(o.x - t.xs[i], o.y - t.ys[i]) - o.r < LONELY)) continue;
    // No room right here (a side road next to it, say)? Then a little before or after.
    [0, step, -step].some((d) => byRarity().some((k) => place((i + d + t.count) % t.count, 1, k) || place((i + d + t.count) % t.count, -1, k)));
  }
  return out;
}
