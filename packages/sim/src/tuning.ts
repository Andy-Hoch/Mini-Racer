import type { CarDef, CarStats, CarTuning } from "./car";

/**
 * What each tuning part does. Every part raises one stat and costs a little
 * of another, so tuning is a choice, not just a shopping list. Pure data plus
 * the stat maths; prices live in economy.ts.
 */

export const MAX_TUNING_LEVEL = 5;

export type TuningPart = "engine" | "gearbox" | "tires" | "steering" | "armor";

export interface PartInfo {
  id: TuningPart;
  name: string;
  /** Upside and downside in one short sentence (shown in the workshop). */
  description: string;
  /** The car stat this part raises. */
  stat: keyof CarStats;
  /** The car stat this part lowers a little. */
  penalty: keyof CarStats;
  /** Price factor relative to the other parts. */
  factor: number;
}

/** Stat points per tuning level: what a part adds and what it takes. */
export const tuningRules = {
  bonus: 0.6,
  penalty: 0.25,
  /** No stat drops below this, however it is tuned. */
  minStat: 0.5,
};

export const TUNING_PARTS: PartInfo[] = [
  {
    id: "engine",
    name: "Motor",
    description: "Höheres Spitzentempo, aber rutschiger.",
    stat: "speed",
    penalty: "grip",
    factor: 1.3,
  },
  {
    id: "gearbox",
    name: "Getriebe",
    description: "Schneller auf Tempo, dafür etwas weniger Spitze.",
    stat: "accel",
    penalty: "speed",
    factor: 1.1,
  },
  {
    id: "tires",
    name: "Reifen",
    description: "Mehr Grip, aber etwas träger beim Anfahren.",
    stat: "grip",
    penalty: "accel",
    factor: 0.9,
  },
  {
    id: "steering",
    name: "Lenkung",
    description: "Dreht schneller, wird aber nervöser.",
    stat: "steering",
    penalty: "grip",
    factor: 0.8,
  },
  {
    id: "armor",
    name: "Panzerung",
    description: "Schiebt andere weg, kommt aber langsamer in Fahrt.",
    stat: "weight",
    penalty: "accel",
    factor: 0.6,
  },
];

export function partInfo(part: TuningPart): PartInfo {
  return TUNING_PARTS.find((p) => p.id === part)!;
}

/** Net stat change from tuning (positive and negative parts summed up). */
export function tuningDelta(tuning: CarTuning): CarStats {
  const d: CarStats = { speed: 0, accel: 0, steering: 0, grip: 0, weight: 0 };
  for (const p of TUNING_PARTS) {
    const level = tuning[p.id] ?? 0;
    d[p.stat] += level * tuningRules.bonus;
    d[p.penalty] -= level * tuningRules.penalty;
  }
  return d;
}

/** The car's stats with its tuning applied. */
export function tunedStats(def: CarDef, tuning: CarTuning): CarStats {
  const d = tuningDelta(tuning);
  const out = { ...def.stats };
  for (const k of Object.keys(out) as (keyof CarStats)[]) out[k] = Math.max(tuningRules.minStat, out[k] + d[k]);
  return out;
}
