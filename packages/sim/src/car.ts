import { tunedStats } from "./tuning";

export interface CarStats {
  /** All stats 1..10. */
  speed: number;
  accel: number;
  steering: number;
  /** Low grip = more drift. */
  grip: number;
  weight: number;
}

export type CarShape = "hatch" | "soapbox" | "muscle" | "truck" | "icecream" | "rocket" | "kart";

export interface CarDef {
  id: string;
  name: string;
  description: string;
  shape: CarShape;
  stats: CarStats;
  price: number;
  defaultColor: number;
}

/** Tuning levels 0..5 per part (bought with coins in phase 3). */
export interface CarTuning {
  engine: number;
  gearbox: number;
  tires: number;
  steering: number;
  armor: number;
}

export const NO_TUNING: CarTuning = {
  engine: 0,
  gearbox: 0,
  tires: 0,
  steering: 0,
  armor: 0,
};

export interface CarParams {
  maxSpeed: number;
  accel: number;
  turnRate: number;
  grip: number;
  mass: number;
}

/** Turns 1..10 stats (plus tuning, see tuning.ts) into physics numbers. */
export function carParams(def: CarDef, tuning: CarTuning = NO_TUNING): CarParams {
  const st = tunedStats(def, tuning);
  return {
    maxSpeed: 22 + st.speed * 2.4,
    accel: 12 + st.accel * 2.6,
    turnRate: 2.3 + st.steering * 0.24,
    grip: 0.55 + st.grip * 0.33,
    mass: 0.6 + st.weight * 0.14,
  };
}
