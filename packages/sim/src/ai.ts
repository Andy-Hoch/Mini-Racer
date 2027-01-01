import { datan2, dhypot, dsin } from "./dmath";
import { angleDiff, clamp } from "./math";
import { NO_INPUT, type Input } from "./physics";
import { headingAt, lateralOffset, projectOnPath, type Shortcut } from "./track";
import type { Racer, World } from "./world";
import { resetRacer } from "./world";

export interface AiState {
  /** 0..1: how far ahead it looks, how cleanly it brakes, how little it wobbles. */
  skill: number;
  /** Preferred lateral position on the road, metres from the centre. */
  laneOffset: number;
  wobblePhase: number;
  stuckTime: number;
  recoverTime: number;
  recoverSteer: -1 | 0 | 1;
  /** Has tried backing off and not got moving since. */
  backedOff: boolean;
  /** Seconds without really moving, attempts to get free included. */
  trappedTime: number;
  /** Current (smoothed) lateral line, metres left of the centre. */
  lane: number;
  /** +1 / -1 while passing a car on its left / right, 0 otherwise. */
  passSide: number;
  passTime: number;
  passCooldown: number;
  inCorner: boolean;
  /** Seconds left of a driving mistake (missed braking point or spin-out). */
  mistakeTime: number;
  mistakeKind: "lateBrake" | "oversteer";
  mistakeSteer: -1 | 0 | 1;
  /** Side road this driver has decided to take (index), or -1. */
  route: number;
  /** True once the car is actually on that side road. */
  onRoute: boolean;
  /** Last side road decision: "index:lap", so each approach is decided once. */
  decided: string;
  /** Which side of an island the driver is going around (+1 left, -1 right, 0 none). */
  islandSide: number;
}

/** Racecraft knobs. */
export const aiTuning = {
  passRange: 14,
  passWidth: 3,
  passGap: 4.5,
  passGiveUp: 4,
  defendRange: 10,
  laneSpeed: 4,
  mistakeChance: 0.15,
  /** Good drivers (skill >= shortcutSkill) take a side road this often. */
  shortcutChance: 0.4,
  shortcutSkill: 0.7,
};

export function createAiState(skill: number, rng: () => number): AiState {
  return {
    skill: clamp(skill, 0, 1),
    laneOffset: (rng() - 0.5) * 6,
    wobblePhase: rng() * Math.PI * 2,
    stuckTime: 0,
    recoverTime: 0,
    recoverSteer: 0,
    backedOff: false,
    trappedTime: 0,
    lane: 0,
    passSide: 0,
    passTime: 0,
    passCooldown: 0,
    inCorner: false,
    mistakeTime: 0,
    mistakeKind: "lateBrake",
    mistakeSteer: 0,
    route: -1,
    onRoute: false,
    decided: "",
    islandSide: 0,
  };
}

/** How much the road bends over the next `dist` metres (radians, absolute). */
function upcomingTurn(world: World, from: number, dist: number): number {
  const t = world.track;
  const steps = Math.max(1, Math.round(dist / t.spacing));
  let total = 0;
  let prev = headingAt(t, from);
  for (let k = 1; k <= steps; k++) {
    const h = headingAt(t, (from + k) % t.count);
    total += Math.abs(angleDiff(h, prev));
    prev = h;
  }
  return total;
}

/** Signed bend over the next `dist` metres: > 0 = turning left. */
function upcomingTurnSigned(world: World, from: number, dist: number): number {
  const t = world.track;
  const steps = Math.max(1, Math.round(dist / t.spacing));
  return angleDiff(headingAt(t, (from + steps) % t.count), headingAt(t, from));
}

/** Along-track distance from a to b in metres (positive = b is ahead), wrapped to ±half a lap. */
function trackGap(world: World, a: Racer, b: Racer): number {
  const t = world.track;
  let d = t.s[b.nearest] - t.s[a.nearest];
  if (d > t.length / 2) d -= t.length;
  if (d < -t.length / 2) d += t.length;
  return d;
}

/** Room to keep from the edge of the road and from others. Where only one small car is allowed the road is narrow, so it is measured by that car. */
function space(world: World, r: Racer): { edge: number; passGap: number; passWidth: number } {
  const T = aiTuning;
  if (!world.track.def.car) return { edge: 2.5, passGap: T.passGap, passWidth: T.passWidth };
  const { halfW } = r.state;
  return { edge: halfW + 0.7, passGap: 2 * halfW + 0.7, passWidth: 2 * halfW + 0.2 };
}

/**
 * Picks the line for this tick: own preferred lane, or pass / defend
 * against nearby cars. Returns metres left of the centreline.
 */
