import { buildTrack, TRACKS, type Track } from "@mini-racer/sim";

const cache = new Map<string, Track>();

/** Built tracks are cached: menu previews and races share them. */
export function getTrack(id: string): Track {
  let t = cache.get(id);
  if (!t) {
    const def = TRACKS.find((d) => d.id === id) ?? TRACKS[0];
    t = buildTrack(def);
    cache.set(def.id, t);
  }
  return t;
}
