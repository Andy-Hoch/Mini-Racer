/** localStorage that never throws (private mode, full storage). Apart from the player's token it holds copies only: the server has the truth. */
export function readStored<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* lasts for this visit only */
  }
}

/** Progress used to live in the browser. Cars and tuning from then move to the account, see adoptOldSave. */
export const OLD_SAVE_KEY = "mini-racer.profile";

/** Records and ghosts from that time count for nothing now: nobody can check them. */
export function dropOldRecords(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key === "mini-racer.records" || key.startsWith("mini-racer.ghost.")) localStorage.removeItem(key);
  } catch {
    /* nothing to drop */
  }
}
