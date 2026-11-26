/** Player preferences that are not part of a race set-up (kept in localStorage). */
export interface Prefs {
  /** Camera height multiplier: lower is closer to the car. */
  cameraZoom: number;
}

const KEY = "mini-racer.prefs";
export const ZOOM_MIN = 0.55;
export const ZOOM_MAX = 1.4;
export const DEFAULT_PREFS: Prefs = { cameraZoom: 0.75 };

let cache: Prefs | null = null;

export function getPrefs(): Prefs {
  if (cache) return cache;
  let stored: Partial<Prefs> = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
  } catch {
    stored = {};
  }
  const zoom = typeof stored.cameraZoom === "number" ? stored.cameraZoom : DEFAULT_PREFS.cameraZoom;
  cache = { cameraZoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom)) };
  return cache;
}

export function setPrefs(p: Partial<Prefs>): Prefs {
  cache = { ...getPrefs(), ...p };
  cache.cameraZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, cache.cameraZoom));
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Private mode: keep it for this session only.
  }
  return cache;
}
