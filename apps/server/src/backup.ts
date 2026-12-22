import { existsSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { readConfig } from "./config";

/** Copies the live database to backup.db. Works while the game is running. */
const { dataDir } = readConfig();
const source = join(dataDir, "mini-racer.db");
if (existsSync(source)) {
  const target = join(dataDir, "backup.db");
  const partial = `${target}.partial`;
  rmSync(partial, { force: true });
  const db = new DatabaseSync(source, { readOnly: true });
  await backup(db, partial);
  db.close();
  renameSync(partial, target);
}
