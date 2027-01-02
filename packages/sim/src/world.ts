import { datan2, dcos, dhypot, dsin } from "./dmath";
import { collideBodies, collideCircle, collideSegment, unwedge, type StaticCircle } from "./collision";
import { carBody, carHitbox } from "./hitbox";
import { collideCarProp, collideDynPair, collideCarPinned, collideDynStatic, createDynProps, dynCircles, stepDynProp, type DynProp } from "./dynamics";
import { carParams, NO_TUNING, type CarDef, type CarParams, type CarTuning } from "./car";
import { clamp, mulberry32, segmentsIntersect } from "./math";
import { NO_INPUT, stepCar, SURFACES, type CarState, type Input, type SurfaceId } from "./physics";
import { deadEndAt, hasPitLane, headingAt, islandRanges, lateralOffset, nearestSample, projectOnPath, shortcutAt, shortcutToMain, zoneAt, type Track, type ZoneLook } from "./track";
import { computeAiInput, createAiState, type AiState } from "./ai";
import { walkDynProp } from "./walk";

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const COUNTDOWN_SECONDS = 3;
/** Collision rounds per tick (cars, then walls and props). */
const COLLISION_ROUNDS = 3;

export interface RacerSetup {
  name: string;
  isPlayer: boolean;
  car: CarDef;
  color: number;
  tuning?: CarTuning;
  /** 0..1, only for computer drivers. */
  aiSkill?: number;
  /** Has not found the track's treasure yet. */
  treasure?: boolean;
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
  /** Driving against the race direction (with a short delay so a spin does not trigger it). */
  wrongWay: boolean;
  /** Seconds the car has been pointing the wrong way (or the right way again). */
  wrongTime: number;
  /** 0..1: how full the tank is. Only races with a fuel stop use it up. */
  fuel: number;
  /** The treasure in the blind alley still lies there for this driver. */
  treasure: boolean;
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

/** The fuel stop: a drive through the pit lane, without halting. */
export const fuelTuning = {
  /** Laps a full tank lasts. With 4 laps to go, one stop after any of the first three is enough. */
  laps: 3.3,
  /** The last bit of the tank (0..1): the engine fades. */
  reserve: 0.03,
  /** What is left of the top speed without fuel. */
  emptySpeed: 0.5,
  /** The tank is full after this share of the pit lane's length. */
  refill: 0.6,
};

/** So near to the car's centre a treasure is picked up (metres). */
const TREASURE_REACH = 2.6;

export type WorldPhase = "countdown" | "racing" | "done";

export interface WorldEvent {
  type: "impact" | "lap" | "finish" | "go" | "treasure";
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
  /** Same seed, same race: what the dice and the animals go by. */
  seed: number;
  rng: () => number;
  events: WorldEvent[];
  finishOrder: number[];
  rubberBand: number;
  /** Tanks run empty and the pit lane is open to fill them. Otherwise it is closed. */
  fuelStop: boolean;
  /** Loose objects (marbles, blocks, ...): they start where the track puts them every race. */
  props: DynProp[];
  /** Obstacles on the road for the computer drivers: fixed islands plus wherever loose things lie now. */
  islands: StaticCircle[];
  blocked: ([number, number][] | null)[];
  /**
   * The online client looks ahead with this world between two server snapshots:
   * no computer drivers, no laps, no finish. Those come from the server.
   */
  predicted: boolean;
}

export interface WorldOptions {
  track: Track;
  racers: RacerSetup[];
  totalLaps: number;
  seed?: number;
  /** 0 = off, 1 = normal catch-up help for computer drivers. */
  rubberBand?: number;
  /** A race with a fuel stop, if the track has a pit lane. */
  fuelStop?: boolean;
  /** Skip the countdown (tests). */
  skipCountdown?: boolean;
}

/** Metres between grid rows (enough for the longest fully tuned car). */
export const GRID_ROW_GAP = 8;
/** Distance from the start line back to the pole car's centre. */
const GRID_FIRST = 7;

export interface GridSlot {
  x: number;
  y: number;
  heading: number;
  /** Unit vectors along the road and to the left there. */
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  /** Half the lane width a slot gets. */
  halfLane: number;
}

/**
 * Formula-1 style grid: two columns, pole on the left, the right column half
 * a row further back. Positions are interpolated along the centreline, so the
 * stagger is exact, not snapped to samples.
 */
export function gridSlots(track: Track, count: number): GridSlot[] {
  const out: GridSlot[] = [];
  for (let slot = 0; slot < count; slot++) {
    const back = GRID_FIRST + (slot / 2) * GRID_ROW_GAP;
    const left = slot % 2 === 0;
    // Distance along the loop, counted backwards from the start (sample 0).
    let target = track.length - back;
    while (target < 0) target += track.length;
    let i = 0;
    while (i < track.count - 1 && track.s[i + 1] <= target) i++;
    const j = (i + 1) % track.count;
    const segLen = (j === 0 ? track.length : track.s[j]) - track.s[i] || 1;
    const u = Math.max(0, Math.min(1, (target - track.s[i]) / segLen));
    const lerp = (a: Float64Array) => a[i] + (a[j] - a[i]) * u;
    const cx = lerp(track.xs);
    const cy = lerp(track.ys);
    let tx = lerp(track.tx);
    let ty = lerp(track.ty);
    const tl = dhypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const nx = -ty;
    const ny = tx;
    const hw = lerp(track.hw);
    const side = (left ? 1 : -1) * Math.min(4, hw * 0.45);
    out.push({ x: cx + nx * side, y: cy + ny * side, heading: datan2(ty, tx), tx, ty, nx, ny, halfLane: Math.min(2.2, hw * 0.4) });
  }
  return out;
}

export function createWorld(opts: WorldOptions): World {
  const seed = opts.seed ?? 1;
  const rng = mulberry32(seed);
  const boxes = opts.racers.map((setup) => carHitbox(setup.car.shape, setup.tuning ?? NO_TUNING));
  const slots = gridSlots(opts.track, opts.racers.length);
  const racers: Racer[] = opts.racers.map((setup, id) => {
    const slot = slots[id];
    const params = carParams(setup.car, setup.tuning ?? NO_TUNING);
    const state: CarState = carBody(slot.x, slot.y, slot.heading, boxes[id], params.mass);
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
      wrongWay: false,
      wrongTime: 0,
      fuel: 1,
      treasure: (setup.treasure ?? false) && opts.track.deadEnds.length > 0,
    };
  });
  const props = createDynProps(opts.track);
  const world: World = {
    track: opts.track,
    racers,
    totalLaps: opts.totalLaps,
    phase: opts.skipCountdown ? "racing" : "countdown",
    time: opts.skipCountdown ? 0 : -COUNTDOWN_SECONDS,
    tick: 0,
    seed,
    rng,
    events: [],
    finishOrder: [],
    rubberBand: opts.rubberBand ?? 1,
    fuelStop: (opts.fuelStop ?? false) && hasPitLane(opts.track.def),
    props,
    islands: opts.track.islands,
    blocked: opts.track.blocked,
    predicted: false,
  };
  refreshObstacles(world);
  return world;
}

