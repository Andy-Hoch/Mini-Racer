import type { LobbyState } from "@mini-racer/protocol";
import { buildTrack, carOn, TRACKS, type Track } from "@mini-racer/sim";

const defOf = (id: string) => TRACKS.find((d) => d.id === id) ?? TRACKS[0];

const cache = new Map<string, Track>();

/** Built tracks are cached: menu previews and races share them. */
export function getTrack(id: string): Track {
  let t = cache.get(id);
  if (!t) {
    const def = defOf(id);
    t = buildTrack(def);
    cache.set(def.id, t);
  }
  return t;
}

/** Said wherever a track allows only one car (TrackDef.car). So far that is always the kart. */
export const KARTS_ONLY = "Nur Karts";

/** Whether only one car is allowed on a track. */
export const oneCar = (trackId: string) => defOf(trackId).car !== undefined;

/** The car to drive on a track when `carId` is the favourite. */
export const carFor = (trackId: string, carId: string) => carOn(defOf(trackId), carId);

/** Where the next race of a lobby takes place. After a grand prix that is its first track again. */
export function nextTrack({ cup, trackId }: Pick<LobbyState, "cup" | "trackId">): string {
  if (!cup) return trackId;
  return cup.tracks[cup.phase === "over" ? 0 : cup.race];
}
