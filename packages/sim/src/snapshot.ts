import { createDynProps, type DynProp } from "./dynamics";
import { decodeCommand, encodeCommand } from "./replay";
import type { SurfaceId } from "./physics";
import type { Track, ZoneLook } from "./track";
import type { World, WorldPhase } from "./world";

/**
 * The moving part of a world as bytes, for online races: every car, and the
 * loose objects somebody has touched. Track, cars and tuning are known from
 * the start of the race.
 */

const PHASES: WorldPhase[] = ["countdown", "racing", "done"];
// Both lists are part of the message: new entries only at the end.
const SURFACE_IDS: SurfaceId[] = ["road", "grass", "carpet", "mat", "tiles", "wood", "slick", "flour", "dirt", "sand"];
const LOOKS: (ZoneLook | null)[] = [null, "milk", "coffee", "water", "soap", "flour", "mud", "sand"];

const HEADER = 12;
const CAR = 76;
const PROP = 34;

/** Where loose objects start, per track (never changed). */
const starts = new WeakMap<Track, DynProp[]>();
function startProps(t: Track): DynProp[] {
  let s = starts.get(t);
  if (!s) starts.set(t, (s = createDynProps(t)));
  return s;
}

const touched = (p: DynProp, s: DynProp) => !p.asleep || p.tipped || p.x !== s.x || p.y !== s.y || p.yaw !== s.yaw;

export function writeSnapshot(w: World): Uint8Array {
  const start = startProps(w.track);
  const props = w.props.map((_, i) => i).filter((i) => touched(w.props[i], start[i]));
  const out = new Uint8Array(HEADER + w.racers.length * CAR + props.length * PROP);
  const v = new DataView(out.buffer);
  let o = 0;
  const u8 = (n: number) => v.setUint8(o++, n);
  const u16 = (n: number) => {
    v.setUint16(o, n);
    o += 2;
  };
  const f32 = (n: number) => {
    v.setFloat32(o, n);
    o += 4;
  };
  v.setUint32(o, w.tick);
  o += 4;
  f32(w.time);
  u8(PHASES.indexOf(w.phase));
  u8(w.racers.length);
  u16(props.length);
  for (const r of w.racers) {
    const s = r.state;
    for (const n of [s.x, s.y, s.vx, s.vy, s.heading, s.spin]) f32(n);
    for (const n of [r.lapStart, r.finishTime, r.bestLap, r.lapTimes[r.lapTimes.length - 1] ?? 0]) f32(n);
    for (const n of [r.draft, r.coat.amount, r.scLat, r.scHalf, r.wrongTime, r.fuel]) f32(n);
    u16(r.nearest);
    u16(r.gatesPassed);
    u8(r.nextGate);
    u8(r.lap);
    u8(r.place);
    u8(encodeCommand(r.input));
    u8((r.finished ? 1 : 0) | (r.onRoad ? 2 : 0) | (r.wrongWay ? 4 : 0) | (r.treasure ? 8 : 0));
    u8(r.shortcut + 1);
    u8(SURFACE_IDS.indexOf(r.surface));
    u8(LOOKS.indexOf(r.coat.look));
  }
  for (const i of props) {
    const p = w.props[i];
    u8(i);
    u8((p.tipped ? 1 : 0) | (p.asleep ? 2 : 0));
    for (const n of [p.x, p.y, p.yaw, p.vx, p.vy, p.spin, p.tipDir, p.rolled]) f32(n);
  }
  return out;
}

/** The tick a snapshot shows. */
export function snapshotTick(bytes: Uint8Array): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
}

/** Puts `w` (same track, same racers) into the state of the snapshot. */
export function applySnapshot(w: World, bytes: Uint8Array): void {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  const u8 = () => v.getUint8(o++);
  const u16 = () => v.getUint16((o += 2) - 2);
  const f32 = () => v.getFloat32((o += 4) - 4);
  w.tick = v.getUint32(o);
  o += 4;
  w.time = f32();
  w.phase = PHASES[u8()];
  const cars = u8();
  const props = u16();
  if (cars !== w.racers.length) throw new Error("snapshot of another race");
  for (const r of w.racers) {
    const s = r.state;
    s.x = f32();
    s.y = f32();
    s.vx = f32();
    s.vy = f32();
    s.heading = f32();
    s.spin = f32();
    r.lapStart = f32();
    r.finishTime = f32();
    r.bestLap = f32();
    const lastLap = f32();
    r.draft = f32();
    r.coat.amount = f32();
    r.scLat = f32();
    r.scHalf = f32();
    r.wrongTime = f32();
    r.fuel = f32();
    r.nearest = u16();
    r.gatesPassed = u16();
    r.nextGate = u8();
    r.lap = u8();
    r.place = u8();
    r.input = decodeCommand(u8());
    const flags = u8();
    r.finished = (flags & 1) !== 0;
    r.onRoad = (flags & 2) !== 0;
    r.wrongWay = (flags & 4) !== 0;
    r.treasure = (flags & 8) !== 0;
    r.shortcut = u8() - 1;
    r.surface = SURFACE_IDS[u8()];
    r.coat.look = LOOKS[u8()];
    const laps = r.finished ? w.totalLaps : Math.max(0, r.lap - 1);
    while (r.lapTimes.length < laps) r.lapTimes.push(lastLap);
  }
  // Everything nobody touched is back where it started (the look-ahead may have moved it).
  const start = startProps(w.track);
  w.props.forEach((p, i) => {
    const s = start[i];
    p.x = s.x;
    p.y = s.y;
    p.yaw = s.yaw;
    p.vx = p.vy = p.spin = p.tipDir = p.rolled = 0;
    p.tipped = false;
    p.asleep = true;
  });
  for (let k = 0; k < props; k++) {
    const p = w.props[u8()];
    const flags = u8();
    p.tipped = (flags & 1) !== 0;
    p.asleep = (flags & 2) !== 0;
    p.x = f32();
    p.y = f32();
    p.yaw = f32();
    p.vx = f32();
    p.vy = f32();
    p.spin = f32();
    p.tipDir = f32();
    p.rolled = f32();
  }
}
