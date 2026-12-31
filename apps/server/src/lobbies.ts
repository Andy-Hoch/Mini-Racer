import { randomInt, randomUUID } from "node:crypto";
import {
  CODE_LENGTH, decodeInputs, encodeFrame, LOBBY_SIZE, MAX_TVS,
  type ClientMessage, type LobbyState, type PublicLobby, type RaceEntrant, type RaceStart, type ServerMessage, type Standing, type TvMessage,
} from "@mini-racer/protocol";
import { carOn, cupBonus, encodeGhost, onlineResult, trackKey, TRACKS } from "@mini-racer/sim";
import { randomCode, type Accounts } from "./accounts";
import { checkBadges } from "./badges";
import { Cup } from "./cup";
import { tx, type Db } from "./db";
import { AppError } from "./errors";
import { book, type Garage } from "./garage";
import { OnlineRace } from "./race";
import type { Records } from "./records";

/** Time to come back after the connection broke. */
const COMEBACK_MS = 15_000;
const MAX_LOBBIES = 500;
/** Lobbies without a driver, held open by a TV alone. */
const MAX_EMPTY = 50;
const TICK_MS = 8;
/** With too many races going on, the next one of a grand prix tries again after this long. */
const RETRY_MS = 5000;

/** The browser at the other end of a WebSocket. */
export interface Connection {
  send(m: ServerMessage): void;
  /** Race data; may be dropped when the line is jammed, the next snapshot has everything. */
  sendBytes(b: Uint8Array): void;
  close(): void;
}

interface Member {
  id: number;
  carId: string;
  ready: boolean;
  conn: Connection | null;
  /** When the connection broke. */
  lostAt: number;
}

interface RunningRace {
  id: string;
  seed: number;
  race: OnlineRace;
  entrants: RaceEntrant[];
  startedAt: number;
}

interface Lobby {
  code: string;
  /** Null while there is no driver. */
  hostId: number | null;
  trackId: string;
  isPublic: boolean;
  /** In order of arrival. */
  members: Map<number, Member>;
  kicked: Set<number>;
  running: RunningRace | null;
  /** Null: single races. */
  cup: Cup | null;
  tvs: Set<Connection>;
  /** When a TV was last seen here: it may come back to an empty lobby. */
  tvLostAt: number;
}

/** What a grand prix brings one driver. */
interface Prize {
  userId: number;
  place: number;
  bonus: number;
  trophy: boolean;
}

export interface LobbiesOptions {
  /** Milliseconds; tests let time run faster. */
  now?: () => number;
  maxRaces?: number;
}

/** All lobbies and the races in them. They live in memory: a restart ends them. */
export class Lobbies {
  private lobbies = new Map<string, Lobby>();
  private byUser = new Map<number, Lobby>();
  private byTv = new Map<Connection, Lobby>();
  private timer: NodeJS.Timeout | null = null;
  private now: () => number;
  private maxRaces: number;

  constructor(
    private db: Db,
    private accounts: Accounts,
    private garage: Garage,
    private records: Records,
    o: LobbiesOptions = {},
  ) {
    this.now = o.now ?? (() => performance.now());
    this.maxRaces = o.maxRaces ?? 6;
  }

  /** A browser connected: if its driver was in a lobby, they are back in it. */
  connect(userId: number, conn: Connection): void {
    const lobby = this.byUser.get(userId);
    const m = lobby?.members.get(userId);
    if (!lobby || !m) {
      conn.send({ t: "out", message: null });
      return;
    }
    if (m.conn && m.conn !== conn) {
      m.conn.send({ t: "bye", error: "conflict", message: "Du spielst in einem anderen Fenster weiter." });
      m.conn.close();
    }
    m.conn = conn;
    this.broadcast(lobby);
    this.sendRace(lobby, m);
  }

  disconnect(userId: number, conn: Connection): void {
    const lobby = this.byUser.get(userId);
    const m = lobby?.members.get(userId);
    if (!lobby || !m || m.conn !== conn) return;
    m.conn = null;
    m.lostAt = this.now();
    const racer = this.racerOf(lobby, userId);
    if (racer >= 0) lobby.running!.race.release(racer);
    this.broadcast(lobby);
    this.wake();
  }

