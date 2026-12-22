import { buildTrack, TRACKS, type Track } from "@mini-racer/sim";

const cache = new Map<string, Track>();

/** Built tracks, shared by all races (races never change them). */
export function getTrack(id: string): Track {
  let t = cache.get(id);
  if (!t) {
    const def = TRACKS.find((d) => d.id === id);
    if (!def) throw new Error(`unknown track ${id}`);
    cache.set(id, (t = buildTrack(def)));
  }
  return t;
}
