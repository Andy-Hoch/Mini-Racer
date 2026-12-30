import type { Track } from "@mini-racer/sim";
import * as beach from "./beachLayout";
import * as circuit from "./circuitLayout";
import * as monaco from "./monacoLayout";
import type { Circle, Land } from "./plots";

/** Tracks by the sea: where the water is, and what is built beside the road. */
export interface Coast {
  land: Land;
  /** Circles around everything built: scenes and moving things keep out of them. */
  built(t: Track): Circle[];
  /** How `land` grows per metre east and north beyond the ground around the track (default: not at all). */
  slope?: [number, number];
  /** Places out at sea for what floats, where the water is too far off to be found from the road. */
  offshore?: [number, number][];
}

const COASTS: Record<string, Coast> = {
  monaco: { land: monaco.landDistance, built: monaco.builtCircles },
  beachcity: { land: beach.landDistance, built: beach.builtCircles, offshore: beach.OFFSHORE, slope: beach.INLAND },
};

/** Circles around everything built beside a track, at the coast or inland. */
export function builtOn(t: Track): Circle[] {
  return COASTS[t.def.id]?.built(t) ?? circuit.builtCircles(t);
}

/** The coast a track lies at, or null inland. */
export function coastOf(t: Track): Coast | null {
  return COASTS[t.def.id] ?? null;
}
