import { decodeGhost, encodeGhost, TRACKS, type GhostLap } from "@mini-racer/sim";

/** Personal bests and best-lap ghosts per track and car, kept in localStorage. */

const RECORDS_KEY = "mini-racer.records";

/** Track id plus layout version: a rebuilt track starts with fresh records. */
function trackKey(track: string): string {
  const v = TRACKS.find((t) => t.id === track)?.version;
  return v ? `${track}@${v}` : track;
}
const ghostKey = (track: string, car: string) => `mini-racer.ghost.${trackKey(track)}.${car}`;

function readRecords(): Record<string, number> {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    const o = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}

export function getRecord(track: string, car: string): number | null {
  const t = readRecords()[`${trackKey(track)}:${car}`];
  return typeof t === "number" && t > 0 ? t : null;
}

/** Best lap on a track with any car. */
export function getTrackRecord(track: string): { time: number; car: string } | null {
  let best: { time: number; car: string } | null = null;
  const want = trackKey(track);
  for (const [key, time] of Object.entries(readRecords())) {
    const [t, car] = key.split(":");
    if (t === want && typeof time === "number" && (!best || time < best.time)) best = { time, car };
  }
  return best;
}

/** Stores the lap if it beats the record. Returns true for a new record. */
export function submitLap(track: string, car: string, time: number): boolean {
  const all = readRecords();
  const key = `${trackKey(track)}:${car}`;
  if (all[key] && all[key] <= time) return false;
  all[key] = time;
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: the record just isn't kept */
  }
  return true;
}

export function loadGhost(track: string, car: string): GhostLap | null {
  try {
    const raw = localStorage.getItem(ghostKey(track, car));
    return raw ? decodeGhost(raw) : null;
  } catch {
    return null;
  }
}

export function saveGhost(track: string, car: string, ghost: GhostLap): void {
  try {
    localStorage.setItem(ghostKey(track, car), encodeGhost(ghost));
  } catch {
    /* storage full or unavailable */
  }
}