  /** Keys of a driver in a race. */
  input(userId: number, bytes: Uint8Array): void {
    const lobby = this.byUser.get(userId);
    const racer = lobby ? this.racerOf(lobby, userId) : -1;
    const m = racer >= 0 ? decodeInputs(bytes) : null;
    if (m) lobby!.running!.race.input(racer, m.firstTick, m.commands);
  }

  handle(userId: number, conn: Connection, m: ClientMessage): void {
    if (m.t === "create") return this.create(userId, conn);
    if (m.t === "join") return this.join(userId, conn, m.code);
    if (m.t === "ping") return conn.send({ t: "pong", at: m.at });
    const lobby = this.byUser.get(userId);
    const me = lobby?.members.get(userId);
    if (!lobby || !me) return conn.send({ t: "out", message: null });
    if (m.t === "leave") {
      this.remove(lobby, userId);
      return conn.send({ t: "out", message: null });
    }
    if (m.t === "car") {
      if (!this.garage.drivable(userId, m.carId)) throw new AppError("invalid", "Dieses Auto gehört dir nicht.");
      me.carId = m.carId;
    } else if (m.t === "ready") me.ready = m.ready;
    else {
      if (lobby.hostId !== userId) throw new AppError("invalid", "Das darf nur, wer die Lobby leitet.");
      if (m.t === "public") lobby.isPublic = m.on;
      else if (m.t === "track") {
        if (lobby.cup && !lobby.cup.open) throw new AppError("invalid", "Der Grand Prix läuft schon.");
        if (!TRACKS.some((t) => t.id === m.trackId) || !this.accounts.trackOpen(userId, m.trackId)) throw new AppError("invalid", "Diese Strecke ist bei dir noch gesperrt.");
        lobby.trackId = m.trackId;
        lobby.cup = null;
      } else if (m.t === "cup") {
        if (lobby.cup && !lobby.cup.open) throw new AppError("invalid", "Der Grand Prix läuft schon.");
        if (lobby.running) throw new AppError("invalid", "Das Rennen läuft noch.");
        if (m.tracks.some((id) => !TRACKS.some((t) => t.id === id) || !this.accounts.trackOpen(userId, id))) throw new AppError("invalid", "Eine dieser Strecken ist bei dir noch gesperrt.");
        lobby.cup = new Cup(randomUUID(), m.tracks);
        lobby.trackId = m.tracks[0];
      } else if (m.t === "pause") {
        if (!lobby.cup?.between || (lobby.cup.phase === "paused") === m.on) return;
        if (m.on) lobby.cup.pause();
        else lobby.cup.resume(this.now());
      } else if (m.t === "endCup") {
        // A race going on is driven to its end first.
        if (!lobby.cup?.between) return;
        lobby.cup.end();
      } else if (m.t === "kick") {
        const other = lobby.members.get(m.id);
        if (!other || m.id === userId) return;
        lobby.kicked.add(m.id);
        this.remove(lobby, m.id);
        other.conn?.send({ t: "out", message: "Du wurdest aus der Lobby entfernt." });
        return;
      } else return this.start(lobby);
    }
    this.broadcast(lobby);
  }

  /** A TV opens a lobby or wants to see one. */
  handleTv(conn: Connection, m: TvMessage): void {
    if (m.t === "ping") return conn.send({ t: "pong", at: m.at });
    const old = this.byTv.get(conn);
    let lobby: Lobby | undefined;
    if (m.t === "open") {
      // Still alone in the one opened before: no need for another.
      if (old && !old.members.size) return this.broadcast(old);
      if ([...this.lobbies.values()].filter((l) => !l.members.size).length >= MAX_EMPTY) throw new AppError("busy", "Gerade sind zu viele Lobbys offen. Versuch es gleich noch einmal.");
      lobby = this.newLobby();
    } else {
      lobby = this.lobbies.get(m.code);
      if (!lobby) throw new AppError("invalid", "Diese Lobby gibt es nicht (mehr).");
      if (!lobby.tvs.has(conn) && lobby.tvs.size >= MAX_TVS) throw new AppError("invalid", "Bei dieser Lobby schauen schon genug Fernseher zu.");
    }
    if (old !== lobby) this.unwatch(conn);
    lobby.tvs.add(conn);
    this.byTv.set(conn, lobby);
    this.broadcast(lobby);
    this.showRace(lobby, conn);
  }

