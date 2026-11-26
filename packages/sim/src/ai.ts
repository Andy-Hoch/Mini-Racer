import { angleDiff, clamp } from "./math";
import { NO_INPUT, type Input } from "./physics";
import { headingAt } from "./track";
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
}

export function createAiState(skill: number, rng: () => number): AiState {
  return {
    skill: clamp(skill, 0, 1),
    laneOffset: (rng() - 0.5) * 6,
    wobblePhase: rng() * Math.PI * 2,
    stuckTime: 0,
    recoverTime: 0,
    recoverSteer: 0,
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
  const lane = clamp(ai.laneOffset + wobble, -t.hw[ahead] + 2.5, t.hw[ahead] - 2.5);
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
  const caution = 1.15 - ai.skill * 0.35;
  const top = r.params.maxSpeed * r.speedMul;
  const targetSpeed = top * clamp(1.2 - turn * 0.75 * caution, 0.42, 1);

  const sideways = speed > 3 ? Math.abs(angleDiff(s.heading, Math.atan2(s.vy, s.vx))) : 0;
  const throttle = speed < targetSpeed && Math.abs(headErr) < 2.2;
  const brake = (speed > targetSpeed + 5 && speed > 12) || (sideways > 1.3 && speed > 20);
  return { throttle, brake, steer, item: false };
}
