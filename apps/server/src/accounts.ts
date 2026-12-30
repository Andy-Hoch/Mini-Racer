import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { cleanName, cleanUsername, PASSWORD_MIN, type Preferences, type Profile, type Trophy } from "@mini-racer/protocol";
import { CARS, isChristmas, NO_TUNING, randomPaint, START_COINS, trackAccess, type CarTuning, type TrackAccess } from "@mini-racer/sim";
import { tx, type Db } from "./db";
import { AppError } from "./errors";

const DAY = 86_400_000;
/** Idle guests without any progress are forgotten after this long. */
const EMPTY_GUEST_DAYS = 30;
export const SESSION_DAYS = 400;

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/** scrypt with a moderate cost: about 50 ms on a small server. */
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? reject(e) : resolve(key))),
  );
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}:${(await derive(password, salt)).toString("base64")}`;
}

async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":").map((s) => Buffer.from(s, "base64"));
  return timingSafeEqual(await derive(password, salt), key);
}

function checkNewPassword(password: unknown): string {
  if (typeof password !== "string" || password.length < PASSWORD_MIN || password.length > 200)
    throw new AppError("invalid", `Das Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.`);
  return password;
}

/** Without letters and digits that look alike. */
export const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function randomCode(length: number): string {
  return Array.from({ length }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
}
const plainCode = (v: unknown) => (typeof v === "string" ? v.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");

export class Accounts {
  /** Failed logins per user name: slows down guessing even from many addresses. */
  private failures = new Map<string, { count: number; until: number }>();

  constructor(private db: Db) {}

  /** A new guest with a session. */
  createGuest(rawName: unknown): string {
    const name = cleanName(rawName);
    if (!name) throw new AppError("invalid", "Der Name braucht 2 bis 16 Buchstaben oder Ziffern.");
    const now = Date.now();
    return tx(this.db, () => {
      const { lastInsertRowid } = this.db
        .prepare("INSERT INTO users (name, coins, created_at, seen_at) VALUES (?, ?, ?, ?)")
        .run(name, START_COINS, now, now);
      const id = Number(lastInsertRowid);
      this.db.prepare("INSERT INTO ledger (user_id, coins, reason, at) VALUES (?, ?, 'start', ?)").run(id, START_COINS, now);
      for (const car of CARS) if (car.price === 0) this.addCar(id, car.id);
      return this.createSession(id);
    });
  }

  addCar(userId: number, carId: string): void {
    const stock = JSON.stringify(NO_TUNING);
    this.db.prepare("INSERT INTO cars (user_id, car, tuning, max_tuning, paint) VALUES (?, ?, ?, ?, ?)").run(userId, carId, stock, stock, randomPaint());
  }

  private createSession(userId: number): string {
    const token = randomBytes(32).toString("base64url");
    this.db.prepare("INSERT INTO sessions (token, user_id, seen_at) VALUES (?, ?, ?)").run(sha(token), userId, Date.now());
    return token;
  }

  /** User id behind a session token, or null. */
  authenticate(token: string | undefined): number | null {
    if (!token) return null;
    const row = this.db.prepare("SELECT user_id, seen_at FROM sessions WHERE token = ?").get(sha(token)) as { user_id: number; seen_at: number } | undefined;
    const now = Date.now();
    if (!row || row.seen_at < now - SESSION_DAYS * DAY) return null;
    if (row.seen_at < now - DAY / 24) {
      this.db.prepare("UPDATE sessions SET seen_at = ? WHERE token = ?").run(now, sha(token));
      this.db.prepare("UPDATE users SET seen_at = ? WHERE id = ?").run(now, row.user_id);
    }
    return row.user_id;
  }

  logout(token: string | undefined): void {
    if (token) this.db.prepare("DELETE FROM sessions WHERE token = ?").run(sha(token));
  }

  rename(userId: number, rawName: unknown): void {
    const name = cleanName(rawName);
    if (!name) throw new AppError("invalid", "Der Name braucht 2 bis 16 Buchstaben oder Ziffern.");
    this.db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, userId);
  }

  /** Turns a guest into an account with user name and password. Returns the recovery code. */
  async secure(userId: number, rawUsername: unknown, rawPassword: unknown): Promise<string> {
    const username = cleanUsername(rawUsername);
    if (!username) throw new AppError("invalid", "Der Benutzername braucht 3 bis 20 Zeichen: a–z, 0–9, Punkt, Strich.");
    const password = await hashPassword(checkNewPassword(rawPassword));
    const recovery = randomCode(16);
    return tx(this.db, () => {
      if (this.db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) throw new AppError("conflict", "Dieser Benutzername ist schon vergeben.");
      const done = this.db
        .prepare("UPDATE users SET username = ?, password = ?, recovery = ? WHERE id = ? AND username IS NULL")
        .run(username, password, sha(recovery), userId);
      if (!done.changes) throw new AppError("conflict", "Dieses Konto ist schon gesichert.");
      return recovery.match(/.{4}/g)!.join("-");
    });
  }

  private guard(username: string): void {
    const f = this.failures.get(username);
    if (f && f.until > Date.now() && f.count >= 10) throw new AppError("rate", "Zu viele Versuche. Warte eine Viertelstunde.");
  }

  private failed(username: string): void {
    const now = Date.now();
    if (this.failures.size > 10_000) for (const [k, f] of this.failures) if (f.until < now) this.failures.delete(k);
    const f = this.failures.get(username);
    this.failures.set(username, { count: f && f.until > now ? f.count + 1 : 1, until: now + 15 * 60_000 });
  }

  async login(rawUsername: unknown, password: unknown): Promise<string> {
    const username = cleanUsername(rawUsername) ?? "";
    this.guard(username);
    const row = this.db.prepare("SELECT id, password FROM users WHERE username = ?").get(username) as { id: number; password: string } | undefined;
    // Unknown names take just as long, so nobody can probe which ones exist.
    const stored = row?.password ?? `${Buffer.alloc(16).toString("base64")}:${Buffer.alloc(32).toString("base64")}`;
    const ok = await checkPassword(typeof password === "string" ? password.slice(0, 200) : "", stored);
    if (!row || !ok) {
      this.failed(username);
      throw new AppError("invalid", "Benutzername oder Passwort stimmt nicht.");
    }
    this.failures.delete(username);
    return this.createSession(row.id);
  }

  /** New password with the recovery code. Ends all other sessions. Returns a session and the next code. */
  async recover(rawUsername: unknown, code: unknown, rawPassword: unknown): Promise<{ token: string; recoveryCode: string }> {
    const username = cleanUsername(rawUsername) ?? "";
    this.guard(username);
    const password = await hashPassword(checkNewPassword(rawPassword));
    const next = randomCode(16);
    const row = this.db
      .prepare("UPDATE users SET password = ?, recovery = ? WHERE username = ? AND recovery = ? RETURNING id")
      .get(password, sha(next), username, sha(plainCode(code))) as { id: number } | undefined;
    if (!row) {
      this.failed(username);
      throw new AppError("invalid", "Benutzername oder Wiederherstellungscode stimmt nicht.");
    }
    this.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.id);
    this.failures.delete(username);
    return { token: this.createSession(row.id), recoveryCode: next.match(/.{4}/g)!.join("-") };
  }

  profile(userId: number): Profile {
    const u = this.db.prepare("SELECT id, name, username, coins, xp, preferences FROM users WHERE id = ?").get(userId) as {
      id: number; name: string; username: string | null; coins: number; xp: number; preferences: string;
    };
    const cars = this.db.prepare("SELECT car, tuning, max_tuning, paint FROM cars WHERE user_id = ?").all(userId) as {
      car: string; tuning: string; max_tuning: string; paint: number;
    }[];
    const tracks = this.db.prepare("SELECT track FROM tracks WHERE user_id = ?").all(userId) as { track: string }[];
    const records = this.db.prepare("SELECT track, car, time FROM records WHERE user_id = ?").all(userId) as { track: string; car: string; time: number }[];
    const won = this.db.prepare("SELECT place, COUNT(*) AS n FROM trophies WHERE user_id = ? GROUP BY place").all(userId) as { place: number; n: number }[];
    const trophies = [1, 2, 3].map((p) => won.find((t) => t.place === p)?.n ?? 0) as Profile["trophies"];
    return {
      ...u,
      trophies,
      preferences: JSON.parse(u.preferences) as Preferences,
      owned: cars.map((c) => c.car),
      tracks: tracks.map((t) => t.track),
      tuning: Object.fromEntries(cars.map((c) => [c.car, { ...NO_TUNING, ...(JSON.parse(c.tuning) as CarTuning) }])),
      maxTuning: Object.fromEntries(cars.map((c) => [c.car, { ...NO_TUNING, ...(JSON.parse(c.max_tuning) as CarTuning) }])),
      paint: Object.fromEntries(cars.map((c) => [c.car, c.paint])),
      records: Object.fromEntries(records.map((r) => [`${r.track}:${r.car}`, r.time])),
    };
  }

  /** Everything won in grands prix, the newest first. */
  trophies(userId: number): Trophy[] {
    return this.db.prepare("SELECT place, races, drivers, at FROM trophies WHERE user_id = ? ORDER BY at DESC").all(userId) as unknown as Trophy[];
  }

  trackAccess(userId: number, trackId: string): TrackAccess {
    const { xp, tracks } = this.profile(userId);
    return trackAccess(trackId, xp, tracks);
  }

  /** Whether the player may race on this track: by EP (premium: bought as well), by an unlock link, at Christmas on all of them. */
  trackOpen(userId: number, trackId: string): boolean {
    return isChristmas() || this.trackAccess(userId, trackId) === "open";
  }

  /** Comfort settings: the client checks them when it reads them, here only shape and size matter. */
  setPreferences(userId: number, raw: unknown): void {
    const flat = (v: unknown) =>
      Object.fromEntries(
        Object.entries(v && typeof v === "object" ? v : {})
          .filter(([k, x]) => k.length <= 20 && ((typeof x === "string" && x.length <= 40) || (typeof x === "number" && Number.isFinite(x))))
          .slice(0, 12),
      );
    const p = (raw ?? {}) as Preferences;
    this.db.prepare("UPDATE users SET preferences = ? WHERE id = ?").run(JSON.stringify({ prefs: flat(p.prefs), settings: flat(p.settings) }), userId);
  }

  /** Forgets old sessions, old runs and guests who never drove. A best lap counts even without EP: given up races bring none. */
  cleanUp(): void {
    const now = Date.now();
    this.db.prepare("DELETE FROM sessions WHERE seen_at < ?").run(now - SESSION_DAYS * DAY);
    this.db.prepare("DELETE FROM runs WHERE started_at < ?").run(now - 7 * DAY);
    this.db
      .prepare("DELETE FROM users WHERE username IS NULL AND xp = 0 AND seen_at < ? AND id NOT IN (SELECT user_id FROM records)")
      .run(now - EMPTY_GUEST_DAYS * DAY);
  }
}
