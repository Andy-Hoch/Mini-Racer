import {
  CARS,
  carById,
  MAX_TUNING_LEVEL,
  isTrackUnlocked,
  newlyUnlocked,
  NO_TUNING,
  START_COINS,
  upgradeCost,
  type CarTuning,
  type TrackDef,
  type TuningPart,
} from "@mini-racer/sim";

/** The player's progress: coins, owned cars and their tuning. Kept in localStorage. */
export interface Profile {
  coins: number;
  owned: string[];
  tuning: Record<string, CarTuning>;
  /** Lifetime coins earned (for fun stats). */
  earned: number;
  /** Experience points: only ever grow, unlock tracks. */
  xp: number;
}

const KEY = "mini-racer.profile";
const listeners = new Set<() => void>();

function fresh(): Profile {
  return { coins: START_COINS, owned: CARS.filter((c) => c.price === 0).map((c) => c.id), tuning: {}, earned: 0, xp: 0 };
}

function load(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const p = { ...fresh(), ...JSON.parse(raw) } as Profile;
    p.coins = Math.max(0, Math.floor(Number(p.coins) || 0));
    p.owned = Array.isArray(p.owned) ? p.owned.filter((id) => CARS.some((c) => c.id === id)) : fresh().owned;
    for (const c of CARS) if (c.price === 0 && !p.owned.includes(c.id)) p.owned.push(c.id);
    if (!p.tuning || typeof p.tuning !== "object") p.tuning = {};
    p.xp = Math.max(0, Math.floor(Number(p.xp) || 0));
    return p;
  } catch {
    return fresh();
  }
}

let profile = load();

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* storage unavailable: progress lasts for this visit only */
  }
  for (const fn of listeners) fn();
}

export function getProfile(): Readonly<Profile> {
  return profile;
}

/** Called after every change (coins, purchases). Returns an unsubscribe function. */
export function onProfileChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function owns(carId: string): boolean {
  return profile.owned.includes(carId);
}

export function tuningOf(carId: string): CarTuning {
  return { ...NO_TUNING, ...profile.tuning[carId] };
}

export function addCoins(n: number): void {
  if (n <= 0) return;
  profile.coins += Math.round(n);
  profile.earned += Math.round(n);
  save();
}

/** Adds experience points. Returns the tracks this unlocked (usually none). */
export function addXp(n: number): TrackDef[] {
  const gained = Math.max(0, Math.round(n));
  if (gained === 0) return [];
  const unlocked = newlyUnlocked(profile.xp, gained);
  profile.xp += gained;
  save();
  return unlocked;
}

export function trackUnlocked(trackId: string): boolean {
  return isTrackUnlocked(trackId, profile.xp);
}

/** Buys a car if affordable. Returns true on success. */
export function buyCar(carId: string): boolean {
  const car = carById(carId);
  if (owns(carId) || profile.coins < car.price) return false;
  profile.coins -= car.price;
  profile.owned.push(carId);
  save();
  return true;
}

/** Price of the next level of a part, or null if maxed out. */
export function nextUpgradeCost(carId: string, part: TuningPart): number | null {
  const level = tuningOf(carId)[part];
  if (level >= MAX_TUNING_LEVEL) return null;
  return upgradeCost(carById(carId), part, level + 1);
}

/** Raises a part by one level if the car is owned and the coins are there. */
export function buyUpgrade(carId: string, part: TuningPart): boolean {
  const cost = nextUpgradeCost(carId, part);
  if (!owns(carId) || cost === null || profile.coins < cost) return false;
  const t = tuningOf(carId);
  t[part] += 1;
  profile.tuning[carId] = t;
  profile.coins -= cost;
  save();
  return true;
}

/** Grip or drift tyres: switching is free. */
export function setTireMode(carId: string, mode: CarTuning["tireMode"]): void {
  if (!owns(carId)) return;
  profile.tuning[carId] = { ...tuningOf(carId), tireMode: mode };
  save();
}

/** Debug helper (browser console): `profile.cheat(1000)`. */
export function cheat(n: number): void {
  addCoins(n);
}

/** Debug helper (browser console): `profile.cheatXp(500)`. */
export function cheatXp(n: number): TrackDef[] {
  return addXp(n);
}

/** Starts over (debug). */
export function resetProfile(): void {
  profile = fresh();
  save();
}
