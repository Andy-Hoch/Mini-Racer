import { CARS, isChristmas, MAX_TUNING_LEVEL, NO_TUNING, PAINT_COLORS, PAINT_COST, trackPrice, TRACKS, TREASURE_COINS, TUNING_PARTS, upgradeCostBetween, carById, type CarTuning } from "@mini-racer/sim";
import type { OldSave } from "@mini-racer/protocol";
import type { Accounts } from "./accounts";
import { tx, type Db } from "./db";
import { AppError } from "./errors";
import type { FoundGift } from "./keys";

/** Books coins and EP; every change of a balance goes through here. */
export function book(db: Db, userId: number, coins: number, xp: number, reason: string): void {
  const done = db.prepare("UPDATE users SET coins = coins + ?, xp = xp + ? WHERE id = ? AND coins + ? >= 0").run(coins, xp, userId, coins);
  if (!done.changes) throw new AppError("invalid", "Dafür reichen deine Münzen nicht.");
  db.prepare("INSERT INTO ledger (user_id, coins, xp, reason, at) VALUES (?, ?, ?, ?, ?)").run(userId, coins, xp, reason, Date.now());
}

/** In the ledger: this account has taken over a save from before the server. */
const OLD_SAVE = "old-save";

export class Garage {
  constructor(
    private db: Db,
    private accounts: Accounts,
  ) {}

  buy(userId: number, carId: unknown): void {
    const car = CARS.find((c) => c.id === carId);
    if (!car) throw new AppError("invalid", "Dieses Auto gibt es nicht.");
    tx(this.db, () => {
      if (this.car(userId, car.id)) throw new AppError("conflict", "Dieses Auto gehört dir schon.");
      book(this.db, userId, -car.price, 0, `car:${car.id}`);
      this.accounts.addCar(userId, car.id);
    });
  }

  /** Premium tracks are bought once, when the EP are there. */
  buyTrack(userId: number, trackId: unknown): void {
    const track = TRACKS.find((t) => t.id === trackId);
    if (!track || !trackPrice(track.id)) throw new AppError("invalid", "Diese Strecke kann man nicht kaufen.");
    tx(this.db, () => {
      const access = this.accounts.trackAccess(userId, track.id);
      if (access === "open") throw new AppError("conflict", "Diese Strecke gehört dir schon.");
      if (access === "locked") throw new AppError("invalid", "Für diese Strecke fehlen dir noch EP.");
      book(this.db, userId, -trackPrice(track.id), 0, `track:${track.id}`);
      this.db.prepare("INSERT INTO tracks (user_id, track) VALUES (?, ?)").run(userId, track.id);
    });
  }

  /** Hands over what an unlock link opens, free of charge and for good. Using it again changes nothing.
   *  A one-time link counts as used once it opened something. */
  unlock(userId: number, { id, gift, once }: FoundGift): void {
    tx(this.db, () => {
      if (once) {
        const used = this.db.prepare("SELECT user_id FROM ledger WHERE reason = ?").get(`key:${id}`) as { user_id: number } | undefined;
        if (used && used.user_id !== userId) throw new AppError("conflict", "Dieser Einmal-Link wurde schon eingelöst.");
      }
      const tracks = gift.tracks.filter((t) => this.accounts.trackAccess(userId, t) !== "open");
      const cars = gift.cars.filter((c) => !this.car(userId, c));
      for (const t of tracks) this.db.prepare("INSERT INTO tracks (user_id, track) VALUES (?, ?)").run(userId, t);
      for (const c of cars) this.accounts.addCar(userId, c);
      if (tracks.length || cars.length) book(this.db, userId, 0, 0, `key:${id}`);
    });
  }

