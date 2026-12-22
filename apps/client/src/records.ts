import { decodeGhost, trackKey, TRACKS, type GhostLap } from "@mini-racer/sim";
import type { Leaderboard, LeaderboardEntry } from "@mini-racer/protocol";
import { api } from "./net/api";
import { getProfile } from "./profile";

/** Personal bests per track and car. The server measures and keeps them. */

const keyOf = (track: string) => trackKey(TRACKS.find((t) => t.id === track)!);

export function getRecord(track: string, car: string): number | null {
  return getProfile().records[`${keyOf(track)}:${car}`] ?? null;
}

/** Best lap on a track with any car. */
export function getTrackRecord(track: string): { time: number; car: string } | null {
  let best: { time: number; car: string } | null = null;
  const want = keyOf(track);
  for (const [key, time] of Object.entries(getProfile().records)) {
    const [t, car] = key.split(":");
    if (t === want && (!best || time < best.time)) best = { time, car };
  }
  return best;
}

export function loadLeaderboard(track: string, car: string | null): Promise<Leaderboard> {
  return api("GET", `/leaderboards/${encodeURIComponent(keyOf(track))}${car ? `?car=${car}` : ""}`);
}

/** The best lap to race against (your own, or `rival`'s), or null (also when the server cannot be reached). */
export async function loadGhost(track: string, car: string, rival?: LeaderboardEntry): Promise<GhostLap | null> {
  if (!rival && getRecord(track, car) === null) return null;
  try {
    const g = await api<object | null>("GET", `/ghosts/${encodeURIComponent(keyOf(track))}/${rival?.car ?? car}${rival ? `?user=${rival.userId}` : ""}`);
    return g && decodeGhost(JSON.stringify(g));
  } catch {
    return null;
  }
}
