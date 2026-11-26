import { collideBodies, collideCircle, collideSegment } from "./collision";
import { carParams, NO_TUNING, type CarDef, type CarParams, type CarTuning } from "./car";
import { clamp, mulberry32, segmentsIntersect } from "./math";
import { NO_INPUT, stepCar, SURFACES, type CarState, type Input, type SurfaceId } from "./physics";
import { headingAt, lateralOffset, nearestSample, shortcutAt, shortcutToMain, zoneAt, type Track, type ZoneLook } from "./track";
import { computeAiInput, createAiState, type AiState } from "./ai";

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const COUNTDOWN_SECONDS = 3;

export interface RacerSetup {
  name: string;
  isPlayer: boolean;
  car: CarDef;
  color: number;
  tuning?: CarTuning;
  /** 0..1, only for computer drivers. */
  aiSkill?: number;
}

export interface Racer {
  id: number;
  name: string;
  isPlayer: boolean;
  car: CarDef;
  color: number;
  /** Tuning the car was built with (the client shows it on the model). */
  tuning: CarTuning;
  params: CarParams;
  state: CarState;
  /** Previous tick, for render interpolation. */
  prev: { x: number; y: number; heading: number };
  input: Input;
  nearest: number;
  onRoad: boolean;
  /** What the car is currently driving on. */
  surface: SurfaceId;
  nextGate: number;
  /** Count of correctly passed gates since the start. */
  gatesPassed: number;
  /** 0 before crossing the start line, then 1, 2, ... */
  lap: number;
  lapStart: number;
  lapTimes: number[];
  bestLap: number;
  finished: boolean;
  finishTime: number;
  place: number;
  ai: AiState | null;
  /** True after finishing: the computer takes over the player's car. */
  autopilot: boolean;
  speedMul: number;
  /** 0..1: how much slipstream the car is getting from someone ahead. */
  draft: number;
  /** What the tyres picked up from a puddle or flour heap (fades after leaving it). */
  coat: TyreCoat;
  /** Index of the side road the car is on, or -1 on the main road. */
  shortcut: number;
  /** On a side road: lateral offset and half-width there. */
  scLat: number;
  scHalf: number;
}

export interface TyreCoat {
  look: ZoneLook | null;
  amount: number;
}

/** Slipstream and tyre-coat knobs (debug panel). */
export const raceTuning = {
  draftRange: 18,
  draftMinRange: 4,
  draftWidth: 2.2,
  draftBoost: 0.08,
  /** Seconds to build up full slipstream. */
  draftRise: 0.6,
  /** Grip lost right after leaving a slick puddle (fades out). */
  coatSlickGrip: 0.45,
  coatSlickTime: 1.5,
  coatFlourGrip: 0.15,
  coatFlourTime: 2.5,
};

export type WorldPhase = "countdown" | "racing" | "done";

export interface WorldEvent {
  type: "impact" | "lap" | "finish" | "go";
  racer: number;
  strength?: number;
}

export interface World {
  track: Track;
  racers: Racer[];
  totalLaps: number;
  phase: WorldPhase;
  /** Seconds since GO (negative during countdown). */
  time: number;
  tick: number;
  rng: () => number;
  events: WorldEvent[];
  finishOrder: number[];
  rubberBand: number;
}

export interface WorldOptions {
  track: Track;
  racers: RacerSetup[];
  totalLaps: number;
  seed?: number;
  /** 0 = off, 1 = normal catch-up help for computer drivers. */
  rubberBand?: number;
  /** Skip the countdown (tests). */
  skipCountdown?: boolean;
}

/** Grid slots behind the start line, two per row. */
function gridSlot(track: Track, slot: number): { x: number; y: number; heading: number } {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 7 + row * 8;
  const i = (track.count - Math.round(back / track.spacing) + track.count) % track.count;
  const side = (col === 0 ? 1 : -1) * Math.min(4, track.hw[i] * 0.45);
  return {
    x: track.xs[i] + track.nx[i] * side,
    y: track.ys[i] + track.ny[i] * side,
    heading: headingAt(track, i),
  };
}

export function createWorld(opts: WorldOptions): World {
  const rng = mulberry32(opts.seed ?? 1);
  const racers: Racer[] = opts.racers.map((setup, id) => {
    const slot = gridSlot(opts.track, id);
    const params = carParams(setup.car, setup.tuning ?? NO_TUNING);
    const state: CarState = {
      x: slot.x,
      y: slot.y,
      vx: 0,
      vy: 0,
      heading: slot.heading,
      radius: params.radius,
      mass: params.mass,
    };
    return {
      id,
      name: setup.name,
      isPlayer: setup.isPlayer,
      car: setup.car,
      color: setup.color,
      tuning: setup.tuning ?? NO_TUNING,
      params,
      state,
      prev: { x: state.x, y: state.y, heading: state.heading },
      input: { ...NO_INPUT },
      nearest: nearestSample(opts.track, state.x, state.y),
      onRoad: true,
      surface: "road",
      nextGate: 0,
      gatesPassed: 0,
      lap: 0,
      lapStart: 0,
      lapTimes: [],
      bestLap: Infinity,
      finished: false,
      finishTime: 0,
      place: id + 1,
      ai: setup.isPlayer ? null : createAiState(setup.aiSkill ?? 0.6, rng),
      autopilot: false,
      speedMul: 1,
      draft: 0,
      coat: { look: null, amount: 0 },
      shortcut: -1,
      scLat: 0,
      scHalf: 0,
    };
  });
  return {
    track: opts.track,
    racers,
    totalLaps: opts.totalLaps,
    phase: opts.skipCountdown ? "racing" : "countdown",
    time: opts.skipCountdown ? 0 : -COUNTDOWN_SECONDS,
    tick: 0,
    rng,
    events: [],
    finishOrder: [],
    rubberBand: opts.rubberBand ?? 1,
  };
}