  /** A TV is gone. */
  unwatch(conn: Connection): void {
    const lobby = this.byTv.get(conn);
    if (!lobby) return;
    this.byTv.delete(conn);
    lobby.tvs.delete(conn);
    lobby.tvLostAt = this.now();
    this.broadcast(lobby);
    // An empty lobby is cleared away a moment later.
    this.wake();
  }

  /** Lobbies live as long as somebody is there, or a TV that may come back. */
  private alive(lobby: Lobby): boolean {
    return lobby.members.size > 0 || lobby.tvs.size > 0 || this.now() - lobby.tvLostAt <= COMEBACK_MS;
  }

  publicList(): PublicLobby[] {
    return [...this.lobbies.values()]
      .filter((l) => l.isPublic && l.hostId !== null && l.members.size < LOBBY_SIZE)
      .slice(-50)
      .map((l) => ({ code: l.code, host: this.accounts.profile(l.hostId!).name, trackId: l.trackId, players: l.members.size, racing: l.running !== null }));
  }

  private newMember(userId: number, conn: Connection): Member {
    const { owned, preferences } = this.accounts.profile(userId);
    const last = String(preferences.settings?.carId);
    return { id: userId, carId: this.garage.drivable(userId, last) ? last : owned[0], ready: false, conn, lostAt: 0 };
  }

  private create(userId: number, conn: Connection): void {
    const lobby = this.newLobby();
    this.enter(lobby, userId, conn);
  }

  private newLobby(): Lobby {
    if (this.lobbies.size >= MAX_LOBBIES) throw new AppError("busy", "Gerade sind zu viele Lobbys offen. Versuch es gleich noch einmal.");
    let code: string;
    do code = randomCode(CODE_LENGTH);
    while (this.lobbies.has(code));
    const lobby: Lobby = {
      code,
      hostId: null,
      trackId: TRACKS[0].id,
      isPublic: false,
      members: new Map(),
      kicked: new Set(),
      running: null,
      cup: null,
      tvs: new Set(),
      tvLostAt: -Infinity,
    };
    this.lobbies.set(code, lobby);
    return lobby;
  }

  private enter(lobby: Lobby, userId: number, conn: Connection): void {
    this.leaveOld(userId, conn);
    lobby.members.set(userId, this.newMember(userId, conn));
    lobby.hostId ??= userId;
    this.byUser.set(userId, lobby);
    this.broadcast(lobby);
  }

  private join(userId: number, conn: Connection, code: string): void {
    const lobby = this.lobbies.get(code);
    if (!lobby) throw new AppError("invalid", "Diese Lobby gibt es nicht (mehr).");
    // Already in: a reload or the invitation link clicked twice.
    if (lobby.members.has(userId)) return this.connect(userId, conn);
    if (lobby.kicked.has(userId)) throw new AppError("invalid", "Du wurdest aus dieser Lobby entfernt.");
    if (lobby.members.size >= LOBBY_SIZE) throw new AppError("invalid", "Diese Lobby ist voll.");
    this.enter(lobby, userId, conn);
  }

  private leaveOld(userId: number, conn: Connection): void {
    const old = this.byUser.get(userId);
    if (!old) return;
    const before = old.members.get(userId)!.conn;
    this.remove(old, userId);
    if (before && before !== conn) before.send({ t: "out", message: "Du bist jetzt in einer anderen Lobby." });
  }

  private remove(lobby: Lobby, userId: number): void {
    const racer = this.racerOf(lobby, userId);
    if (racer >= 0) lobby.running!.race.abandon(racer);
    lobby.members.delete(userId);
    this.byUser.delete(userId);
    if (!lobby.members.size) {
      lobby.hostId = null;
      // The next to come starts afresh.
      lobby.isPublic = false;
      lobby.kicked.clear();
      lobby.cup = null;
      // The race still counts for those who finished it.
      if (lobby.running) this.finish(lobby);
      if (this.alive(lobby)) this.broadcast(lobby);
      else this.lobbies.delete(lobby.code);
      return;
    }
    if (lobby.hostId === userId) {
      const next = [...lobby.members.values()].find((m) => m.conn) ?? lobby.members.values().next().value!;
      lobby.hostId = next.id;
    }
    this.broadcast(lobby);
  }

