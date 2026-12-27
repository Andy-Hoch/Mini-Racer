import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CARS, TRACKS } from "@mini-racer/sim";
import { CODE_CHARS } from "./accounts";

/**
 * Unlock links (/?schluessel=monaco-…) open tracks and cars for whoever knows them.
 * The code behind the name is derived from a secret that never leaves the server,
 * so one key says nothing about the others, and the client contains none of this.
 */

export interface Gift {
  name: string;
  tracks: string[];
  cars: string[];
}

export const GIFTS: Record<string, Gift> = {
  "alle-strecken": { name: "Alle Strecken", tracks: TRACKS.map((t) => t.id), cars: [] },
  "alle-autos": { name: "Alle Autos", tracks: [], cars: CARS.map((c) => c.id) },
  ...Object.fromEntries(TRACKS.map((t) => [t.id, { name: t.name, tracks: [t.id], cars: [] }])),
  ...Object.fromEntries(CARS.map((c) => [c.id, { name: c.name, tracks: [], cars: [c.id] }])),
};

const CODE_LENGTH = 12;

function codeFor(secret: string, id: string): string {
  const hash = createHmac("sha256", secret).update(id).digest();
  return Array.from(hash.subarray(0, CODE_LENGTH), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export const keyFor = (secret: string, id: string) => `${id}-${codeFor(secret, id)}`;

/** What a key opens, or null when it is wrong. */
export function giftOf(secret: string, key: unknown): { id: string; gift: Gift } | null {
  const m = typeof key === "string" && key.length <= 60 ? key.trim().match(/^([a-z-]+)-([a-z0-9]+)$/i) : null;
  if (!m) return null;
  const id = m[1].toLowerCase();
  const code = Buffer.from(m[2].toUpperCase());
  if (!Object.hasOwn(GIFTS, id) || code.length !== CODE_LENGTH || !timingSafeEqual(code, Buffer.from(codeFor(secret, id)))) return null;
  return { id, gift: GIFTS[id] };
}

/** The secret in the data folder, created the first time. Without the file all links change. */
export function readSecret(dataDir: string): string {
  const path = join(dataDir, "unlock-secret");
  if (!existsSync(path)) {
    mkdirSync(dataDir, { recursive: true });
    try {
      writeFileSync(path, randomBytes(32).toString("base64url"), { mode: 0o600, flag: "wx" });
    } catch (e) {
      // The server and links.ts may both be first.
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  const secret = readFileSync(path, "utf8").trim();
  if (secret.length < 32) throw new Error(`${path} ist zu kurz. Lösche die Datei, dann entsteht eine neue.`);
  return secret;
}
