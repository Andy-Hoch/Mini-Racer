import { angleDiff, clamp } from "./math";
import { NO_INPUT, type Input } from "./physics";
import { headingAt, lateralOffset } from "./track";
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
};

export function createAiState(skill: number, rng: () => number): AiState {
  return {
    skill: clamp(skill, 0, 1),
    laneOffset: (rng() - 0.5) * 6,
    wobblePhase: rng() * Math.PI * 2,
    stuckTime: 0,
    recoverTime: 0,
    recoverSteer: 0,
    lane: 0,
    passSide: 0,
    passTime: 0,
    passCooldown: 0,
    inCorner: false,
    mistakeTime: 0,
    mistakeKind: "lateBrake",
    mistakeSteer: 0,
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

/**
 * Picks the line for this tick: own preferred lane, or pass / defend
 * against nearby cars. Returns metres left of the centreline.
 */
function chooseLane(world: World, r: Racer, ai: AiState, wobble: number, dt: number): number {
  const t = world.track;
  const T = aiTuning;
  const hw = t.hw[r.nearest];
  const room = Math.max(0, hw - 2.5);
  const mySpeed = Math.hypot(r.state.vx, r.state.vy);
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
    if (gap > 0 && gap < T.passRange && Math.abs(lat - ai.lane) < T.passWidth + (ai.passSide ? 3 : 0)) {
      const oSpeed = Math.hypot(o.state.vx, o.state.vy);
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
      if ((ai.passSide > 0 ? leftRoom : rightRoom) < T.passGap - 1) ai.passSide = -ai.passSide;
      ai.passTime = 0;
    }
    ai.passTime += dt;
    if (ai.passTime > T.passGiveUp) {
      ai.passSide = 0;
      ai.passCooldown = 2;
    } else {
      return clamp(ahead.lat + ai.passSide * T.passGap, -room, room);
    }
  } else if (!ahead) {
    ai.passSide = 0;
  }

  if (behind && inside) return clamp(inside * room * (0.3 + 0.3 * ai.skill), -room, room);
  return clamp(ai.laneOffset + wobble, -room, room);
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
  const speed = Math.hypot(s.vx, s.vy);

  // Stuck handling: back off, then reset if hopeless.
  if (world.phase === "racing" && speed < 1.5) ai.stuckTime += dt;
  else ai.stuckTime = Math.max(0, ai.stuckTime - dt * 2);
  if (ai.stuckTime > 6) {
    resetRacer(world, r);
    ai.stuckTime = 0;
    ai.recoverTime = 0;
    return { ...NO_INPUT };
  }
  if (ai.recoverTime > 0) {
    ai.recoverTime -= dt;
    return { throttle: false, brake: true, steer: ai.recoverSteer, item: false };
  }

  const lookDist = 6 + speed * (0.35 + 0.25 * ai.skill);
  const ahead = (r.nearest + Math.round(lookDist / t.spacing)) % t.count;
  const wobble = Math.sin(world.time * 0.7 + ai.wobblePhase) * (1 - ai.skill) * 3;
  const wanted = chooseLane(world, r, ai, wobble, dt);
  const maxStep = aiTuning.laneSpeed * dt;
  ai.lane += clamp(wanted - ai.lane, -maxStep, maxStep);
  const lane = clamp(ai.lane, -t.hw[ahead] + 2.5, t.hw[ahead] - 2.5);
  const tx = t.xs[ahead] + t.nx[ahead] * lane;
  const ty = t.ys[ahead] + t.ny[ahead] * lane;
  const toTarget = Math.atan2(ty - s.y, tx - s.x);

  let desired = toTarget;
  if (speed > 4) {
    const velDir = Math.atan2(s.vy, s.vx);
    const err = angleDiff(toTarget, velDir);
    desired = toTarget + clamp(err * 1.2, -1.1, 1.1);
  }
  const headErr = angleDiff(desired, s.heading);
  const steer: -1 | 0 | 1 = headErr > 0.06 ? 1 : headErr < -0.06 ? -1 : 0;

  if (ai.stuckTime > 1.2) {
    ai.recoverTime = 0.9;
    ai.recoverSteer = headErr > 0 ? -1 : 1;
    ai.stuckTime = 0.4;
  }

  const turn = upcomingTurn(world, r.nearest, 10 + speed * 1.3);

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
  const targetSpeed = top * clamp(1.2 - turn * 0.75 * caution, 0.42, 1);

  const sideways = speed > 3 ? Math.abs(angleDiff(s.heading, Math.atan2(s.vy, s.vx))) : 0;
  const throttle = speed < targetSpeed && Math.abs(headErr) < 2.2;
  const brake = (speed > targetSpeed + 5 && speed > 12) || (sideways > 1.3 && speed > 20);
  return { throttle, brake, steer, item: false };
}