  private racerOf(lobby: Lobby, userId: number): number {
    return lobby.running && lobby.members.has(userId) ? lobby.running.entrants.findIndex((e) => e.userId === userId) : -1;
  }

  /** Replaces a track or cars that may not be raced (any more): a new host has fewer tracks, or Christmas is over. */
  private tidy(lobby: Lobby): boolean {
    let changed = false;
    const { hostId, cup } = lobby;
    // The tracks of a grand prix that has begun stay as they are.
    if (hostId !== null && (!cup || cup.open)) {
      const open = (id: string) => this.accounts.trackOpen(hostId, id);
      if (cup?.phase === "planned" && !cup.tracks.every(open)) {
        lobby.cup = new Cup(cup.id, cup.tracks.map((id) => (open(id) ? id : TRACKS[0].id)));
        lobby.trackId = lobby.cup.trackId;
        changed = true;
      } else if (!open(lobby.trackId)) {
        lobby.trackId = TRACKS[0].id;
        changed = true;
      }
    }
    for (const m of lobby.members.values()) {
      if (this.garage.drivable(m.id, m.carId)) continue;
      m.carId = this.accounts.profile(m.id).owned[0];
      m.ready = false;
      changed = true;
    }
    return changed;
  }

  /** The host starts a race or a whole grand prix. */
  private start(lobby: Lobby): void {
    if (lobby.running) throw new AppError("invalid", "Das Rennen läuft schon.");
    if (lobby.cup && !lobby.cup.open) throw new AppError("invalid", "Der Grand Prix geht von selbst weiter.");
    if (this.tidy(lobby)) {
      this.broadcast(lobby);
      throw new AppError("invalid", "Weihnachten ist vorbei. Schaut noch einmal nach Strecke und Autos.");
    }
    const drivers = [...lobby.members.values()].filter((m) => m.conn);
    if (drivers.length < 2) throw new AppError("invalid", "Für ein Rennen braucht es mindestens zwei Fahrer.");
    if (drivers.some((m) => !m.ready && m.id !== lobby.hostId)) throw new AppError("invalid", "Es sind noch nicht alle bereit.");
    if (this.full()) throw new AppError("busy", "Gerade laufen zu viele Rennen. Versuch es gleich noch einmal.");
    if (lobby.cup?.phase === "over") {
      // Once more on the same tracks, if whoever is the host now has them.
      lobby.cup = new Cup(randomUUID(), lobby.cup.tracks);
      if (this.tidy(lobby)) {
        this.broadcast(lobby);
        throw new AppError("invalid", "Nicht alle Strecken sind bei dir frei. Schau dir die Auswahl noch einmal an.");
      }
    }
    this.launch(lobby, drivers);
  }

  /** What a member drives in the next race. Some tracks allow only one car; the one picked comes back afterwards. */
  private carOf({ cup, trackId }: Lobby, m: Member) {
    // Once more after the last race: from the first track on.
    const next = !cup ? trackId : cup.phase === "over" ? cup.tracks[0] : cup.trackId;
    const carId = carOn(TRACKS.find((t) => t.id === next)!, m.carId);
    return { carId, car: this.garage.drivable(m.id, carId)! };
  }

  private full(): boolean {
    return [...this.lobbies.values()].filter((l) => l.running).length >= this.maxRaces;
  }

  /** Between two races of a grand prix: off to the next one when it is time. */
  private nextOfCup(lobby: Lobby, cup: Cup, now: number): void {
    if (!cup.due(now)) return;
    if (this.full()) {
      cup.postpone(RETRY_MS, now);
      return this.broadcast(lobby);
    }
    // Christmas may be over by now.
    this.tidy(lobby);
    this.launch(lobby, [...lobby.members.values()].filter((m) => m.conn));
  }

