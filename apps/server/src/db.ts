import { mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Each entry runs once, in order. Never change one that has been released: append a new one. */
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    username TEXT UNIQUE,
    password TEXT,
    recovery TEXT,
    coins INTEGER NOT NULL CHECK (coins >= 0),
    xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
    preferences TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    seen_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seen_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE cars (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    car TEXT NOT NULL,
    tuning TEXT NOT NULL,
    paint INTEGER NOT NULL,
    PRIMARY KEY (user_id, car)
  ) STRICT;

  CREATE TABLE runs (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    setup TEXT NOT NULL,
    version TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('open', 'checking', 'done', 'void')),
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    result TEXT
  ) STRICT;
  CREATE INDEX runs_user ON runs(user_id, status);

  CREATE TABLE records (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track TEXT NOT NULL,
    car TEXT NOT NULL,
    time REAL NOT NULL,
    ghost TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (user_id, track, car)
  ) STRICT;
  CREATE INDEX records_best ON records(track, time);

  CREATE TABLE ledger (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coins INTEGER NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL,
    at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX ledger_user ON ledger(user_id);
  `,
  `
  CREATE TABLE races (
    id TEXT PRIMARY KEY,
    track TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    finished_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE race_results (
    race_id TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    car TEXT NOT NULL,
    place INTEGER NOT NULL,
    time REAL,
    best_lap REAL,
    coins INTEGER NOT NULL,
    xp INTEGER NOT NULL,
    PRIMARY KEY (race_id, user_id)
  ) STRICT;
  CREATE INDEX race_results_user ON race_results(user_id);
  `,
  // `tuning` is what is fitted, `max_tuning` what is paid for.
  `
  ALTER TABLE cars ADD COLUMN max_tuning TEXT NOT NULL DEFAULT '{}';
  UPDATE cars SET max_tuning = tuning;
  `,
  // Premium tracks bought.
  `
  CREATE TABLE tracks (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track TEXT NOT NULL,
    PRIMARY KEY (user_id, track)
  ) STRICT;
  `,
  // Places 1 to 3 in grands prix.
  `
  CREATE TABLE trophies (
    cup_id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    place INTEGER NOT NULL,
    races INTEGER NOT NULL,
    drivers INTEGER NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (cup_id, user_id)
  ) STRICT;
  CREATE INDEX trophies_user ON trophies(user_id, place);
  `,
  // Badges, and what they count that was kept nowhere so far. Runs are forgotten after a week: what is still there is taken over.
  `
  CREATE TABLE badges (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    badge TEXT NOT NULL,
    tier INTEGER NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (user_id, badge, tier)
  ) STRICT;

  -- First win against the computer on "Schwer", by track.
  CREATE TABLE solo_wins (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (user_id, track)
  ) STRICT;
  INSERT INTO solo_wins (user_id, track, at)
    SELECT user_id, json_extract(setup, '$.trackId') AS track, MIN(finished_at) FROM runs
    WHERE status = 'done' AND finished_at IS NOT NULL AND track IS NOT NULL
      AND json_extract(setup, '$.mode') = 'race' AND json_extract(setup, '$.difficulty') = 'hard'
      AND json_extract(result, '$.result.finished') AND json_extract(result, '$.result.place') = 1
    GROUP BY user_id, track;

  -- Every race of the grand prix won.
  ALTER TABLE trophies ADD COLUMN sweep INTEGER NOT NULL DEFAULT 0;
  `,
  // The kart belongs to everybody. New drivers get it with their account, these are the earlier ones.
  `
  INSERT OR IGNORE INTO cars (user_id, car, tuning, max_tuning, paint)
    SELECT id, 'kart', '{"engine":0,"gearbox":0,"tires":0,"steering":0,"armor":0}', '{"engine":0,"gearbox":0,"tires":0,"steering":0,"armor":0}', ${0x2fb7b0} FROM users;
  `,
];

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  if (user_version > MIGRATIONS.length) throw new Error("Die Datenbank ist neuer als dieser Server.");
  // An older server cannot open the database afterwards, so the way back is a copy from before.
  if (user_version > 0 && user_version < MIGRATIONS.length && path !== ":memory:") keepCopy(db, `${path}.stand-${user_version}`);
  for (let v = user_version; v < MIGRATIONS.length; v++)
    tx(db, () => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  return db;
}

/** Without a complete copy the update does not go on: this throws, and nothing has been changed. */
function keepCopy(db: Db, target: string): void {
  const partial = `${target}.partial`;
  rmSync(partial, { force: true });
  db.prepare("VACUUM INTO ?").run(partial);
  renameSync(partial, target);
}

/** Runs `fn` in a transaction. Everything in it is synchronous, so nothing can slip in between. */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