function chooseLane(world: World, r: Racer, ai: AiState, wobble: number, dt: number): number {
  const t = world.track;
  const T = aiTuning;
  const hw = t.hw[r.nearest];
  const { edge, passGap, passWidth } = space(world, r);
  const room = Math.max(0, hw - edge);
  const mySpeed = dhypot(r.state.vx, r.state.vy);
  const bend = upcomingTurnSigned(world, r.nearest, 20 + mySpeed * 0.8);
  const inside = Math.abs(bend) > 0.3 ? Math.sign(bend) : 0;
  ai.passCooldown = Math.max(0, ai.passCooldown - dt);

  // The closest car in front, roughly in our line.
  const myLat = lateralOffset(t, r.nearest, r.state.x, r.state.y);
  let ahead: { gap: number; lat: number } | null = null;
  let behind = false;
  for (const o of world.racers) {
    if (o === r || o.finished) continue;
    const gap = trackGap(world, r, o);
    const lat = lateralOffset(t, o.nearest, o.state.x, o.state.y);
    if (gap > 0 && gap < T.passRange && Math.abs(lat - ai.lane) < passWidth + (ai.passSide ? 3 : 0)) {
      const oSpeed = dhypot(o.state.vx, o.state.vy);
      if (oSpeed < mySpeed + 1 && (!ahead || gap < ahead.gap)) ahead = { gap, lat };
    }
    if (gap < 0 && gap > -T.defendRange && Math.abs(lat - myLat) < 5) behind = true;
  }

  if (ahead && ai.passCooldown === 0) {
    if (!ai.passSide) {
      const leftRoom = room - ahead.lat;
      const rightRoom = ahead.lat + room;
      ai.passSide = inside || (leftRoom >= rightRoom ? 1 : -1);
      // Not enough space on the chosen side: take the other one.
      if ((ai.passSide > 0 ? leftRoom : rightRoom) < passGap - 1) ai.passSide = -ai.passSide;
      ai.passTime = 0;
    }
    ai.passTime += dt;
    if (ai.passTime > T.passGiveUp) {
      ai.passSide = 0;
      ai.passCooldown = 2;
    } else {
      return clamp(ahead.lat + ai.passSide * passGap, -room, room);
    }
  } else if (!ahead) {
    ai.passSide = 0;
  }

  if (behind && inside) return clamp(inside * room * (0.3 + 0.3 * ai.skill), -room, room);
  return clamp(ai.laneOffset + wobble, -room, room);
}

/**
 * Keeps the wanted lane clear of islands over the next stretch of road.
 * Returns the adjusted lane and whether an island is being avoided.
 */
function avoidIslands(world: World, r: Racer, ai: AiState, wanted: number, lookDist: number): [number, boolean] {
  const t = world.track;
  const steps = Math.ceil((lookDist + 14) / t.spacing);
  let lane = wanted;
  let found = false;
  for (let k = 0; k <= steps; k++) {
    const i = (r.nearest + k) % t.count;
    const ranges = world.blocked[i];
    if (!ranges) continue;
    const room = Math.max(0, t.hw[i] - 2);
    for (const [lo, hi] of ranges) {
      if (lane < lo || lane > hi) continue;
      found = true;
      const leftOk = hi <= room;
      const rightOk = lo >= -room;
      let side = ai.islandSide;
      if (!side || (side > 0 && !leftOk) || (side < 0 && !rightOk)) {
        if (leftOk && rightOk) side = room - hi >= lo + room ? 1 : -1;
        else side = leftOk ? 1 : -1;
      }
      ai.islandSide = side;
      lane = side > 0 ? Math.min(room, hi + 0.3) : Math.max(-room, lo - 0.3);
    }
  }
  if (!found) ai.islandSide = 0;
  return [lane, found];
}

/** Point `dist` metres further along a side road from distance `along` (spills onto the main road after its end). */
function pointOnShortcut(world: World, sc: Shortcut, along: number): { x: number; y: number; i: number; main: number } {
  const t = world.track;
  if (along >= sc.length) {
    const main = (sc.to + Math.round((along - sc.length) / t.spacing)) % t.count;
    return { x: t.xs[main], y: t.ys[main], i: sc.count - 1, main };
  }
  let i = 0;
  while (i < sc.count - 2 && sc.s[i + 1] < along) i++;
  const seg = sc.s[i + 1] - sc.s[i] || 1;
  const u = Math.max(0, Math.min(1, (along - sc.s[i]) / seg));
  return { x: sc.xs[i] + (sc.xs[i + 1] - sc.xs[i]) * u, y: sc.ys[i] + (sc.ys[i + 1] - sc.ys[i]) * u, i, main: -1 };
}

