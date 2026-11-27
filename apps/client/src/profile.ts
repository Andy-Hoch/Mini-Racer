import {
  CARS,
  carById,
  MAX_TUNING_LEVEL,
  isTrackUnlocked,
  newlyUnlocked,
  NO_TUNING,
  PAINT_COST,
  randomPaint,
  START_COINS,
  TUNING_PARTS,
  upgradeCostBetween,
  type CarTuning,
  type TrackDef,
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
  /** Paint per owned car. */
  paint: Record<string, number>;
  /** Tracks unlocked under the older, cheaper EP thresholds: they stay open. */
  keptTracks: string[];
}

/** EP thresholds before the exponential ones (saves from then keep their tracks). */
const LEGACY_UNLOCK_XP: Record<string, number> = {
  kueche: 150,
  schreibtisch: 400,
  bad: 700,
  weihnachten: 1050,
  waldpark: 1500,
};

const KEY = "mini-racer.profile";
const listeners = new Set<() => void>();

function fresh(): Profile {
  const owned = CARS.filter((c) => c.price === 0).map((c) => c.id);
  const paint: Record<string, number> = {};
  for (const id of owned) paint[id] = randomPaint();
  return { coins: START_COINS, owned, tuning: {}, earned: 0, xp: 0, paint, keptTracks: [] };
}

/** Colour last picked in the old free paint picker (saves from before the paint shop). */
function oldMenuColor(): { carId: string; color: number } | null {
  try {
    const s = JSON.parse(localStorage.getItem("mini-racer.settings") ?? "null");
    return s && typeof s.carId === "string" && typeof s.color === "number" ? { carId: s.carId, color: s.color } : null;
  } catch {
    return null;
  }
}

function cleanTuning(t: Partial<CarTuning> | undefined): CarTuning {
  const out = { ...NO_TUNING };
  for (const p of TUNING_PARTS) {
    const v = Math.round(Number(t?.[p.id]) || 0);
    out[p.id] = Math.max(0, Math.min(MAX_TUNING_LEVEL, v));
  }
  return out;
}

function load(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const stored = JSON.parse(raw) as Partial<Profile>;
    const p = { ...fresh(), ...stored } as Profile;
    p.coins = Math.max(0, Math.floor(Number(p.coins) || 0));
    p.owned = Array.isArray(p.owned) ? p.owned.filter((id) => CARS.some((c) => c.id === id)) : fresh().owned;
    for (const c of CARS) if (c.price === 0 && !p.owned.includes(c.id)) p.owned.push(c.id);
    if (!p.tuning || typeof p.tuning !== "object") p.tuning = {};
    // Only known parts survive (drops the old drift/grip tyre switch).
    for (const id of Object.keys(p.tuning)) p.tuning[id] = cleanTuning(p.tuning[id]);
    p.xp = Math.max(0, Math.floor(Number(p.xp) || 0));
    // Saves from before the exponential thresholds keep the tracks they had.
    if (!Array.isArray(stored.keptTracks)) {
      p.keptTracks = Object.keys(LEGACY_UNLOCK_XP).filter((id) => p.xp >= LEGACY_UNLOCK_XP[id] && !isTrackUnlocked(id, p.xp));
    } else p.keptTracks = stored.keptTracks.filter((id) => typeof id === "string");
    if (!p.paint || typeof p.paint !== "object") p.paint = {};
    // Every owned car needs a colour: the one from the old menu, else a random one.
    const old = oldMenuColor();
    for (const id of p.owned) {
      if (typeof p.paint[id] === "number") continue;
      p.paint[id] = old && old.carId === id ? old.color : randomPaint();
    }
    return p;
  } catch {
    return fresh();
  }
}

let profile = load();
try {
  localStorage.setItem(KEY, JSON.stringify(profile));
} catch {
  /* storage unavailable */
}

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
  return cleanTuning(profile.tuning[carId]);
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
  const unlocked = newlyUnlocked(profile.xp, gained, profile.keptTracks);
  profile.xp += gained;
  save();
  return unlocked;
}

export function trackUnlocked(trackId: string): boolean {
  return isTrackUnlocked(trackId, profile.xp, profile.keptTracks);
}

/** Buys a car if affordable. Returns true on success. */
export function buyCar(carId: string): boolean {
  const car = carById(carId);
  if (owns(carId) || profile.coins < car.price) return false;
  profile.coins -= car.price;
  profile.owned.push(carId);
  profile.paint[carId] = randomPaint();
  save();
  return true;
}

/** The car's paint (owned cars), or its factory colour. */
export function paintOf(carId: string): number {
  return profile.paint[carId] ?? carById(carId).defaultColor;
}

/** What the workshop changes cost in total: tuning up to `target` plus an optional new paint. */
export function workshopCost(carId: string, target: CarTuning, paint: number | null): number {
  const tuning = upgradeCostBetween(carById(carId), tuningOf(carId), target);
  return tuning + (paint !== null && paint !== paintOf(carId) ? PAINT_COST : 0);
}

/**
 * Applies the workshop changes in one go: tuning up to `target` (never
 * down) and an optional repaint. Nothing happens unless the coins cover all
 * of it. Returns true on success.
 */
export function applyWorkshop(carId: string, target: CarTuning, paint: number | null): boolean {
  if (!owns(carId)) return false;
  const current = tuningOf(carId);
  const next = cleanTuning(target);
  for (const p of TUNING_PARTS) next[p.id] = Math.max(current[p.id], next[p.id]);
  const cost = workshopCost(carId, next, paint);
  if (cost === 0 || profile.coins < cost) return false;
  profile.coins -= cost;
  profile.tuning[carId] = next;
  if (paint !== null) profile.paint[carId] = paint;
  save();
  return true;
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