  private launch(lobby: Lobby, drivers: Member[]): void {
    if (lobby.cup) {
      lobby.trackId = lobby.cup.trackId;
      lobby.cup.start();
    }
    // The grid is drawn by lot.
    for (let i = drivers.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [drivers[i], drivers[j]] = [drivers[j], drivers[i]];
    }
    const entrants = drivers.map((m): RaceEntrant => {
      const { carId, car } = this.carOf(lobby, m);
      const treasure = lobby.cup !== null && this.garage.hasTreasure(m.id, lobby.trackId);
      return { userId: m.id, name: this.accounts.profile(m.id).name, carId, color: car.paint, tuning: car.tuning, treasure };
    });
    const seed = randomInt(1, 2 ** 31);
    const race = new OnlineRace(lobby.trackId, entrants, seed, this.now(), lobby.cup !== null);
    lobby.running = { id: randomUUID(), seed, race, entrants, startedAt: Date.now() };
    for (const m of lobby.members.values()) m.ready = false;
    this.broadcast(lobby);
    for (const m of drivers) this.sendRace(lobby, m);
    for (const tv of lobby.tvs) this.showRace(lobby, tv);
    this.wake();
  }

  private sendRace(lobby: Lobby, m: Member): void {
    const you = this.racerOf(lobby, m.id);
    if (you >= 0) m.conn?.send({ t: "race", race: this.raceStart(lobby, lobby.running!, you) });
  }

  /** Lets a TV into the race going on, if there is one. */
  private showRace(lobby: Lobby, tv: Connection): void {
    if (lobby.running) tv.send({ t: "race", race: this.raceStart(lobby, lobby.running, -1) });
  }

  private raceStart({ cup }: Lobby, { id, seed, race, entrants }: RunningRace, you: number): RaceStart {
    return { id, trackId: race.world.track.def.id, seed, entrants, you, cup: cup && { race: cup.race + 1, races: cup.tracks.length } };
  }

  private broadcast(lobby: Lobby): void {
    this.tidy(lobby);
    const now = this.now();
    const { cup } = lobby;
    cup?.drivers([...lobby.members.values()].filter((m) => m.conn).map((m) => m.ready), lobby.tvs.size > 0, now);
    if (cup && cup.nextAt !== null) this.wake();
    const state: LobbyState = {
      code: lobby.code,
      hostId: lobby.hostId,
      trackId: lobby.trackId,
      isPublic: lobby.isPublic,
      racing: lobby.running !== null,
      members: [...lobby.members.values()].map((m) => {
        const { carId, car } = this.carOf(lobby, m);
        const { name, trophies } = this.accounts.profile(m.id);
        return {
          id: m.id,
          name,
          carId,
          color: car.paint,
          tuning: Object.values(car.tuning).reduce((a, b) => a + b, 0),
          ready: m.ready,
          connected: m.conn !== null,
          racing: this.racerOf(lobby, m.id) >= 0,
          cups: trophies[0],
        };
      }),
      tvs: lobby.tvs.size,
      cup: cup?.state([...lobby.members.keys()], now) ?? null,
    };
    for (const m of lobby.members.values()) m.conn?.send({ t: "lobby", lobby: state });
    for (const tv of lobby.tvs) tv.send({ t: "lobby", lobby: state });
  }

  /** Keeps the clock running while there is something to do. */
  private wake(): void {
    this.timer ??= setInterval(() => this.beat(), TICK_MS);
  }

  private beat(): void {
    const now = this.now();
    let busy = false;
    for (const lobby of [...this.lobbies.values()]) {
      try {
        for (const m of [...lobby.members.values()]) {
          if (m.conn) continue;
          busy = true;
          if (now - m.lostAt > COMEBACK_MS) this.remove(lobby, m.id);
        }
        if (!lobby.members.size && !lobby.tvs.size) {
          busy = true;
          if (!this.alive(lobby)) this.lobbies.delete(lobby.code);
          continue;
        }
        const run = lobby.running;
        if (!run) {
          if (!lobby.cup || lobby.cup.nextAt === null) continue;
          busy = true;
          this.nextOfCup(lobby, lobby.cup, now);
          continue;
        }
        busy = true;
        if (run.race.advance(now)) {
          const snapshot = run.race.snapshot();
          run.entrants.forEach((e, i) => lobby.members.get(e.userId)?.conn?.sendBytes(encodeFrame(run.race.lead(i), snapshot)));
          if (lobby.tvs.size) {
            const frame = encodeFrame(0, snapshot);
            for (const tv of lobby.tvs) tv.sendBytes(frame);
          }
        }
        for (const racer of run.race.found.splice(0)) this.treasure(lobby, run, racer);
        if (run.race.ended) this.finish(lobby);
      } catch (e) {
        // One broken race must not stop the others.
        console.error("Rennen abgebrochen:", e);
        lobby.running = null;
        if (lobby.cup?.phase === "racing") lobby.cup.repeat(now);
        this.broadcast(lobby);
      }
    }
    if (!busy) this.stop();
  }