/** Raw slipstream for `r` this tick: a car close ahead, roughly in its wake. */
function rawDraft(world: World, r: Racer): number {
  const s = r.state;
  const speed = Math.hypot(s.vx, s.vy);
  if (speed < 10) return 0;
  const dx = s.vx / speed;
  const dy = s.vy / speed;
  const T = raceTuning;
  let best = 0;
  for (const o of world.racers) {
    if (o === r) continue;
    const ox = o.state.x - s.x;
    const oy = o.state.y - s.y;
    const along = ox * dx + oy * dy;
    if (along < T.draftMinRange || along > T.draftRange) continue;
    if (Math.abs(ox * dy - oy * dx) > T.draftWidth) continue;
    best = Math.max(best, 1 - along / T.draftRange);
  }
  return best;
}

/** Puts a car back on the centreline at its nearest point, facing forward. */
export function resetRacer(world: World, r: Racer): void {
  const t = world.track;
  const i = r.nearest;
  // Next to an island instead of on top of it.
  let off = 0;
  for (const [lo, hi] of t.blocked[i] ?? []) {
    if (off < lo || off > hi) continue;
    const room = t.hw[i] - 2;
    off = room - hi > lo + room ? Math.min(room, hi + 0.5) : Math.max(-room, lo - 0.5);
  }
  r.state.x = t.xs[i] + t.nx[i] * off;
  r.state.y = t.ys[i] + t.ny[i] * off;
  r.state.vx = 0;
  r.state.vy = 0;
  r.state.heading = headingAt(t, i);
  r.prev = { x: r.state.x, y: r.state.y, heading: r.state.heading };
  r.shortcut = -1;
}

/** Updates where on the track a car is: nearest main sample, or progress along a side road. */
function locate(world: World, r: Racer): void {
  const t = world.track;
  const sc = shortcutAt(t, r.state.x, r.state.y, r.nearest);
  if (sc) {
    r.shortcut = sc.sc.index;
    r.scLat = sc.lat;
    const k = Math.min(sc.sc.count - 1, Math.round(sc.u * (sc.sc.count - 1)));
    r.scHalf = sc.sc.hw[k];
    // Progress only moves forward while on the side road.
    const mapped = shortcutToMain(t, sc.sc, sc.u);
    const ahead = (r.nearest - mapped + t.count) % t.count;
    if (!(ahead > 0 && ahead <= sc.sc.span)) r.nearest = mapped;
    return;
  }
  r.shortcut = -1;
  r.nearest = nearestSample(t, r.state.x, r.state.y, r.nearest);
}

/** Progress in metres along the race (for ranking and catch-up). */
export function raceProgress(world: World, r: Racer): number {
  const t = world.track;
  if (r.finished) return Infinity;
  const gate = t.gates[r.nextGate];
  let toGate = t.s[gate.sample] - t.s[r.nearest];
  if (toGate < -t.length / 2) toGate += t.length;
  if (toGate > t.length / 2) toGate -= t.length;
  // Each passed gate is worth one sector; within a sector, closer to the next gate is better.
  const sector = t.length / t.gates.length;
  return r.gatesPassed * sector - toGate;
}

function updateRanking(world: World): void {
  const order = [...world.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return raceProgress(world, b) - raceProgress(world, a);
  });
  order.forEach((r, i) => (r.place = i + 1));
}

function checkGates(world: World, r: Racer, fromX: number, fromY: number): void {
  const t = world.track;
  const gate = t.gates[r.nextGate];
  const mx = r.state.x - fromX;
  const my = r.state.y - fromY;
  if (mx * t.tx[gate.sample] + my * t.ty[gate.sample] <= 0) return;
  if (!segmentsIntersect({ x: fromX, y: fromY }, r.state, gate.a, gate.b)) return;

  r.gatesPassed++;
  const crossedStart = r.nextGate === 0;
  r.nextGate = (r.nextGate + 1) % t.gates.length;
  if (!crossedStart) return;

  if (r.lap > 0) {
    const lapTime = world.time - r.lapStart;
    r.lapTimes.push(lapTime);
    r.bestLap = Math.min(r.bestLap, lapTime);
  }
  r.lap++;
  r.lapStart = world.time;
  if (r.lap > world.totalLaps) {
    r.finished = true;
    r.finishTime = world.time;
    r.lap = world.totalLaps;
    world.finishOrder.push(r.id);
    world.events.push({ type: "finish", racer: r.id });
    if (r.isPlayer) r.autopilot = true;
  } else if (r.lap > 1) {
    world.events.push({ type: "lap", racer: r.id });
  }
}

