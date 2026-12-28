import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CARS, TRACKS } from "@mini-racer/sim";
import { CODE_CHARS, randomCode } from "./accounts";

/**
 * Unlock links (/?schluessel=monaco-…) open tracks and cars for whoever knows them.
 * The code behind the name is derived from a secret that never leaves the server,
 * so one key says nothing about the others, and the client contains none of this.
 *
 * One-time links (monaco-einmal-<number>-<code>) work the same way with a random
 * number in them. They are not stored: the ledger remembers the ones used.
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

const NUMBER_LENGTH = 8;

/** A new key that only one player can redeem. */
export const onceKeyFor = (secret: string, id: string) => keyFor(secret, `${id}-einmal-${randomCode(NUMBER_LENGTH)}`);

export const keyFor = (secret: string, id: string) => `${id}-${codeFor(secret, id)}`;

export interface FoundGift {
  /** The key without its code: names it in the ledger. */
  id: string;
  gift: Gift;
  /** Only the first player gets it. */
  once: boolean;
}

/** What a key opens, or null when it is wrong. */
export function giftOf(secret: string, key: unknown): FoundGift | null {
  const m = typeof key === "string" && key.length <= 60 ? key.trim().match(/^([a-z-]+?)(?:-einmal-([a-z0-9]+))?-([a-z0-9]+)$/i) : null;
  if (!m) return null;
  const name = m[1].toLowerCase();
  const id = m[2] ? `${name}-einmal-${m[2].toUpperCase()}` : name;
  const code = Buffer.from(m[3].toUpperCase());
  if (!Object.hasOwn(GIFTS, name) || code.length !== CODE_LENGTH || !timingSafeEqual(code, Buffer.from(codeFor(secret, id)))) return null;
  return { id, gift: GIFTS[name], once: m[2] !== undefined };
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