/** Decide about upcoming side roads and keep the route state up to date. */
function updateRoute(world: World, r: Racer, ai: AiState): void {
  const t = world.track;
  if (!t.shortcuts.length) return;
  // Pushed into a pit lane or a detour, or taking over a car that finished in it: follow it to its end.
  if (r.shortcut >= 0 && (t.shortcuts[r.shortcut].def.pit || t.shortcuts[r.shortcut].def.detour)) ai.route = r.shortcut;
  if (ai.route >= 0) {
    const sc = t.shortcuts[ai.route];
    if (r.shortcut === ai.route) ai.onRoute = true;
    else if (ai.onRoute) {
      ai.route = -1;
      ai.onRoute = false;
    } else {
      // Missed the entrance: give up once well past it and away from the side road.
      const past = (r.nearest - sc.from + t.count) % t.count;
      const near = projectOnPath(sc, r.state.x, r.state.y).d < sc.hw[0] + sc.ro[0] + 2.5;
      if (past > 6 && past < t.count / 2 && !near) ai.route = -1;
    }
    return;
  }
  for (const sc of t.shortcuts) {
    if (sc.def.pit || sc.def.detour) continue;
    const toEntry = ((sc.from - r.nearest + t.count) % t.count) * t.spacing;
    if (toEntry < 4 || toEntry > 30) continue;
    const key = `${sc.index}:${r.lap}`;
    if (ai.decided === key) continue;
    ai.decided = key;
    if (ai.skill >= aiTuning.shortcutSkill && world.rng() < aiTuning.shortcutChance) {
      ai.route = sc.index;
      ai.onRoute = false;
    }
  }
}

/**
 * Computer driver. Uses exactly the same input set as a human player,
 * so it obeys the same physics. It aims its *velocity* at a point ahead
 * on the road and over-rotates the heading to swing the drift around.
 */