/** How often the computer drivers re-check where loose objects lie (ticks). */
const OBSTACLE_REFRESH = 30;

/** Fixed islands plus loose objects that currently lie on (or next to) the road. */
function refreshObstacles(world: World): void {
  const t = world.track;
  const loose: StaticCircle[] = [];
  for (const d of world.props) {
    const i = nearestSample(t, d.x, d.y);
    if (dhypot(d.x - t.xs[i], d.y - t.ys[i]) > t.hw[i] + d.radius + 1) continue;
    loose.push(...dynCircles(d));
  }
  world.islands = loose.length ? [...t.islands, ...loose] : t.islands;
  world.blocked = loose.length ? islandRanges(t, world.islands) : t.blocked;
}

/** Raw slipstream for `r` this tick: a car close ahead, roughly in its wake. */
function rawDraft(world: World, r: Racer): number {
  const s = r.state;
  const speed = dhypot(s.vx, s.vy);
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

/** Puts a car back on the centreline at its nearest point, facing forward: on a detour that of the detour, not of the main road far away. Nor is it a way out of the pit lane. */
export function resetRacer(world: World, r: Racer): void {
  const t = world.track;
  const on = r.shortcut >= 0 ? t.shortcuts[r.shortcut] : null;
  const side = on && (on.def.detour || on.def.pit) ? on : null;
  if (side) {
    // Out of a blind alley: back to where it branches off.
    const k = deadEndAt(t, r.state.x, r.state.y)?.sample ?? projectOnPath(side, r.state.x, r.state.y).i;
    Object.assign(r.state, { x: side.xs[k], y: side.ys[k], vx: 0, vy: 0, heading: datan2(side.ty[k], side.tx[k]), spin: 0 });
    r.prev = { x: r.state.x, y: r.state.y, heading: r.state.heading };
    r.wrongWay = false;
    r.wrongTime = 0;
    return;
  }
  const i = r.nearest;
  // Next to an island instead of on top of it.
  let off = 0;
  for (const [lo, hi] of world.blocked[i] ?? []) {
    if (off < lo || off > hi) continue;
    const room = t.hw[i] - 2;
    off = room - hi > lo + room ? Math.min(room, hi + 0.5) : Math.max(-room, lo - 0.5);
  }
  r.state.x = t.xs[i] + t.nx[i] * off;
  r.state.y = t.ys[i] + t.ny[i] * off;
  r.state.vx = 0;
  r.state.vy = 0;
  r.state.heading = headingAt(t, i);
  r.state.spin = 0;
  r.prev = { x: r.state.x, y: r.state.y, heading: r.state.heading };
  r.shortcut = -1;
  r.wrongWay = false;
  r.wrongTime = 0;
}

/** Wrong-way warning knobs. */
export const wrongWayTuning = {
  /** Heading · track direction below this counts as facing backwards. */
  facing: -0.3,
  minSpeed: 3,
  /** Seconds facing backwards before the warning shows. */
  onAfter: 0.7,
  /** Seconds facing forward again before it goes away. */
  offAfter: 0.3,
};

/**
 * Sets `wrongWay` when the car is driving nose-first against the race
 * direction for a moment. Reversing with the nose forward does not count.
 */
function updateWrongWay(world: World, r: Racer, dt: number): void {
  const t = world.track;
  // A blind alley has no right direction.
  if (r.shortcut >= 0 && deadEndAt(t, r.state.x, r.state.y)) {
    r.wrongWay = false;
    r.wrongTime = 0;
    return;
  }
  let tx: number;
  let ty: number;
  if (r.shortcut >= 0) {
    const sc = t.shortcuts[r.shortcut];
    const q = projectOnPath(sc, r.state.x, r.state.y);
    tx = sc.tx[q.i];
    ty = sc.ty[q.i];
  } else {
    tx = t.tx[r.nearest];
    ty = t.ty[r.nearest];
  }
  const s = r.state;
  const facing = dcos(s.heading) * tx + dsin(s.heading) * ty;
  const forwardSpeed = s.vx * dcos(s.heading) + s.vy * dsin(s.heading);
  const W = wrongWayTuning;
  const backwards = facing < W.facing && forwardSpeed > W.minSpeed;
  // Count how long the opposite of the current state has been true.
  if (r.wrongWay ? facing > 0 : backwards) {
    r.wrongTime += dt;
    if (r.wrongTime >= (r.wrongWay ? W.offAfter : W.onAfter)) {
      r.wrongWay = !r.wrongWay;
      r.wrongTime = 0;
    }
  } else {
    r.wrongTime = 0;
  }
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
  const blind = deadEndAt(t, r.state.x, r.state.y);
  if (blind) {
    // Still where it branches off, however far in: nearest and progress stay.
    r.shortcut = blind.side;
    // No road anywhere.
    r.scLat = 0;
    r.scHalf = -1;
    return;
  }
  r.shortcut = -1;
  r.nearest = nearestSample(t, r.state.x, r.state.y, r.nearest);
}

/** Catch-up help goes by the gap in laps. On a very long lap it goes by this many metres instead, or it would hardly be felt. */
const CATCH_UP_LENGTH = 2600;

/** Progress in metres along the race (for ranking and catch-up). */
export function raceProgress(world: World, r: Racer): number {
  const t = world.track;
  if (r.finished) return Infinity;
  // Beside a detour the gates are too far apart to go by.
  if (t.shortcuts.some((s) => s.def.detour)) return driven(world, r);
  const gate = t.gates[r.nextGate];
  let toGate = t.s[gate.sample] - t.s[r.nearest];
  if (toGate < -t.length / 2) toGate += t.length;
  if (toGate > t.length / 2) toGate -= t.length;
  // Each passed gate is worth one sector; within a sector, closer to the next gate is better.
  const sector = t.length / t.gates.length;
  return r.gatesPassed * sector - toGate;
}

/** Metres a car has driven since the start line, negative on the grid. Even across the line, unlike gate counting. */
export function driven(w: World, r: Racer): number {
  const t = w.track;
  let s = t.s[r.nearest];
  // The next gate tells which side of the line it is on.
  if (r.nextGate === 0 && s < t.length / 2) s += t.length;
  if (r.nextGate === 1 && s > t.length / 2) s -= t.length;
  return (r.lap === 0 ? -t.length : (r.lap - 1) * t.length) + s;
}

/** Metres the car can still drive before the engine fades. */
export function fuelRange(world: World, r: Racer): number {
  const T = fuelTuning;
  return Math.max(0, r.fuel - T.reserve) * T.laps * world.track.length;
}

/** Whether the tank does not last to the finish: there is still a stop to make. */
export function needsFuel(world: World, r: Racer): boolean {
  return world.fuelStop && !r.finished && fuelRange(world, r) < world.totalLaps * world.track.length - driven(world, r);
}

/** Burns fuel by the metre and fills the tank in the pit lane. */
function updateFuel(world: World, r: Racer, dt: number): void {
  const T = fuelTuning;
  const metres = dhypot(r.state.vx, r.state.vy) * dt;
  const side = r.shortcut >= 0 ? world.track.shortcuts[r.shortcut] : null;
  if (side?.def.pit) r.fuel = Math.min(1, r.fuel + metres / (T.refill * side.length));
  else r.fuel = Math.max(0, r.fuel - metres / (T.laps * world.track.length));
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

/** Picks up the treasure when the car touches it. */
function findTreasure(world: World, r: Racer): void {
  if (!r.treasure || r.finished) return;
  if (!world.track.deadEnds.some(({ def: { treasure: [x, y] } }) => dhypot(r.state.x - x, r.state.y - y) < TREASURE_REACH)) return;
  r.treasure = false;
  world.events.push({ type: "treasure", racer: r.id });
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
    const driverless = !world.predicted && (r.ai !== null || r.autopilot);
    if (driverless) {
      if (!r.ai) r.ai = createAiState(0.7, world.rng);
      r.input = computeAiInput(world, r, r.ai);
    } else {
      r.input = inputs[r.id] ?? NO_INPUT;
    }

    r.speedMul = 1;
    if (r.ai && !r.isPlayer && humanProgress !== null && world.rubberBand > 0) {
      const gap = (humanProgress - raceProgress(world, r)) / Math.min(t.length, CATCH_UP_LENGTH);
      r.speedMul = 1 + clamp(gap * 0.35, -0.06, 0.08) * world.rubberBand;
    }

    const T = raceTuning;
    const raw = drafts[r.id];
    r.draft = raw > r.draft ? Math.min(raw, r.draft + dt / T.draftRise) : Math.max(raw, r.draft - dt * 3);
    r.speedMul *= 1 + T.draftBoost * r.draft;
    if (world.fuelStop) {
      if (!r.finished) updateFuel(world, r, dt);
      r.speedMul *= fuelTuning.emptySpeed + (1 - fuelTuning.emptySpeed) * Math.min(1, r.fuel / fuelTuning.reserve);
    }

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
      const flour = r.coat.look === "flour" || r.coat.look === "sand";
      r.coat.amount = Math.max(0, r.coat.amount - dt / (flour ? T.coatFlourTime : T.coatSlickTime));
      const loss = (flour ? T.coatFlourGrip : T.coatSlickGrip) * r.coat.amount;
      surf = { ...surf, grip: surf.grip * (1 - loss) };
      if (r.coat.amount === 0) r.coat.look = null;
    }
    stepCar(r.state, r.input, r.params, surf, dt, r.speedMul, r.shortcut >= 0 ? t.shortcuts[r.shortcut].def.pit?.speedLimit : undefined);
  }

  for (const d of world.props) {
    walkDynProp(d, t, world.seed, world.tick, dt);
    stepDynProp(d, dt);
  }

  // Collisions, a few rounds so a bunched-up field settles: car vs car, then
  // every car against barriers and props (a push never ends inside a wall).
  const impacts = new Array<number>(world.racers.length).fill(0);
  const grid = world.fuelStop ? t.grid : t.closedGrid;
  const near = world.racers.map((r) => grid.query(r.state.x, r.state.y, r.state.radius + 3));
  for (let round = 0; round < COLLISION_ROUNDS; round++) {
    for (let i = 0; i < world.racers.length; i++) {
      for (let j = i + 1; j < world.racers.length; j++) {
        const impact = collideBodies(world.racers[i].state, world.racers[j].state);
        impacts[i] = Math.max(impacts[i], impact);
        impacts[j] = Math.max(impacts[j], impact);
      }
    }
    world.racers.forEach((r, i) => {
      for (const d of world.props) {
        // A marble barely shakes the car; a heavy present does.
        const hit = collideCarProp(r.state, d) * Math.min(1, d.mass / r.state.mass);
        impacts[i] = Math.max(impacts[i], hit);
      }
      for (const c of near[i].circles) impacts[i] = Math.max(impacts[i], collideCircle(r.state, c));
      for (const w of near[i].walls) impacts[i] = Math.max(impacts[i], collideSegment(r.state, w));
    });
  }
  // Loose objects bump into each other, the barriers and fixed things.
  for (let i = 0; i < world.props.length; i++)
    for (let j = i + 1; j < world.props.length; j++) collideDynPair(world.props[i], world.props[j]);
  for (const d of world.props) {
    if (!collideDynStatic(grid, d)) continue;
    world.racers.forEach((r, i) => {
      const hit = collideCarPinned(r.state, d);
      if (!hit) return;
      impacts[i] = Math.max(impacts[i], hit);
      // Being pushed off it never ends inside a barrier.
      for (const w of near[i].walls) collideSegment(r.state, w);
    });
  }
  unwedge(world.racers.map((r) => r.state), near);
  if (world.tick % OBSTACLE_REFRESH === 0) refreshObstacles(world);
  world.racers.forEach((r, i) => {
    if (impacts[i] > 3) world.events.push({ type: "impact", racer: r.id, strength: impacts[i] });
  });

  for (const r of world.racers) {
    locate(world, r);
    updateWrongWay(world, r, dt);
    if (!r.finished && !world.predicted) checkGates(world, r, r.prev.x, r.prev.y);
    if (!world.predicted) findTreasure(world, r);
  }

  updateRanking(world);
  if (!world.predicted && world.racers.every((r) => r.finished)) world.phase = "done";
}
