import { CARS, MAX_TUNING_LEVEL, PAINT_COLORS, PAINT_COST, TUNING_PARTS, upgradeCostBetween, carById, type CarTuning } from "@mini-racer/sim";
import type { Accounts } from "./accounts";
import { tx, type Db } from "./db";
import { AppError } from "./errors";

/** Books coins and EP; every change of a balance goes through here. */
export function book(db: Db, userId: number, coins: number, xp: number, reason: string): void {
  const done = db.prepare("UPDATE users SET coins = coins + ?, xp = xp + ? WHERE id = ? AND coins + ? >= 0").run(coins, xp, userId, coins);
  if (!done.changes) throw new AppError("invalid", "Dafür reichen deine Münzen nicht.");
  db.prepare("INSERT INTO ledger (user_id, coins, xp, reason, at) VALUES (?, ?, ?, ?, ?)").run(userId, coins, xp, reason, Date.now());
}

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

  car(userId: number, carId: string): { tuning: CarTuning; paint: number } | null {
    const row = this.db.prepare("SELECT tuning, paint FROM cars WHERE user_id = ? AND car = ?").get(userId, carId) as { tuning: string; paint: number } | undefined;
    return row ? { tuning: JSON.parse(row.tuning) as CarTuning, paint: row.paint } : null;
  }

  /** Tuning up to `target` (never down) and an optional repaint, all or nothing. */
  workshop(userId: number, carId: unknown, target: unknown, paint: unknown): void {
    if (typeof carId !== "string") throw new AppError("invalid", "Dieses Auto gibt es nicht.");
    const want = (target ?? {}) as Partial<Record<keyof CarTuning, unknown>>;
    if (paint !== null && paint !== undefined && !PAINT_COLORS.includes(paint as number)) throw new AppError("invalid", "Diese Farbe gibt es nicht.");
    tx(this.db, () => {
      const car = this.car(userId, carId);
      if (!car) throw new AppError("invalid", "Dieses Auto gehört dir nicht.");
      const next = { ...car.tuning };
      for (const p of TUNING_PARTS) {
        const level = want[p.id] ?? next[p.id];
        if (!Number.isInteger(level) || (level as number) < 0 || (level as number) > MAX_TUNING_LEVEL) throw new AppError("invalid", "Diese Tuningstufe gibt es nicht.");
        next[p.id] = Math.max(next[p.id], level as number);
      }
      const color = (paint as number | null | undefined) ?? car.paint;
      const cost = upgradeCostBetween(carById(carId), car.tuning, next) + (color !== car.paint ? PAINT_COST : 0);
      if (cost === 0) return;
      book(this.db, userId, -cost, 0, `workshop:${carId}`);
      this.db.prepare("UPDATE cars SET tuning = ?, paint = ? WHERE user_id = ? AND car = ?").run(JSON.stringify(next), color, userId, carId);
    });
  }
}
