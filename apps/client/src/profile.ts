import type { Me, OldSave, Preferences, Profile, RecoveredAccount, SecuredAccount, SignedIn } from "@mini-racer/protocol";
import {
  BADGES,
  CARS,
  carById,
  isChristmas,
  NO_TUNING,
  PAINT_COST,
  START_COINS,
  trackAccess,
  trackPrice,
  TRACKS,
  trackUnlockXp,
  upgradeCostBetween,
  type BadgeId,
  type CarDef,
  type CarTuning,
  type TrackDef,
} from "@mini-racer/sim";
import { api, OfflineError, ServerError } from "./net/api";
import { setToken } from "./net/token";
import { getPrefs, onPrefsChange, setPrefs } from "./prefs";
import { OLD_SAVE_KEY, readStored, writeStored } from "./storage";
import { getTrack } from "./tracks";

/**
 * The player's progress. It lives on the server; this is the copy the menus
 * read. The last known state stays in the browser for training offline.
 */

const CACHE = "mini-racer.cache";
export const SETTINGS_KEY = "mini-racer.settings";

/** Without server and without a known state: what every new driver has. */
function stranger(): Profile {
  const free = CARS.filter((c) => c.price === 0);
  return {
    id: 0,
    name: "Du",
    username: null,
    coins: START_COINS,
    xp: 0,
    owned: free.map((c) => c.id),
    tracks: [],
    tuning: {},
    maxTuning: {},
    paint: Object.fromEntries(free.map((c) => [c.id, c.defaultColor])),
    records: {},
    trophies: [0, 0, 0],
    badges: {},
    preferences: {},
  };
}

// Fills in what a state stored by an earlier version does not have yet.
let profile: Profile = { ...stranger(), ...readStored<Profile>(CACHE) };
let signedIn = false;
/** Rules version of the server; another one than ours means: reload. */
let serverVersion: string | null = null;
const listeners = new Set<() => void>();

export function getProfile(): Readonly<Profile> {
  return profile;
}

/** True once the server knows who we are in this visit. */
export const isSignedIn = () => signedIn;
export const isOutdated = () => serverVersion !== null && serverVersion !== __VERSION__;

/** Called after every change (coins, purchases, account). Returns an unsubscribe function. */
export function onProfileChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const badgeListeners = new Set<(id: BadgeId, steps: number) => void>();
/** Called for every badge won while playing, with the number of steps won by now. */
export function onNewBadge(fn: (id: BadgeId, steps: number) => void): void {
  badgeListeners.add(fn);
}

/** Takes over what the server says. `quiet`: what is new in it was won earlier. */
export function setProfile(p: Profile, quiet = false): void {
  const before = profile;
  profile = p;
  writeStored(CACHE, p);
  for (const fn of listeners) fn();
  if (quiet || before.id !== p.id) return;
  for (const { id } of BADGES) if ((p.badges[id] ?? 0) > (before.badges[id] ?? 0)) for (const fn of badgeListeners) fn(id, p.badges[id]);
}

function enter(me: Me): void {
  serverVersion = me.version;
  signedIn = true;
  const { prefs, settings } = me.profile.preferences;
  if (prefs && Object.keys(prefs).length) setPrefs(prefs, false);
  if (settings && Object.keys(settings).length) writeStored(SETTINGS_KEY, settings);
  setProfile(me.profile, true);
}

function signIn(answer: SignedIn): void {
  setToken(answer.token);
  enter(answer);
}

/** Asks the server who we are. false: nobody yet, a name is needed. Throws OfflineError. */
export async function connect(): Promise<boolean> {
  try {
    const answer = await api<Me | SignedIn>("GET", "/me");
    // Known by the cookie of earlier versions: from now on by token.
    if ("token" in answer) signIn(answer);
    else enter(answer);
    return true;
  } catch (e) {
    if (e instanceof ServerError && e.code === "unauthorized") {
      signedIn = false;
      return false;
    }
    throw e;
  }
}

export const joinAsGuest = async (name: string) => signIn(await api<SignedIn>("POST", "/guest", { name }));
export const login = async (username: string, password: string) => signIn(await api<SignedIn>("POST", "/login", { username, password }));

export async function secureAccount(username: string, password: string): Promise<string> {
  const r = await api<SecuredAccount>("POST", "/me/secure", { username, password });
  setProfile(r.profile);
  return r.recoveryCode;
}

/** Sets a new password. Returns the next recovery code. */
export async function recoverAccount(username: string, code: string, password: string): Promise<string> {
  const r = await api<RecoveredAccount>("POST", "/recover", { username, code, password });
  setToken(r.token);
  await connect();
  return r.recoveryCode;
}

export async function rename(name: string): Promise<void> {
  setProfile(await api<Profile>("POST", "/me/name", { name }));
}

export async function logout(): Promise<void> {
  await api("POST", "/logout", {});
  setToken(null);
  signedIn = false;
  profile = stranger();
  writeStored(CACHE, null);
  writeStored(SETTINGS_KEY, null);
}

export function owns(carId: string): boolean {
  return profile.owned.includes(carId);
}

/** Cars you may race with: your own, at Christmas also all others without tuning. */
export function canDrive(carId: string): boolean {
  return owns(carId) || isChristmas();
}