/**
 * One fixed simulation tick. `inputs` holds inputs for human-driven racers
 * (keyed by racer id); computer drivers produce their own.
 */
export function stepWorld(world: World, inputs: Record<number, Input>, dt = DT): void {
  world.events.length = 0;
  world.tick++;
  const t = world.track;

  for (const r of world.racers) {
    r.prev.x = r.state.x;
    r.prev.y = r.state.y;
    r.prev.heading = r.state.heading;
  }

  if (world.phase === "countdown") {
    const before = world.time;
    world.time += dt;
    if (before < 0 && world.time >= 0) {
      world.phase = "racing";
      world.time = 0;
      for (const r of world.racers) r.lapStart = 0;
      world.events.push({ type: "go", racer: -1 });
    }
    return;
  }

  world.time += dt;

  // Catch-up help for computer drivers relative to the leading human.
  const humans = world.racers.filter((r) => r.isPlayer && !r.finished);
  const humanProgress = humans.length ? Math.max(...humans.map((r) => raceProgress(world, r))) : null;

  // Slipstream from the positions at the start of the tick (order-independent).
  const drafts = world.racers.map((r) => rawDraft(world, r));

  for (const r of world.racers) {
    const driverless = r.ai !== null || r.autopilot;
    if (driverless) {
      if (!r.ai) r.ai = createAiState(0.7, world.rng);
      r.input = computeAiInput(world, r, r.ai);
    } else {
      r.input = inputs[r.id] ?? NO_INPUT;
    }

    r.speedMul = 1;
    if (r.ai && !r.isPlayer && humanProgress !== null && world.rubberBand > 0) {
      const gap = (humanProgress - raceProgress(world, r)) / t.length;
      r.speedMul = 1 + clamp(gap * 0.35, -0.06, 0.08) * world.rubberBand;
    }

    const T = raceTuning;
    const raw = drafts[r.id];
    r.draft = raw > r.draft ? Math.min(raw, r.draft + dt / T.draftRise) : Math.max(raw, r.draft - dt * 3);
    r.speedMul *= 1 + T.draftBoost * r.draft;

    const offroad = t.def.offroad ?? "grass";
    let roadSurface: SurfaceId = "road";
    if (r.shortcut >= 0) {
      r.onRoad = Math.abs(r.scLat) <= r.scHalf + 0.6;
      roadSurface = t.shortcuts[r.shortcut].surface;
    } else {
      const lat = Math.abs(lateralOffset(t, r.nearest, r.state.x, r.state.y));
      r.onRoad = lat <= t.hw[r.nearest] + 0.6;
    }
    const zone = t.zones.length ? zoneAt(t, r.state.x, r.state.y) : null;
    r.surface = zone ? zone.surface : r.onRoad ? roadSurface : offroad;
    let surf = SURFACES[r.surface];
    if (zone && (zone.surface === "slick" || zone.surface === "flour")) {
      r.coat.look = zone.look;
      r.coat.amount = 1;
    } else if (r.coat.amount > 0) {
      const flour = r.coat.look === "flour";
      r.coat.amount = Math.max(0, r.coat.amount - dt / (flour ? T.coatFlourTime : T.coatSlickTime));
      const loss = (flour ? T.coatFlourGrip : T.coatSlickGrip) * r.coat.amount;
      surf = { ...surf, grip: surf.grip * (1 - loss) };
      if (r.coat.amount === 0) r.coat.look = null;
    }
    stepCar(r.state, r.input, r.params, surf, dt, r.speedMul);
  }

  // Collisions: props and barriers, then car vs car.
  for (const r of world.racers) {
    const near = t.grid.query(r.state.x, r.state.y, r.state.radius + 2);
    let impact = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (const c of near.circles) impact = Math.max(impact, collideCircle(r.state, c));
      for (const w of near.walls) impact = Math.max(impact, collideSegment(r.state, w));
    }
    if (impact > 3) world.events.push({ type: "impact", racer: r.id, strength: impact });
  }
  for (let i = 0; i < world.racers.length; i++) {
    for (let j = i + 1; j < world.racers.length; j++) {
      const a = world.racers[i];
      const b = world.racers[j];
      const impact = collideBodies(a.state, b.state);
      if (impact > 3) {
        world.events.push({ type: "impact", racer: a.id, strength: impact });
        world.events.push({ type: "impact", racer: b.id, strength: impact });
      }
    }
  }

  for (const r of world.racers) {
    locate(world, r);
    if (!r.finished) checkGates(world, r, r.prev.x, r.prev.y);
  }

  updateRanking(world);
  if (world.racers.every((r) => r.finished)) world.phase = "done";
}