  /** Somebody found the treasure: theirs at once, whatever becomes of the race. */
  private treasure(lobby: Lobby, { race, entrants }: RunningRace, racer: number): void {
    const { userId } = entrants[racer];
    const coins = this.garage.takeTreasure(userId, race.world.track.def.id);
    if (coins) lobby.members.get(userId)?.conn?.send({ t: "treasure", coins, profile: this.accounts.profile(userId) });
  }

  /** Books coins, EP and records, and tells everybody how it went. */
  private finish(lobby: Lobby): void {
    const { id, race, entrants, startedAt } = lobby.running!;
    lobby.running = null;
    const w = race.world;
    const track = trackKey(w.track.def);
    const standings: Standing[] = w.racers.map((r) => ({
      racer: r.id,
      place: r.place,
      finishTime: r.finished ? r.finishTime : null,
      bestLap: isFinite(r.bestLap) ? r.bestLap : null,
    }));
    const { cup } = lobby;
    cup?.score(standings.map((s) => ({ id: entrants[s.racer].userId, place: s.finishTime === null ? null : s.place })), this.now());
    if (cup?.between) lobby.trackId = cup.trackId;
    let prizes: Prize[] = [];
    const results = tx(this.db, () => {
      this.db.prepare("INSERT INTO races (id, track, started_at, finished_at) VALUES (?, ?, ?, ?)").run(id, track, startedAt, Date.now());
      const booked = entrants.map((e, i) => {
        const result = onlineResult(w, i, this.records.best(e.userId, track, e.carId));
        const xpBefore = this.accounts.profile(e.userId).xp;
        const ghost = race.ghosts[i].best;
        if (result.bestLap !== null && ghost) this.records.submit(e.userId, track, e.carId, result.bestLap, encodeGhost(ghost));
        if (result.reward.total || result.xp) book(this.db, e.userId, result.reward.total, result.xp, `race:${id}`);
        this.db
          .prepare("INSERT INTO race_results (race_id, user_id, car, place, time, best_lap, coins, xp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .run(id, e.userId, e.carId, result.place, standings[i].finishTime, result.bestLap, result.reward.total, result.xp);
        return { result, xpBefore };
      });
      if (cup?.phase === "over") prizes = this.award(lobby, cup);
      for (const e of entrants) checkBadges(this.db, e.userId);
      return booked;
    });
    entrants.forEach((e, i) => {
      lobby.members.get(e.userId)?.conn?.send({ t: "result", id, standings, ...results[i], profile: this.accounts.profile(e.userId) });
    });
    for (const { userId, ...prize } of prizes) lobby.members.get(userId)?.conn?.send({ t: "cup", ...prize, profile: this.accounts.profile(userId) });
    for (const tv of lobby.tvs) tv.send({ t: "standings", id, standings });
    this.broadcast(lobby);
  }

  /** Books bonus and trophies of a grand prix. Those who left get none, but were beaten all the same. */
  private award(lobby: Lobby, cup: Cup): Prize[] {
    const field = Math.min(LOBBY_SIZE, cup.scores.size);
    const races = cup.tracks.length;
    const ranking = cup.ranking([...lobby.members.keys()].filter((id) => cup.scores.has(id)));
    return ranking.map((userId, i) => {
      const place = i + 1;
      const bonus = cup.scores.get(userId)!.points > 0 ? cupBonus(place, field, races) : 0;
      const sweep = cup.scores.get(userId)!.places.every((p) => p === 1);
      if (bonus) {
        book(this.db, userId, bonus, 0, `cup:${cup.id}`);
        this.db.prepare("INSERT INTO trophies (cup_id, user_id, place, races, drivers, at, sweep) VALUES (?, ?, ?, ?, ?, ?, ?)").run(cup.id, userId, place, races, field, Date.now(), Number(sweep));
      }
      return { userId, place, bonus, trophy: bonus > 0 };
    });
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
