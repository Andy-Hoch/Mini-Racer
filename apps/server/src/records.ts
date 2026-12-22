import type { Leaderboard, LeaderboardEntry } from "@mini-racer/protocol";
import type { Db } from "./db";

const SHOWN = 50;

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

  /** The best lap of every driver on a track, with one car or with any. */
  leaderboard(userId: number, track: string, car: string | null): Leaderboard {
    const rows = this.db
      .prepare(
        `WITH best AS (
           SELECT user_id, car, time, at, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY time, at) AS n
           FROM records WHERE track = ?1 AND (?2 IS NULL OR car = ?2)
         ), ranked AS (
           SELECT user_id, car, time, ROW_NUMBER() OVER (ORDER BY time, at) AS rank FROM best WHERE n = 1
         )
         SELECT rank, user_id AS userId, name, car, time FROM ranked JOIN users ON users.id = user_id
         WHERE rank <= ?3 OR user_id = ?4 ORDER BY rank`,
      )
      .all(track, car, SHOWN, userId) as unknown as LeaderboardEntry[];
    return { entries: rows.filter((r) => r.rank <= SHOWN), me: rows.find((r) => r.userId === userId) ?? null };
  }
}
