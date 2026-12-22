/** "top": straight from above, the map never turns. "chase": behind the car, the world moves. */
export type ViewMode = "top" | "chase";
export const VIEW_LABELS: Record<ViewMode, string> = { top: "Draufsicht", chase: "Verfolger" };

/** Player preferences that are not part of a race set-up (kept in the browser and in the account). */
export interface Prefs {
  view: ViewMode;
  /** Top view: camera height multiplier, lower is closer to the car. */
  cameraZoom: number;
  /** Chase view: camera distance multiplier. */
  chaseZoom: number;
}

const KEY = "mini-racer.prefs";
export const ZOOM_RANGE: Record<ViewMode, { min: number; max: number }> = {
  top: { min: 0.55, max: 1.4 },
  chase: { min: 0.7, max: 1.6 },
};
export const DEFAULT_PREFS: Prefs = { view: "top", cameraZoom: 0.75, chaseZoom: 1 };

let cache: Prefs | null = null;
let changed: () => void = () => undefined;

/** Called when the player changes a preference. */
export function onPrefsChange(fn: () => void): void {
  changed = fn;
}

function zoom(v: unknown, view: ViewMode, fallback: number): number {
  const { min, max } = ZOOM_RANGE[view];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

/** Turns whatever was stored into valid preferences. */
export function cleanPrefs(stored: Partial<Record<keyof Prefs, unknown>> | null): Prefs {
  return {
    view: stored?.view === "chase" ? "chase" : "top",
    cameraZoom: zoom(stored?.cameraZoom, "top", DEFAULT_PREFS.cameraZoom),
    chaseZoom: zoom(stored?.chaseZoom, "chase", DEFAULT_PREFS.chaseZoom),
  };
}

export function getPrefs(): Prefs {
  if (cache) return cache;
  try {
    cache = cleanPrefs(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    cache = { ...DEFAULT_PREFS };
  }
  return cache;
}

/** `byPlayer`: false when they come from the account and need not go back there. */
export function setPrefs(p: Partial<Record<keyof Prefs, unknown>>, byPlayer = true): Prefs {
  cache = cleanPrefs({ ...getPrefs(), ...p });
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Private mode: keep it for this session only.
  }
  if (byPlayer) changed();
  return cache;
}

/** The zoom setting that belongs to a view. */
export function zoomOf(view: ViewMode, p: Prefs = getPrefs()): number {
  return view === "chase" ? p.chaseZoom : p.cameraZoom;
}