  /**
   * Cars, tuning and paint from a save of the time before the server, once per account. The browser's
   * word is all there is, so nothing in it is trusted to be well-formed. It only ever adds: levels
   * bought here stay, and a car already worked on here keeps the parts and the paint it has now.
   */
  adopt(userId: number, save: OldSave): void {
    const owned = Array.isArray(save.owned) ? save.owned : [];
    const tunings = (save.tuning ?? {}) as Record<string, Partial<Record<keyof CarTuning, unknown>> | null>;
    const paints = (save.paint ?? {}) as Record<string, unknown>;
    tx(this.db, () => {
      if (this.db.prepare("SELECT 1 FROM ledger WHERE user_id = ? AND reason = ?").get(userId, OLD_SAVE)) throw new AppError("conflict", "Ein alter Spielstand wurde hier schon übernommen.");
      let changed = false;
      for (const { id, price } of CARS) {
        if (price > 0 && !owned.includes(id)) continue;
        const old = { ...NO_TUNING };
        for (const p of TUNING_PARTS) {
          const level = tunings[id]?.[p.id];
          if (typeof level === "number") old[p.id] = Math.max(0, Math.min(MAX_TUNING_LEVEL, Math.round(level)));
        }
        if (!this.car(userId, id)) {
          this.accounts.addCar(userId, id);
          changed = true;
        }
        const car = this.car(userId, id)!;
        const max = { ...car.maxTuning };
        for (const p of TUNING_PARTS) max[p.id] = Math.max(max[p.id], old[p.id]);
        const untouched = !this.db.prepare("SELECT 1 FROM ledger WHERE user_id = ? AND reason = ?").get(userId, `workshop:${id}`);
        const paint = untouched && PAINT_COLORS.includes(paints[id] as number) ? (paints[id] as number) : car.paint;
        if (paint === car.paint && TUNING_PARTS.every((p) => max[p.id] === car.maxTuning[p.id])) continue;
        this.db
          .prepare("UPDATE cars SET tuning = ?, max_tuning = ?, paint = ? WHERE user_id = ? AND car = ?")
          .run(JSON.stringify(untouched ? max : car.tuning), JSON.stringify(max), paint, userId, id);
        changed = true;
      }
      if (changed) book(this.db, userId, 0, 0, OLD_SAVE);
    });
  }

  /** Whether the treasure of a track still lies there for this driver. */
  hasTreasure(userId: number, trackId: string): boolean {
    if (!TRACKS.find((t) => t.id === trackId)?.deadEnds) return false;
    return !this.db.prepare("SELECT 1 FROM ledger WHERE user_id = ? AND reason = ?").get(userId, `treasure:${trackId}`);
  }

  /** Books the treasure of a track, once per account. Returns the coins, 0 if it was found before. */
  takeTreasure(userId: number, trackId: string): number {
    return tx(this.db, () => {
      if (!this.hasTreasure(userId, trackId)) return 0;
      book(this.db, userId, TREASURE_COINS, 0, `treasure:${trackId}`);
      return TREASURE_COINS;
    });
  }

  /** `tuning` is what is fitted, `maxTuning` what is paid for. */
  car(userId: number, carId: string): { tuning: CarTuning; maxTuning: CarTuning; paint: number } | null {
    const row = this.db.prepare("SELECT tuning, max_tuning, paint FROM cars WHERE user_id = ? AND car = ?").get(userId, carId) as
      | { tuning: string; max_tuning: string; paint: number }
      | undefined;
    return row ? { tuning: JSON.parse(row.tuning) as CarTuning, maxTuning: { ...NO_TUNING, ...(JSON.parse(row.max_tuning) as CarTuning) }, paint: row.paint } : null;
  }

  /** What the player may race with: their own cars, at Christmas also all others as they leave the factory. */
  drivable(userId: number, carId: string): { tuning: CarTuning; paint: number } | null {
    const own = this.car(userId, carId);
    if (own || !isChristmas()) return own;
    const car = CARS.find((c) => c.id === carId);
    return car ? { tuning: { ...NO_TUNING }, paint: car.defaultColor } : null;
  }

  /** Fits the parts in `target` and an optional repaint, all or nothing. Only levels never paid for before cost something. */
  workshop(userId: number, carId: unknown, target: unknown, paint: unknown): void {
    if (typeof carId !== "string") throw new AppError("invalid", "Dieses Auto gibt es nicht.");
    const want = (target ?? {}) as Partial<Record<keyof CarTuning, unknown>>;
    if (paint !== null && paint !== undefined && !PAINT_COLORS.includes(paint as number)) throw new AppError("invalid", "Diese Farbe gibt es nicht.");
    tx(this.db, () => {
      const car = this.car(userId, carId);
      if (!car) throw new AppError("invalid", "Dieses Auto gehört dir nicht.");
      const next = { ...car.tuning };
      const max = { ...car.maxTuning };
      for (const p of TUNING_PARTS) {
        const level = want[p.id] ?? next[p.id];
        if (!Number.isInteger(level) || (level as number) < 0 || (level as number) > MAX_TUNING_LEVEL) throw new AppError("invalid", "Diese Tuningstufe gibt es nicht.");
        next[p.id] = level as number;
        max[p.id] = Math.max(max[p.id], next[p.id]);
      }
      const color = (paint as number | null | undefined) ?? car.paint;
      const cost = upgradeCostBetween(carById(carId), car.maxTuning, max) + (color !== car.paint ? PAINT_COST : 0);
      if (cost > 0) book(this.db, userId, -cost, 0, `workshop:${carId}`);
      this.db
        .prepare("UPDATE cars SET tuning = ?, max_tuning = ?, paint = ? WHERE user_id = ? AND car = ?")
        .run(JSON.stringify(next), JSON.stringify(max), color, userId, carId);
    });
  }
}
