import type { CarDef } from "../car";
import type { TrackDef } from "../track";

export const CARS: CarDef[] = [
  {
    id: "flitzer",
    name: "Flitzer",
    description: "Ausgewogen und gutmütig. Dein Startauto.",
    shape: "hatch",
    stats: { speed: 5, accel: 5, steering: 5, grip: 4, weight: 5 },
    price: 0,
    defaultColor: 0xe8452c,
  },
  {
    id: "kart",
    name: "Kart",
    description: "Winzig, wendig und klebt am Asphalt. Als einziges Auto auf der Kartbahn erlaubt, auf langen Geraden zieht es den Kürzeren.",
    shape: "kart",
    stats: { speed: 4, accel: 9, steering: 10, grip: 9, weight: 1 },
    price: 0,
    defaultColor: 0x2fb7b0,
  },
  {
    id: "seifenkiste",
    name: "Seifenkiste",
    description: "Federleicht, dreht sich wie ein Kreisel, aber gemütlich.",
    shape: "soapbox",
    stats: { speed: 3, accel: 7, steering: 9, grip: 5, weight: 2 },
    price: 800,
    defaultColor: 0xf2b134,
  },
  {
    id: "muscle",
    name: "Muscle-Car",
    description: "Brachial schnell, Grip ist nur ein Gerücht. Drift-Monster.",
    shape: "muscle",
    stats: { speed: 8, accel: 6, steering: 4, grip: 2, weight: 6 },
    price: 3000,
    defaultColor: 0x2d6cdf,
  },
  {
    id: "brummi",
    name: "Brummi",
    description: "Schwer und träge. Wer im Weg steht, fliegt.",
    shape: "truck",
    stats: { speed: 4, accel: 3, steering: 3, grip: 6, weight: 10 },
    price: 1950,
    defaultColor: 0x3f9b4b,
  },
  {
    id: "eiswagen",
    name: "Eiswagen",
    description: "Bimmelt fröhlich und fährt erstaunlich sauber.",
    shape: "icecream",
    stats: { speed: 5, accel: 4, steering: 6, grip: 6, weight: 6 },
    price: 1250,
    defaultColor: 0xf6a6c8,
  },
  {
    id: "rakete",
    name: "Rakete",
    description: "Rasend schnell und kaum zu bändigen. Nur für Profis.",
    shape: "rocket",
    stats: { speed: 10, accel: 9, steering: 5, grip: 1, weight: 4 },
    price: 4600,
    defaultColor: 0x9b59d0,
  },
];

export function carById(id: string): CarDef {
  const c = CARS.find((c) => c.id === id);
  if (!c) throw new Error(`Unknown car ${id}`);
  return c;
}

/** The cars allowed on a track. */
export function carsOn(def: Pick<TrackDef, "car">): CarDef[] {
  return def.car ? [carById(def.car)] : CARS;
}

/** The car somebody drives on a track who would like to drive `carId`. */
export function carOn(def: Pick<TrackDef, "car">, carId: string): string {
  return def.car ?? carId;
}
