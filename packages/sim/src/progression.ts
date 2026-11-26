import { TRACKS } from "./data/tracks";
import type { TrackDef } from "./track";

/**
 * Experience points (EP) and track unlocks. EP only ever grow: they are not
 * spent like coins. Pure functions: the client stores the profile.
 */

/** Total EP needed to unlock each track (about 30 average races for all of them). */
export const TRACK_UNLOCK_XP: Record<string, number> = {
  kinderzimmer: 0,
  kueche: 150,
  schreibtisch: 400,
  bad: 700,
  weihnachten: 1050,
  waldpark: 1500,
};

/** EP threshold of a track; tracks missing from the table are free. */
export function trackUnlockXp(trackId: string): number {
  return TRACK_UNLOCK_XP[trackId] ?? 0;
}

export function isTrackUnlocked(trackId: string, xp: number): boolean {
  return xp >= trackUnlockXp(trackId);
}

/** Tracks in unlock order (cheapest first). */
export function tracksByUnlock(): TrackDef[] {
  return [...TRACKS].sort((a, b) => trackUnlockXp(a.id) - trackUnlockXp(b.id));
}

export interface NextUnlock {
  track: TrackDef;
  /** EP needed in total. */
  at: number;
  /** EP still missing. */
  missing: number;
  /** EP threshold of the previous unlock (for a progress bar). */
  from: number;
}

/** The next track to unlock, or null when every track is open. */
export function nextUnlock(xp: number): NextUnlock | null {
  let from = 0;
  for (const track of tracksByUnlock()) {
    const at = trackUnlockXp(track.id);
    if (at > xp) return { track, at, missing: at - xp, from };
    from = at;
  }
  return null;
}

/** Driver level = number of unlocked tracks. */
export function driverLevel(xp: number): number {
  return TRACKS.filter((t) => isTrackUnlocked(t.id, xp)).length;
}

/** A title for each driver level, themed after the track that level unlocks. */
export const DRIVER_TITLES = [
  "Bauklotz-Neuling",
  "Krümel-Flitzer",
  "Radiergummi-Rowdy",
  "Quietscheenten-Kapitän",
  "Lametta-Legende",
  "Waldpark-Champion",
] as const;

/** The driver's title for this many EP. */
export function driverTitle(xp: number): string {
  return DRIVER_TITLES[Math.max(0, Math.min(DRIVER_TITLES.length, driverLevel(xp)) - 1)];
}

/** Tracks that `gained` EP unlock on top of `before`. */
export function newlyUnlocked(before: number, gained: number): TrackDef[] {
  return tracksByUnlock().filter((t) => !isTrackUnlocked(t.id, before) && isTrackUnlocked(t.id, before + gained));
}

export interface RaceXpInput {
  place: number;
  /** Number of racers including the player. */
  field: number;
  laps: number;
  /** Same multiplier as for coins (easy < 1 < hard). */
  difficultyMul: number;
}

export const XP_FINISH = 20;
export const XP_PER_BEATEN = 10;
export const XP_PER_TT_LAP = 5;

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** EP for a finished race: for finishing plus each opponent behind you, scaled by laps and difficulty. */
export function raceXp(r: RaceXpInput): number {
  const place = Math.max(1, Math.min(r.field, r.place));
  const behind = Math.max(0, r.field - place);
  return round5((XP_FINISH + XP_PER_BEATEN * behind) * (r.laps / 3) * r.difficultyMul);
}

/** EP for a time-trial session: a few per lap, up to ten laps. */
export function timeTrialXp(laps: number): number {
  return Math.max(0, Math.min(10, laps)) * XP_PER_TT_LAP;
}
