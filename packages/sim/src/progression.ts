import { TRACKS } from "./data/tracks";
import type { TrackDef } from "./track";
import { RACE_LAPS } from "./economy";

/**
 * Experience points (EP) and track unlocks. EP only ever grow: they are not
 * spent like coins. Pure functions: the client stores the profile.
 */

/**
 * Total EP needed to unlock each track. The gaps grow about ×1.5 per track:
 * the last one takes roughly 80 average races (see `npm run balance`).
 */
export const TRACK_UNLOCK_XP: Record<string, number> = {
  kinderzimmer: 0,
  kueche: 120,
  schreibtisch: 300,
  bad: 570,
  weihnachten: 980,
  sandkasten: 1600,
  waldpark: 2540,
  bauernhof: 4000,
  monaco: 4000,
  beachcity: 4000,
  eifelgp: 4000,
  eifelschleife: 4000,
  deutschlandring: 4000,
  karlmayring: 4000,
  schumiring: 0,
};

/** Premium tracks: once the EP are there, they also have to be bought with coins. */
export const TRACK_PRICE: Record<string, number> = {
  monaco: 6000,
  beachcity: 6000,
  eifelgp: 6000,
  eifelschleife: 6000,
  deutschlandring: 6000,
  karlmayring: 6000,
};

/** Open to everybody from the start, on top of the tracks to unlock: they bring no driver title. */
const BONUS_TRACKS: readonly string[] = ["schumiring"];

/** Coins a track costs; 0 for all that open by EP alone. */
export function trackPrice(trackId: string): number {
  return TRACK_PRICE[trackId] ?? 0;
}

/** Whether a track may be raced, bought (premium with enough EP) or neither. */
export type TrackAccess = "open" | "buyable" | "locked";

export function trackAccess(trackId: string, xp: number, bought: readonly string[]): TrackAccess {
  if (bought.includes(trackId)) return "open";
  if (!isTrackUnlocked(trackId, xp)) return "locked";
  return trackPrice(trackId) ? "buyable" : "open";
}

/** EP threshold of a track; tracks missing from the table are free. */
export function trackUnlockXp(trackId: string): number {
  return TRACK_UNLOCK_XP[trackId] ?? 0;
}

/** Whether the EP are enough. `kept`: tracks a save had already unlocked under older, cheaper thresholds. */
export function isTrackUnlocked(trackId: string, xp: number, kept: readonly string[] = []): boolean {
  return xp >= trackUnlockXp(trackId) || kept.includes(trackId);
}

/** Tracks that open by EP alone, in unlock order (cheapest first). Without the bonus tracks. */
export function tracksByUnlock(): TrackDef[] {
  return TRACKS.filter((t) => !trackPrice(t.id) && !BONUS_TRACKS.includes(t.id)).sort((a, b) => trackUnlockXp(a.id) - trackUnlockXp(b.id));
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

/** The next track to unlock, or null when EP open nothing more. */
export function nextUnlock(xp: number, kept: readonly string[] = []): NextUnlock | null {
  let from = 0;
  for (const track of tracksByUnlock()) {
    const at = trackUnlockXp(track.id);
    if (at > xp && !kept.includes(track.id)) return { track, at, missing: at - xp, from };
    from = at;
  }
  return null;
}

/** Driver level = number of tracks unlocked by EP (premium and bonus ones do not count). */
export function driverLevel(xp: number): number {
  return tracksByUnlock().filter((t) => isTrackUnlocked(t.id, xp)).length;
}

/** A title for each driver level, themed after the track that level unlocks. */
export const DRIVER_TITLES = [
  "Bauklotz-Neuling",
  "Krümel-Flitzer",
  "Radiergummi-Rowdy",
  "Quietscheenten-Kapitän",
  "Lametta-Legende",
  "Sandburg-Baumeister",
  "Waldpark-Ranger",
  "Bauernhof-Champion",
] as const;

/** The driver's title for this many EP. */
export function driverTitle(xp: number): string {
  return DRIVER_TITLES[Math.max(0, Math.min(DRIVER_TITLES.length, driverLevel(xp)) - 1)];
}

/** Tracks that `gained` EP unlock on top of `before` (kept tracks were open already). */
export function newlyUnlocked(before: number, gained: number, kept: readonly string[] = []): TrackDef[] {
  return tracksByUnlock().filter((t) => !isTrackUnlocked(t.id, before, kept) && isTrackUnlocked(t.id, before + gained));
}

export interface RaceXpInput {
  place: number;
  /** Number of racers including the player. */
  field: number;
  laps: number;
  /** Same multiplier as for coins (normal = 1, hard > 1). */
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
  return round5((XP_FINISH + XP_PER_BEATEN * behind) * (r.laps / RACE_LAPS) * r.difficultyMul);
}

/** EP for a time-trial session: a few per lap, up to ten laps. */
export function timeTrialXp(laps: number): number {
  return Math.max(0, Math.min(10, laps)) * XP_PER_TT_LAP;
}