export function computeAiInput(world: World, r: Racer, ai: AiState): Input {
  const t = world.track;
  const s = r.state;
  const dt = 1 / 60;
  const speed = dhypot(s.vx, s.vy);

  // Stuck handling: back off, then reset if hopeless.
  // Backing off does not count as stuck, so every attempt is followed by one forwards.
  if (world.phase === "racing" && speed < 1.5 && ai.recoverTime <= 0) ai.stuckTime += dt;
  else ai.stuckTime = Math.max(0, ai.stuckTime - dt * 2);
  // Every attempt lowers stuckTime, so hopeless cases need their own clock.
  ai.trappedTime = world.phase === "racing" && speed < 1.5 ? ai.trappedTime + dt : 0;
  if (ai.trappedTime > 6) {
    resetRacer(world, r);
    ai.trappedTime = 0;
    ai.stuckTime = 0;
    ai.recoverTime = 0;
    return { ...NO_INPUT };
  }
  if (ai.recoverTime > 0) {
    ai.recoverTime -= dt;
    return { throttle: false, brake: true, steer: ai.recoverSteer, item: false };
  }

  if (speed >= 1.5) ai.backedOff = false;

  const lookDist = 6 + speed * (0.35 + 0.25 * ai.skill);
  const ahead = (r.nearest + Math.round(lookDist / t.spacing)) % t.count;
  const wobble = dsin(world.time * 0.7 + ai.wobblePhase) * (1 - ai.skill) * 3;
  const [wanted, dodging] = avoidIslands(world, r, ai, chooseLane(world, r, ai, wobble, dt), lookDist);
  const maxStep = aiTuning.laneSpeed * (dodging ? 2.5 : 1) * dt;
  ai.lane += clamp(wanted - ai.lane, -maxStep, maxStep);
  const most = Math.max(0, t.hw[ahead] - Math.min(2, space(world, r).edge));
  const lane = clamp(ai.lane, -most, most);
  let tx = t.xs[ahead] + t.nx[ahead] * lane;
  let ty = t.ys[ahead] + t.ny[ahead] * lane;

  // Side road: aim along it instead of the main road.
  updateRoute(world, r, ai);
  let routeTurn = -1;
  let narrow = 1;
  if (ai.route >= 0) {
    const sc = t.shortcuts[ai.route];
    let along: number;
    const q = projectOnPath(sc, s.x, s.y);
    if (r.shortcut === ai.route || q.d < sc.hw[q.i] + sc.ro[q.i] + 3) along = q.along + lookDist;
    else {
      let toFork = (sc.from - r.nearest + t.count) % t.count;
      if (toFork > t.count / 2) toFork -= t.count;
      along = lookDist - toFork * t.spacing;
    }
    if (along > 0) {
      const p = pointOnShortcut(world, sc, along);
      tx = p.x;
      ty = p.y;
      // Bend and width of the side road ahead decide the speed.
      const i0 = Math.max(0, Math.min(sc.count - 1, p.i - Math.round(lookDist / 2 / t.spacing)));
      const i1 = Math.min(sc.count - 1, p.i + 4);
      let turn = 0;
      for (let k = i0 + 1; k <= i1; k++) {
        turn += Math.abs(angleDiff(datan2(sc.ty[k], sc.tx[k]), datan2(sc.ty[k - 1], sc.tx[k - 1])));
      }
      routeTurn = turn;
      narrow = clamp(0.55 + sc.hw[p.i] / 8, 0.6, 1);
    }
  }
  // Never aim straight through an island: push the aim point to the side we pass on.
  if (ai.route < 0) {
    for (const c of world.islands) {
      if (Math.abs(c.x - s.x) > 40 || Math.abs(c.y - s.y) > 40) continue;
      const dx = tx - s.x;
      const dy = ty - s.y;
      const L2 = dx * dx + dy * dy || 1;
      const u = clamp(((c.x - s.x) * dx + (c.y - s.y) * dy) / L2, 0, 1);
      const px = s.x + dx * u - c.x;
      const py = s.y + dy * u - c.y;
      const d = dhypot(px, py);
      const need = c.r + 2.6;
      if (d >= need || u <= 0 || u >= 1) continue;
      // Side: the one the chord already leans to (or the planned island side).
      const n = Math.sign(px * t.nx[ahead] + py * t.ny[ahead]) || ai.islandSide || 1;
      tx += t.nx[ahead] * n * (need - d + 0.5) * 1.5;
      ty += t.ny[ahead] * n * (need - d + 0.5) * 1.5;
    }
  }
  const toTarget = datan2(ty - s.y, tx - s.x);

  let desired = toTarget;
  if (speed > 4) {
    const velDir = datan2(s.vy, s.vx);
    const err = angleDiff(toTarget, velDir);
    desired = toTarget + clamp(err * 1.2, -1.1, 1.1);
  }
  const headErr = angleDiff(desired, s.heading);
  const steer: -1 | 0 | 1 = headErr > 0.06 ? 1 : headErr < -0.06 ? -1 : 0;

  if (ai.stuckTime > 1.2) {
    // Back off while swinging the nose towards the target (reversing, the steering works the other way round).
    ai.recoverTime = 0.9;
    ai.recoverSteer = headErr > 0 ? -1 : 1;
    ai.stuckTime = 0.4;
    ai.backedOff = true;
    // Slid onto a side road by accident: follow it instead of aiming through the barrier back to the main road.
    if (r.shortcut >= 0) ai.route = r.shortcut;
  }

  const turn = routeTurn >= 0 ? routeTurn : upcomingTurn(world, r.nearest, 10 + speed * 1.3);

  // Now and then a driver misjudges a corner entry.
  if (world.phase === "racing" && !ai.inCorner && turn > 0.8 && speed > 12) {
    ai.inCorner = true;
    if (world.rng() < (1 - ai.skill) * aiTuning.mistakeChance) {
      ai.mistakeTime = 0.3 + world.rng() * 0.2;
      ai.mistakeKind = world.rng() < 0.5 ? "lateBrake" : "oversteer";
      ai.mistakeSteer = headErr >= 0 ? 1 : -1;
    }
  } else if (turn < 0.4) {
    ai.inCorner = false;
  }
  if (ai.mistakeTime > 0) {
    ai.mistakeTime -= dt;
    if (ai.mistakeKind === "lateBrake") return { throttle: true, brake: false, steer, item: false };
    return { throttle: true, brake: false, steer: ai.mistakeSteer, item: false };
  }
  const caution = 1.15 - ai.skill * 0.35;
  const top = r.params.maxSpeed * r.speedMul;
  const targetSpeed = top * clamp(1.25 - turn * 0.72 * caution, 0.45, 1) * narrow;

  const sideways = speed > 3 ? Math.abs(angleDiff(s.heading, datan2(s.vy, s.vx))) : 0;
  // Facing the wrong way: no gas, unless backing off did not help (something behind).
  const throttle = speed < targetSpeed && (Math.abs(headErr) < 2.2 || ai.backedOff);
  const brake = (speed > targetSpeed + 5 && speed > 12) || (sideways > 1.3 && speed > 20);
  return { throttle, brake, steer, item: false };
}
