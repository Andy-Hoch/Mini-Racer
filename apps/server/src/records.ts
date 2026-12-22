import type { Db } from "./db";

export class Records {
  constructor(private db: Db) {}

  best(userId: number, track: string, car: string): number | null {
    const row = this.db.prepare("SELECT time FROM records WHERE user_id = ? AND track = ? AND car = ?").get(userId, track, car) as { time: number } | undefined;
    return row?.time ?? null;
  }

  /** Keeps the lap if it beats the driver's record. */
  submit(userId: number, track: string, car: string, time: number, ghost: string): void {
    this.db
      .prepare(
        `INSERT INTO records (user_id, track, car, time, ghost, at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET time = excluded.time, ghost = excluded.ghost, at = excluded.at WHERE excluded.time < records.time`,
      )
      .run(userId, track, car, time, ghost, Date.now());
  }

  ghost(userId: number, track: string, car: string): string | null {
    const row = this.db.prepare("SELECT ghost FROM records WHERE user_id = ? AND track = ? AND car = ?").get(userId, track, car) as { ghost: string } | undefined;
    return row?.ghost ?? null;
  }
}
