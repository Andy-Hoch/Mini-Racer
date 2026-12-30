import type { Awards, BadgeState, OtherRecord, TrackRecord, Trophy } from "@mini-racer/protocol";
import { BADGES, trackOfKey, TRACKS, TUNING_PARTS, type BadgeId, type CarTuning } from "@mini-racer/sim";
import type { Db } from "./db";
import { onTrack } from "./records";

/** How far a driver is: the number that counts, and when it reached 1, 2, 3 ... as far as that is known. */
interface Progress {
  value: number;
  /** The moment a goal was reached; undefined: not known, so now. */
  when: (goal: number) => number | undefined;
}

/** Own best lap on each track, and how it compares. A lap counts whatever the layout was when it was driven. */
function trackRecords(db: Db, userId: number): TrackRecord[] {
  const best = db.prepare(`SELECT car, time, at FROM records WHERE user_id = ?1 AND ${onTrack(2)} ORDER BY time, at LIMIT 1`);
  const field = db.prepare(
    `SELECT COUNT(*) AS drivers, COALESCE(SUM(time < ?2 OR (time = ?2 AND at < ?3)), 0) + 1 AS rank
     FROM (SELECT MIN(time) AS time, at FROM records WHERE ${onTrack(1)} GROUP BY user_id)`,
  );
  return TRACKS.flatMap(({ id }) => {
    const mine = best.get(userId, id) as { car: string; time: number; at: number } | undefined;
    if (!mine) return [];
    const { drivers, rank } = field.get(id, mine.time, mine.at) as { drivers: number; rank: number };
    return [{ trackId: id, ...mine, rank, drivers }];
  });
}

/** All records that are not among `best`: nothing in the database stays hidden. */
function otherRecords(db: Db, userId: number, best: TrackRecord[]): OtherRecord[] {
  const rows = db.prepare("SELECT track, car, time, at FROM records WHERE user_id = ? ORDER BY time, at").all(userId) as { track: string; car: string; time: number; at: number }[];
  const top = new Set(best.map((b) => b.trackId));
  // The first one of each of these tracks is its best lap.
  return rows.map(({ track, ...r }) => ({ trackId: trackOfKey(track), ...r })).filter((r) => !top.delete(r.trackId));
}

/** Fastest of several; alone on a track there is nobody to beat. */
export const leads = (r: TrackRecord) => r.rank === 1 && r.drivers > 1;

function progress(db: Db, userId: number, records: TrackRecord[]): Record<BadgeId, Progress> {
  const times = (sql: string) => (db.prepare(sql).all(userId) as { at: number }[]).map((r) => r.at);
  const counted = (at: number[]): Progress => {
    const sorted = [...at].sort((a, b) => a - b);
    return { value: sorted.length, when: (goal) => sorted[goal - 1] };
  };
  const last = (sql: string) => () => (db.prepare(sql).get(userId) as { at: number | null }).at ?? undefined;
  const cars = db.prepare("SELECT max_tuning FROM cars WHERE user_id = ?").all(userId) as { max_tuning: string }[];
  const levels = cars.map((c) => {
    const fitted = JSON.parse(c.max_tuning) as Partial<CarTuning>;
    return TUNING_PARTS.reduce((sum, p) => sum + (fitted[p.id] ?? 0), 0);
  });
  return {
    weltenbummler: counted(records.map((r) => r.at)),
    streckenkoenig: counted(records.filter(leads).map((r) => r.at)),
    // Without EP there was no rival worth the name (see onlineResult).
    seriensieger: counted(times("SELECT finished_at AS at FROM race_results JOIN races ON races.id = race_id WHERE user_id = ? AND place = 1 AND time IS NOT NULL AND xp > 0")),
    sammler: { value: cars.length, when: last("SELECT MAX(at) AS at FROM ledger WHERE user_id = ? AND (reason LIKE 'car:%' OR reason LIKE 'key:%' OR reason = 'old-save')") },
    schrauber: { value: Math.max(0, ...levels), when: last("SELECT MAX(at) AS at FROM ledger WHERE user_id = ? AND (reason LIKE 'workshop:%' OR reason = 'old-save')") },
    champion: {
      value: (db.prepare("SELECT xp FROM users WHERE id = ?").get(userId) as { xp: number }).xp,
      when: (goal) =>
        (db.prepare("SELECT MIN(at) AS at FROM (SELECT at, SUM(xp) OVER (ORDER BY id) AS total FROM ledger WHERE user_id = ?) WHERE total >= ?").get(userId, goal) as { at: number | null }).at ?? undefined,
    },
    maschinenstuermer: counted(times("SELECT at FROM solo_wins WHERE user_id = ?")),
    durchmarsch: counted(times("SELECT at FROM trophies WHERE user_id = ? AND sweep = 1")),
  };
}

/** Hands out every badge the driver has reached by now. Won ones stay. */
export function checkBadges(db: Db, userId: number, records = trackRecords(db, userId)): Record<BadgeId, Progress> {
  const all = progress(db, userId, records);
  const put = db.prepare("INSERT OR IGNORE INTO badges (user_id, badge, tier, at) VALUES (?, ?, ?, ?)");
  for (const { id, goals } of BADGES)
    goals.forEach((goal, tier) => {
      if (all[id].value >= goal) put.run(userId, id, tier, all[id].when(goal) ?? Date.now());
    });
  return all;
}

/** How many steps of each badge the driver has won. */
export function badgesOf(db: Db, userId: number): Record<string, number> {
  const rows = db.prepare("SELECT badge, COUNT(*) AS n FROM badges WHERE user_id = ? GROUP BY badge").all(userId) as { badge: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.badge, r.n]));
}

/** Everything for the trophies page. */
export function awardsOf(db: Db, userId: number): Awards {
  const records = trackRecords(db, userId);
  const all = checkBadges(db, userId, records);
  const won = db.prepare("SELECT badge, tier, at FROM badges WHERE user_id = ? ORDER BY tier").all(userId) as { badge: string; tier: number; at: number }[];
  return {
    cups: db.prepare("SELECT place, races, drivers, at FROM trophies WHERE user_id = ? ORDER BY at DESC").all(userId) as unknown as Trophy[],
    records,
    others: otherRecords(db, userId, records),
    badges: BADGES.map(({ id }): BadgeState => ({ id, value: all[id].value, earned: won.filter((w) => w.badge === id).map((w) => w.at) })),
  };
}
