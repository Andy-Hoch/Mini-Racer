import { datan2, dcos, dhypot, dsin } from "./dmath";
import type { DynProp } from "./dynamics";
import { angleDiff, clamp, mulberry32 } from "./math";
import { lateralOffset, nearestSample, type PlacedProp, type Track } from "./track";

/**
 * Loose things that are alive. Where one goes depends only on the race's seed,
 * the tick and where it is now: nothing else to remember, so server, replay
 * and the look-ahead of an online race all see it take the same steps.
 */
export interface Walk {
  /** Slowest and fastest pace (m/s). */
  speed: [number, number];
  /** Share of the time it just stands there (0..1). */
  rest: number;
  /** How far along the road it strays from its place (m). */
  range: number;
  /** Shortest and longest time until it changes its mind (s). */
  mood: [number, number];
}

/** How fast it turns (rad/s) and gets going (m/s²). */
const TURN = 6;
const PUSH_OFF = 20;
/** Much faster than it can walk, or whirling: something has hit it, now it only slides. */
const KNOCKED = 1;
/** So near to the spot it was heading for it stops (m). */
const THERE = 0.6;
/** Room it leaves to the barrier (m). */
const BARRIER_ROOM = 0.8;
/** The spot it is heading for counts as at most this far away along the road, so it crosses the road, too (m). */
const AHEAD = 6;

const homes = new WeakMap<PlacedProp, number>();

/** The main road's sample next to the place the track gave it. */
function homeOf(t: Track, p: PlacedProp): number {
  let i = homes.get(p);
  if (i === undefined) homes.set(p, (i = nearestSample(t, p.x, p.y)));
  return i;
}

/** Sets the pace and turn of something alive for this tick; `stepDynProp` then moves it. */
export function walkDynProp(d: DynProp, t: Track, seed: number, tick: number, dt: number): void {
  const walk = d.spec.walks;
  if (!walk) return;
  const [slow, fast] = walk.speed;
  if (dhypot(d.vx, d.vy) > fast + KNOCKED || Math.abs(d.spin) > TURN + KNOCKED) return;

  // Each one has its own rhythm.
  const own = mulberry32(d.index + 1);
  const mood = (walk.mood[0] + own() * (walk.mood[1] - walk.mood[0])) / dt;
  const turn = Math.floor(tick / mood + own());
  const rng = mulberry32(Math.imul(seed, 0x9e3779b1) ^ Math.imul(d.index + 1, 0x85ebca6b) ^ Math.imul(turn, 0xc2b2ae35));
  const rests = rng() < walk.rest;
  const pace = slow + rng() * (fast - slow);
  const along = (rng() * 2 - 1) * walk.range;
  const across = rng() * 2 - 1;

  d.spin = 0;
  if (rests) return;

  const home = homeOf(t, t.props[d.index]);
  const beside = (i: number) => dhypot(d.x - t.xs[i], d.y - t.ys[i]) <= t.hw[i] + t.ro[i];
  let i = nearestSample(t, d.x, d.y, home);
  if (!beside(i)) i = nearestSample(t, d.x, d.y);
  let want: number;
  if (beside(i)) {
    // To a spot on the road or next to it. Along the road, so it never runs into a barrier on the way back from far off.
    let from = i - home;
    if (from > t.count / 2) from -= t.count;
    else if (from < -t.count / 2) from += t.count;
    const ahead = along - from * t.spacing;
    const lat = across * Math.max(0, t.hw[i] + t.ro[i] - d.radius - BARRIER_ROOM) - lateralOffset(t, i, d.x, d.y);
    if (dhypot(ahead, lat) < THERE) return;
    const a = clamp(ahead, -AHEAD, AHEAD);
    want = datan2(t.ty[i] * a + t.ny[i] * lat, t.tx[i] * a + t.nx[i] * lat);
  } else {
    // Knocked into a side road: off in any direction until it finds its way out.
    want = across * Math.PI;
  }

  d.asleep = false;
  const off = angleDiff(want, d.yaw);
  d.spin = clamp(off / dt, -TURN, TURN);
  // Slower while it turns. Friction takes its share right afterwards.
  const v = pace * Math.max(0.15, dcos(off)) + d.spec.friction * dt;
  const dx = v * dcos(d.yaw) - d.vx;
  const dy = v * dsin(d.yaw) - d.vy;
  const k = Math.min(1, (PUSH_OFF * dt) / (dhypot(dx, dy) || 1));
  d.vx += dx * k;
  d.vy += dy * k;
}
