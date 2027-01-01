import { CARS } from "./data/cars";
import { TRACKS } from "./data/tracks";
import { MAX_TUNING_LEVEL, TUNING_PARTS } from "./tuning";
import { tracksByUnlock, trackUnlockXp } from "./progression";

/**
 * Badges: what there is to achieve besides coins and EP. The server works out
 * how far a driver is; once won, a badge stays, even if the goal moves later.
 */
export type BadgeId = "weltenbummler" | "streckenkoenig" | "seriensieger" | "sammler" | "schrauber" | "champion" | "maschinenstuermer" | "durchmarsch";

export interface BadgeDef {
  id: BadgeId;
  name: string;
  /** What it takes for each step: one, or three for bronze, silver and gold. */
  goals: number[];
  /** What to do for it. */
  task: (goal: number) => string;
  /** What is counted, as in "7 von 12 Strecken". */
  unit: string;
}

const n = (count: number, one: string, many: string) => (count === 1 ? one : `${count} ${many}`);

export const BADGES: BadgeDef[] = [
  { id: "weltenbummler", name: "Weltenbummler", goals: [TRACKS.length], unit: "Strecken", task: (g) => `Fahr auf allen ${g} Strecken eine Bestzeit.` },
  { id: "streckenkoenig", name: "Streckenkönig", goals: [1, 3, 6], unit: "Strecken", task: (g) => `Sei auf ${n(g, "einer Strecke", "Strecken")} schneller als alle anderen Fahrer.` },
  { id: "seriensieger", name: "Seriensieger", goals: [1, 10, 50], unit: "Siegen", task: (g) => `Gewinne ${n(g, "ein Online-Rennen", "Online-Rennen")}.` },
  { id: "sammler", name: "Sammler", goals: [CARS.length], unit: "Autos", task: (g) => `Hol alle ${g} Autos in deine Garage.` },
  { id: "schrauber", name: "Schrauber", goals: [TUNING_PARTS.length * MAX_TUNING_LEVEL], unit: "Tuningstufen", task: () => "Bau in ein Auto jedes Tuningteil in der höchsten Stufe ein." },
  { id: "champion", name: "Bauernhof-Champion", goals: [Math.max(...tracksByUnlock().map((t) => trackUnlockXp(t.id)))], unit: "EP", task: (g) => `Sammle ${g.toLocaleString("de-DE")} EP und damit den höchsten Fahrertitel.` },
  { id: "maschinenstuermer", name: "Maschinenstürmer", goals: [1, 6, TRACKS.length], unit: "Strecken", task: (g) => `Schlag die Computergegner auf „Schwer“, auf ${g === TRACKS.length ? `allen ${g} Strecken` : n(g, "einer Strecke", "Strecken")}.` },
  { id: "durchmarsch", name: "Durchmarsch", goals: [1], unit: "Grand Prix", task: () => "Gewinne jedes Rennen eines Grand Prix." },
];
