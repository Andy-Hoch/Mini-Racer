import { randomInt, randomUUID } from "node:crypto";
import type { FinishedRun, StartedRun, StartRunRequest } from "@mini-racer/protocol";
import { carOn, DIFFICULTY, TICK_RATE, trackKey, TRACKS, type RunSetup } from "@mini-racer/sim";
import type { Accounts } from "./accounts";
import { checkBadges } from "./badges";
import { VERSION } from "./config";
import { tx, type Db } from "./db";
import { AppError } from "./errors";
import { book, type Garage } from "./garage";
import type { Records } from "./records";
import type { Replayer } from "./replay";

/** Clocks and slow connections: this much more driving time than real time is fine. */
const TOLERANCE_MS = 3000;
const MAX_AGE_MS = 24 * 3600 * 1000;

interface RunRow {
  id: string;
  setup: string;
  version: string;
  status: "open" | "checking" | "done" | "void";
  started_at: number;
  result: string | null;
}

/** Single-player runs: the server hands out the race and later replays what the player did in it. */
export class Runs {
  constructor(
    private db: Db,
    private accounts: Accounts,
    private garage: Garage,
    private records: Records,
    private replay: Replayer,
  ) {
    // A restart interrupted these checks; the client sends them again.
    db.exec("UPDATE runs SET status = 'open' WHERE status = 'checking'");
  }

  start(userId: number, req: StartRunRequest): StartedRun {
    const def = TRACKS.find((t) => t.id === req.trackId);
    if (!def || (req.mode !== "race" && req.mode !== "timeTrial") || !Object.hasOwn(DIFFICULTY, req.difficulty)) throw new AppError("invalid", "Dieses Rennen gibt es nicht.");
    const car = this.garage.drivable(userId, String(req.carId));
    if (!car) throw new AppError("invalid", "Dieses Auto gehört dir nicht.");
    if (carOn(def, req.carId) !== req.carId) throw new AppError("invalid", "Dieses Auto ist auf dieser Strecke nicht erlaubt.");
    if (!this.accounts.trackOpen(userId, def.id)) throw new AppError("invalid", "Diese Strecke ist noch gesperrt.");
    const setup: RunSetup = {
      mode: req.mode,
      trackId: def.id,
      carId: req.carId,
      difficulty: req.difficulty,
      seed: randomInt(1, 2 ** 31),
      tuning: car.tuning,
      color: car.paint,
      // Finishing brings EP, so this holds until the first race is done, however often it is started.
      ...(req.mode === "race" && req.difficulty === "normal" && this.accounts.profile(userId).xp === 0 && { stockRivals: true }),
    };
    const id = randomUUID();
    tx(this.db, () => {
      // One race at a time: whoever starts a new one gives up the old one.
      this.db.prepare("UPDATE runs SET status = 'void' WHERE user_id = ? AND status = 'open'").run(userId);
      this.db
        .prepare("INSERT INTO runs (id, user_id, setup, version, status, started_at) VALUES (?, ?, ?, ?, 'open', ?)")
        .run(id, userId, JSON.stringify(setup), VERSION, Date.now());
    });
    return { id, setup };
  }

  async finish(userId: number, id: string, log: unknown): Promise<FinishedRun> {
    const run = this.db.prepare("SELECT id, setup, version, status, started_at, result FROM runs WHERE id = ? AND user_id = ?").get(id, userId) as RunRow | undefined;
    if (!run) throw new AppError("run_void", "Dieses Rennen kennt der Server nicht mehr.");
    // Sent twice because the first answer got lost: same answer, nothing booked again.
    if (run.status === "done") return { ...(JSON.parse(run.result!) as Omit<FinishedRun, "profile">), profile: this.accounts.profile(userId) };
    if (run.status === "checking") throw new AppError("busy", "Dieses Rennen wird gerade geprüft.");
    if (run.status === "void") throw new AppError("run_void", "Du hast inzwischen ein anderes Rennen gestartet, dieses zählt nicht mehr.");
    const age = Date.now() - run.started_at;
    if (run.version !== VERSION) this.reject(id, "Das Spiel wurde während des Rennens aktualisiert. Dieses Rennen kann leider nicht gewertet werden.");
    if (age > MAX_AGE_MS) this.reject(id, "Dieses Rennen ist zu lange her.");
    if (typeof log !== "string") throw new AppError("invalid", "Die Aufzeichnung fehlt.");

    if (!this.db.prepare("UPDATE runs SET status = 'checking' WHERE id = ? AND status = 'open'").run(id).changes) throw new AppError("busy", "Dieses Rennen wird gerade geprüft.");
    const setup = JSON.parse(run.setup) as RunSetup;
    const track = trackKey(TRACKS.find((t) => t.id === setup.trackId)!);
    let outcome;
    try {
      outcome = await this.replay({ setup, log, record: this.records.best(userId, track, setup.carId), maxTicks: Math.floor(((age + TOLERANCE_MS) / 1000) * TICK_RATE) });
    } catch (e) {
      this.db.prepare("UPDATE runs SET status = 'open' WHERE id = ?").run(id);
      throw e;
    }
    if (!outcome) this.reject(id, "Die Aufzeichnung dieses Rennens passt nicht.");
    const { result, ghost } = outcome;
    return tx(this.db, () => {
      const answer = { result, xpBefore: this.accounts.profile(userId).xp };
      if (result.bestLap !== null && ghost) this.records.submit(userId, track, setup.carId, result.bestLap, ghost);
      if (result.reward.total || result.xp) book(this.db, userId, result.reward.total, result.xp, `run:${id}`);
      this.db.prepare("UPDATE runs SET status = 'done', finished_at = ?, result = ? WHERE id = ?").run(Date.now(), JSON.stringify(answer), id);
      if (setup.mode === "race" && setup.difficulty === "hard" && result.finished && result.place === 1)
        this.db.prepare("INSERT OR IGNORE INTO solo_wins (user_id, track, at) VALUES (?, ?, ?)").run(userId, setup.trackId, Date.now());
      checkBadges(this.db, userId);
      return { ...answer, profile: this.accounts.profile(userId) };
    });
  }

  private reject(id: string, message: string): never {
    this.db.prepare("UPDATE runs SET status = 'void', finished_at = ? WHERE id = ?").run(Date.now(), id);
    throw new AppError("run_void", message);
  }
}
