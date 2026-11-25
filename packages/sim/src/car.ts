export interface CarStats {
  /** All stats 1..10. */
  speed: number;
  accel: number;
  steering: number;
  /** Low grip = more drift. */
  grip: number;
  weight: number;
}

export type CarShape = "hatch" | "soapbox" | "muscle" | "truck" | "icecream" | "rocket";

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
  /** "drift" lowers grip on purpose, "grip" raises it. */
  tireMode: "grip" | "drift";
}

export const NO_TUNING: CarTuning = {
  engine: 0,
  gearbox: 0,
  tires: 0,
  steering: 0,
  armor: 0,
  tireMode: "grip",
};

export interface CarParams {
  maxSpeed: number;
  accel: number;
  turnRate: number;
  grip: number;
  mass: number;
  radius: number;
}

const TUNE_STEP = 0.6;

/** Turns 1..10 stats (plus tuning) into physics numbers. */
export function carParams(def: CarDef, tuning: CarTuning = NO_TUNING): CarParams {
  const st = def.stats;
  const speed = st.speed + tuning.engine * TUNE_STEP;
  const accel = st.accel + tuning.gearbox * TUNE_STEP;
  const steering = st.steering + tuning.steering * TUNE_STEP;
  const tireBonus = tuning.tires * TUNE_STEP * (tuning.tireMode === "drift" ? -0.5 : 1);
  const grip = Math.max(0.5, st.grip + tireBonus);
  const weight = st.weight + tuning.armor * TUNE_STEP;
  return {
    maxSpeed: 22 + speed * 2.4,
    accel: 12 + accel * 2.6,
    turnRate: 2.3 + steering * 0.24,
    grip: 0.55 + grip * 0.33,
    mass: 0.6 + weight * 0.14,
    radius: def.shape === "truck" ? 1.9 : def.shape === "soapbox" ? 1.45 : 1.65,
  };
}