/** The tuning fitted right now: what the car races with. */
export function tuningOf(carId: string): CarTuning {
  return { ...NO_TUNING, ...profile.tuning[carId] };
}

/** The highest levels paid for. Anything up to them can be fitted for free. */
export function maxTuningOf(carId: string): CarTuning {
  return { ...tuningOf(carId), ...profile.maxTuning[carId] };
}

/** Tracks you may race on. */
export function trackUnlocked(trackId: string): boolean {
  return isChristmas() || trackAccess(trackId, profile.xp, profile.tracks) === "open";
}

/** A premium track you have the EP for but not bought yet. */
export function trackBuyable(trackId: string): boolean {
  return trackAccess(trackId, profile.xp, profile.tracks) === "buyable";
}

/** What you can play comes first; apart from that the order stays. */
const playableFirst = <T extends { id: string }>(all: readonly T[], playable: (id: string) => boolean): T[] => [...all.filter((x) => playable(x.id)), ...all.filter((x) => !playable(x.id))];

/** Cheapest to unlock first: by EP, then coins. Equally expensive ones from short to long. */
const byUnlockCost = (a: TrackDef, b: TrackDef) =>
  trackUnlockXp(a.id) - trackUnlockXp(b.id) || trackPrice(a.id) - trackPrice(b.id) || getTrack(a.id).length - getTrack(b.id).length;

/** Every list of tracks and cars to choose from uses this order. */
export const sortedTracks = () => playableFirst([...TRACKS].sort(byUnlockCost), trackUnlocked);
/** At Christmas your own cars still come before the borrowed ones. */
export const sortedCars = (cars: readonly CarDef[] = CARS) => playableFirst(cars, owns);

/** The car's paint (owned cars), or its factory colour. */
export function paintOf(carId: string): number {
  return profile.paint[carId] ?? carById(carId).defaultColor;
}

/** Buys a car. The server checks the price; throws when it says no. */
export async function buyCar(carId: string): Promise<void> {
  setProfile(await api<Profile>("POST", "/cars", { carId }));
}

/** Buys a premium track. The server checks EP and price; throws when it says no. */
export async function buyTrack(trackId: string): Promise<void> {
  setProfile(await api<Profile>("POST", "/tracks", { trackId }));
}

/** Redeems an unlock link. Returns the names of what is new; throws when the server says no. */
export async function unlock(key: string): Promise<string[]> {
  const had = TRACKS.filter((t) => trackAccess(t.id, profile.xp, profile.tracks) === "open").map((t) => t.id);
  const owned = profile.owned;
  const next = await api<Profile>("POST", "/unlock", { key });
  setProfile(next);
  return [
    ...TRACKS.filter((t) => next.tracks.includes(t.id) && !had.includes(t.id)),
    ...CARS.filter((c) => next.owned.includes(c.id) && !owned.includes(c.id)),
  ].map((x) => x.name);
}

let adopting = false;
/**
 * Moves cars and tuning from a save of the time before the server into the account. Returns whether
 * that brought anything. The save goes only once the server has given its final answer; until then
 * (offline, server not updated yet) it stays for the next try.
 */
export async function adoptOldSave(): Promise<boolean> {
  if (adopting || !signedIn) return false;
  const save = readStored<OldSave>(OLD_SAVE_KEY);
  if (!save) return false;
  adopting = true;
  try {
    const before = profile;
    const next = await api<Profile>("POST", "/me/old-save", { owned: save.owned, tuning: save.tuning, paint: save.paint });
    writeStored(OLD_SAVE_KEY, null);
    setProfile(next);
    return [next.owned, next.maxTuning].some((v, i) => JSON.stringify(v) !== JSON.stringify([before.owned, before.maxTuning][i]));
  } catch (e) {
    // This account already took one over.
    if (e instanceof ServerError && e.code === "conflict") writeStored(OLD_SAVE_KEY, null);
    return false;
  } finally {
    adopting = false;
  }
}

/** What the workshop changes cost in total: levels in `target` not paid for yet plus an optional new paint. */
export function workshopCost(carId: string, target: Partial<CarTuning>, paint: number | null): number {
  const max = maxTuningOf(carId);
  const tuning = upgradeCostBetween(carById(carId), max, { ...max, ...target });
  return tuning + (paint !== null && paint !== paintOf(carId) ? PAINT_COST : 0);
}

/** Applies the workshop changes in one go: fits the parts in `target` (up or down) and an optional repaint. */
export async function applyWorkshop(carId: string, target: Partial<CarTuning>, paint: number | null): Promise<Profile> {
  return api<Profile>("POST", `/cars/${carId}/workshop`, { tuning: target, paint });
}

let timer = 0;
/** Sends camera and menu choices to the account, a moment after the last change. */
export function syncPreferences(): void {
  if (!signedIn) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    const preferences = { prefs: { ...getPrefs() }, settings: readStored(SETTINGS_KEY) ?? {} } as Preferences;
    api("PUT", "/me/preferences", preferences).catch((e) => {
      // Only comfort: the browser still has them.
      if (!(e instanceof OfflineError)) console.warn(e);
    });
  }, 1500);
}
onPrefsChange(syncPreferences);
