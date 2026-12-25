import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { encodeInputs, MAX_TVS, tokenProtocol, WS_PROTOCOL, type LobbyState, type RaceResultMessage, type RaceStart, type ServerMessage } from "@mini-racer/protocol";
import { carById, NO_TUNING, START_COINS, TICK_RATE, type Command, type World } from "@mini-racer/sim";
import { OnlineRace } from "../../client/src/net/onlineRace";
import { WatchRace, type Highlight } from "../../client/src/net/watchRace";
import { botDriver } from "../../../packages/sim/test/bot";
import { buildApp } from "../src/app";
import { openDb, type Db } from "../src/db";
import { replay } from "../src/replay";
import { getTrack } from "../src/tracks";
import { Player } from "./helpers";

/** The server's clock runs this much faster, so a race takes seconds. */
const SPEED = 8;
const clock = () => performance.now() * SPEED;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let app: FastifyInstance;
let db: Db;
let url: string;
const browsers: { close(): void }[] = [];
beforeEach(async () => {
  // Not at Christmas, when everything is open.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-15T12:00:00Z") });
  db = openDb(":memory:");
  app = await buildApp({ db, replay: async (j) => replay(j), lobbies: { now: clock }, maxRate: 5000 });
  await app.listen({ port: 0, host: "127.0.0.1" });
  url = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/ws?v=dev`;
});
afterEach(async () => {
  for (const b of browsers.splice(0)) b.close();
  await app.close();
  vi.useRealTimers();
});

/** A whole client without a screen: lobby messages, look-ahead, a bot at the keys. `delay`: one way, in race time. */
class Browser {
  player = new Player(app);
  ws!: WebSocket;
  seen: ServerMessage[] = [];
  lobby: LobbyState | null = null;
  race: OnlineRace | null = null;
  result: RaceResultMessage | null = null;
  drive: ((w: World, id: number) => Command) | null = botDriver(browsers.length + 1);
  /** Distance between two shown positions of the own car beyond what it drove. */
  jumps: number[] = [];
  private timer?: NodeJS.Timeout;
  private at = 0;

  constructor(
    private name: string,
    private delay = 0,
  ) {
    browsers.push(this);
  }

  async open(address = url, origin?: string): Promise<this> {
    if (!this.player.token) await this.player.join(this.name);
    this.ws = new WebSocket(address, [WS_PROTOCOL, tokenProtocol(this.player.token)], { origin });
    const later = (fn: () => void) => (this.delay ? setTimeout(fn, this.delay / SPEED) : fn());
    this.ws.on("message", (d: Buffer, binary: boolean) =>
      later(() => {
        if (binary) this.race?.receive(new Uint8Array(d));
        else this.take(JSON.parse(d.toString()));
      }),
    );
    this.sendBytes = (b) => void later(() => this.ws.readyState === WebSocket.OPEN && this.ws.send(b));
    await new Promise((resolve, reject) => {
      this.ws.once("message", resolve);
      this.ws.once("error", reject);
    });
    await sleep(this.delay / SPEED + 5);
    return this;
  }
  private sendBytes!: (b: Uint8Array) => void;

  private take(m: ServerMessage): void {
    this.seen.push(m);
    if (m.t === "lobby") this.lobby = m.lobby;
    if (m.t === "out") this.lobby = null;
    if (m.t === "result") this.result = m;
    if (m.t === "race" && this.race?.start.id !== m.race.id) this.begin(m.race);
  }

  private begin(start: RaceStart): void {
    this.race = new OnlineRace(start, getTrack(start.trackId), (t, c) => this.sendBytes(encodeInputs(t, c)));
    this.race.rtt = this.delay * 2;
    this.at = clock();
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      const r = this.race!;
      while (this.at < clock()) {
        this.at += 1000 / TICK_RATE / r.pace;
        if (!r.tick(this.drive?.(r.world, r.playerId) ?? 0)) continue;
        const { state: s, prev: p } = r.player;
        this.jumps.push(Math.hypot(s.x - p.x, s.y - p.y) - Math.hypot(s.vx, s.vy) / TICK_RATE);
      }
    }, 2);
  }

  say(m: object): this {
    this.ws.send(JSON.stringify(m));
    return this;
  }

  async until<T>(what: () => T | null | undefined | false, ms = 3000): Promise<T> {
    for (const end = performance.now() + ms; performance.now() < end; await sleep(5)) {
      const v = what();
      if (v) return v;
    }
    throw new Error(`${this.name}: ${what} – zuletzt ${JSON.stringify(this.seen.at(-1))}`);
  }

  error = () => this.until(() => this.seen.findLast((m) => m.t === "error")?.message);

  close(): void {
    clearInterval(this.timer);
    this.ws?.close();
  }
}

/** A screen without a driver. It says nothing of who it is. */
class Tv {
  ws!: WebSocket;
  seen: ServerMessage[] = [];
  lobby: LobbyState | null = null;
  race: WatchRace | null = null;
  highlights: Highlight[] = [];
  /** Distance between two shown positions of a car beyond what it drove. */
  jumps: number[] = [];
  private timer?: NodeJS.Timeout;
  private at = 0;

  constructor() {
    browsers.push(this);
  }

  async open(address = url.replace("/ws", "/tv")): Promise<this> {
    this.ws = new WebSocket(address, [WS_PROTOCOL]);
    this.ws.on("message", (d: Buffer, binary: boolean) => {
      if (binary) return this.race?.receive(new Uint8Array(d));
      const m = JSON.parse(d.toString()) as ServerMessage;
      this.seen.push(m);
      if (m.t === "lobby") this.lobby = m.lobby;
      if (m.t === "standings") this.race!.over = true;
      if (m.t === "race" && this.race?.start.id !== m.race.id) this.watch(new WatchRace(m.race, getTrack(m.race.trackId)));
    });
    await new Promise((resolve, reject) => {
      this.ws.once("open", resolve);
      this.ws.once("error", reject);
    });
    return this;
  }

  private watch(race: WatchRace): void {
    this.race = race;
    this.at = clock();
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      while (this.at < clock()) {
        this.at += 1000 / TICK_RATE / race.pace;
        if (!race.tick()) continue;
        this.highlights.push(...race.highlights.splice(0));
        for (const { state: s, prev: p } of race.world.racers) this.jumps.push(Math.hypot(s.x - p.x, s.y - p.y) - Math.hypot(s.vx, s.vy) / TICK_RATE);
      }
    }, 2);
  }

  say = Browser.prototype.say;
  until = Browser.prototype.until;
  error = () => this.until(() => this.seen.findLast((m) => m.t === "error")?.message);

  close(): void {
    clearInterval(this.timer);
    this.ws?.close();
  }
}

async function lobbyOf(...guests: Browser[]): Promise<[Browser, string]> {
  const host = await new Browser("Host").open();
  const { code } = await host.say({ t: "create" }).until(() => host.lobby);
  for (const g of guests) {
    await g.open();
    await g.say({ t: "join", code: code.toLowerCase() }).until(() => g.lobby);
  }
  await host.until(() => host.lobby!.members.length === guests.length + 1);
  return [host, code];
}

async function go(host: Browser, ...guests: Browser[]): Promise<void> {
  for (const g of guests) g.say({ t: "ready", ready: true });
  await host.until(() => host.lobby!.members.every((m) => m.ready || m.id === host.lobby!.hostId));
  host.say({ t: "start" });
  for (const b of [host, ...guests]) await b.until(() => b.race);
}

it("nur Angemeldete von der eigenen Seite mit der richtigen Version kommen hinein", async () => {
  const b = new Browser("Tina");
  await b.player.join("Tina");
  await expect(b.open(url, "https://evil.example")).rejects.toThrow("400");
  b.player.token = "falsch";
  await expect(b.open()).rejects.toThrow("401");
  const old = await new Browser("Otto").open(url.replace("dev", "alt"));
  expect(old.seen[0]).toMatchObject({ t: "bye", error: "version" });
});

it("Lobby: Rechte, Bereitschaft, öffentliche Liste, Rauswurf, neuer Host", async () => {
  const [a, b] = [new Browser("Anna"), new Browser("Ben")];
  const [host, code] = await lobbyOf(a, b);
  expect(await a.say({ t: "start" }).error()).toContain("leitet");
  expect(await host.say({ t: "start" }).error()).toContain("bereit");
  a.say({ t: "car", carId: "rakete" });
  await a.until(() => a.seen.findLast((m) => m.t === "error")?.message.includes("gehört dir nicht"));
  host.say({ t: "track", trackId: "waldpark" });
  await host.until(() => host.seen.findLast((m) => m.t === "error")?.message.includes("gesperrt"));

  expect((await host.player.call("GET", "/lobbies")).body).toEqual([]);
  host.say({ t: "public", on: true });
  await host.until(() => host.lobby!.isPublic);
  expect((await a.player.call("GET", "/lobbies")).body).toEqual([{ code, host: "Host", trackId: "kinderzimmer", players: 3, racing: false }]);

  const benId = b.lobby!.members[2].id;
  host.say({ t: "kick", id: benId });
  await b.until(() => !b.lobby);
  b.say({ t: "join", code });
  expect(await b.error()).toContain("entfernt");

  host.say({ t: "leave" });
  await a.until(() => a.lobby!.members.length === 1);
  expect(a.lobby!.hostId).toBe(a.lobby!.members[0].id);
  a.say({ t: "start" });
  await a.until(() => a.seen.findLast((m) => m.t === "error")?.message.includes("zwei Fahrer"));
});

it("volle und unbekannte Lobbys", async () => {
  const [, code] = await lobbyOf(...Array.from({ length: 5 }, (_, i) => new Browser(`Gast ${i}`)));
  const late = await new Browser("Spät").open();
  expect(await late.say({ t: "join", code }).error()).toContain("voll");
  const lost = await new Browser("Lost").open();
  expect(await lost.say({ t: "join", code: "ZZZZZZ" }).error()).toContain("gibt es nicht");
});

it("ein ganzes Rennen mit Verzögerung: Vorhersage passt, Belohnung wird gebucht", async () => {
  const a = new Browser("Anna", 60);
  const idle = new Browser("Parker");
  idle.drive = null;
  const [host] = await lobbyOf(a, idle);
  await go(host, a, idle);
  await host.until(() => host.result, 60_000);
  await a.until(() => a.result);
  for (const b of [host, a]) {
    const r = b.result!;
    expect(r.result.finished).toBe(true);
    // The parked car is nobody to beat.
    expect(r.result.reward.lines[0].label).toContain("von 2");
    expect(r.profile.coins).toBe(START_COINS + r.result.reward.total);
    expect(r.profile.records["kinderzimmer@4:flitzer"]).toBe(r.result.bestLap);
    expect(b.race!.player.lapTimes).toHaveLength(4);
    // Mostly smooth: corrections of the own car stay in the centimetres.
    const sorted = b.jumps.map(Math.abs).sort((x, y) => x - y);
    expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(0.15);
  }
  await idle.until(() => idle.result);
  expect(idle.result!.result).toMatchObject({ finished: false, xp: 0 });
  expect(db.prepare("SELECT COUNT(*) AS n FROM race_results").get()).toEqual({ n: 3 });
  expect(host.lobby).toMatchObject({ racing: false });
}, 70_000);

it("Weihnachten: jeder fährt alles, danach gilt wieder nur das Eigene", async () => {
  vi.setSystemTime(new Date("2026-12-26T20:00:00+01:00"));
  const a = new Browser("Anna");
  const [host] = await lobbyOf(a);
  host.say({ t: "track", trackId: "waldpark" });
  a.say({ t: "car", carId: "rakete" });
  await host.until(() => host.lobby!.trackId === "waldpark" && host.lobby!.members[1].carId === "rakete");
  await go(host, a);
  const { trackId, entrants } = a.race!.start;
  expect(trackId).toBe("waldpark");
  expect(entrants.find((e) => e.carId === "rakete")).toMatchObject({ tuning: NO_TUNING, color: carById("rakete").defaultColor });

  // Christmas ends while two others are waiting in their lobby.
  const c = new Browser("Cleo");
  const [host2] = await lobbyOf(c);
  host2.say({ t: "track", trackId: "waldpark" });
  c.say({ t: "car", carId: "rakete" }).say({ t: "ready", ready: true });
  await host2.until(() => host2.lobby!.trackId === "waldpark" && host2.lobby!.members[1].ready);
  vi.setSystemTime(new Date("2026-12-27T00:00:00+01:00"));
  host2.say({ t: "start" });
  expect(await host2.error()).toContain("Weihnachten ist vorbei");
  expect(host2.lobby).toMatchObject({ trackId: "kinderzimmer", racing: false });
  expect(host2.lobby!.members[1]).toMatchObject({ carId: "flitzer", ready: false });
});

it("Monaco: der Host braucht die Strecke, Gäste nicht", async () => {
  const a = new Browser("Anna");
  const [host] = await lobbyOf(a);
  const id = host.lobby!.hostId;
  db.prepare("UPDATE users SET xp = 4000, coins = 6000 WHERE id = ?").run(id);
  host.say({ t: "track", trackId: "monaco" });
  await host.until(() => host.seen.findLast((m) => m.t === "error")?.message.includes("gesperrt"));
  expect((await host.player.call("POST", "/tracks", { trackId: "monaco" })).status).toBe(200);
  host.say({ t: "track", trackId: "monaco" });
  await a.until(() => a.lobby!.trackId === "monaco");
  await go(host, a);
  expect(a.race!.start.trackId).toBe("monaco");
});

it("wer die Verbindung verliert, kommt ins laufende Rennen zurück; wer wegbleibt, hält niemanden auf", async () => {
  const a = new Browser("Anna");
  const [host] = await lobbyOf(a);
  await go(host, a);
  await a.until(() => a.race!.world.time > 3);
  a.ws.terminate();
  await host.until(() => host.lobby!.members.some((m) => !m.connected));
  const id = a.race!.start.id;
  await a.open();
  await host.until(() => host.lobby!.members.every((m) => m.connected));
  const x = a.race!.player.state.x;
  await a.until(() => Math.abs(a.race!.player.state.x - x) > 5);
  expect(a.race!.start.id).toBe(id);
  a.close();
  await host.until(() => host.lobby!.members.length === 1, 5000);
  await host.until(() => host.result, 40_000);
  expect(host.result!.result.finished).toBe(true);
}, 60_000);

it("TV: sieht ohne Konto ein ganzes Rennen, zählt aber nicht als Fahrer", async () => {
  const a = new Browser("Anna");
  const [host, code] = await lobbyOf(a);
  const tv = await new Tv().open();
  await tv.say({ t: "watch", code: code.toLowerCase() }).until(() => tv.lobby);
  await host.until(() => host.lobby!.tvs === 1);
  expect(host.lobby!.members).toHaveLength(2);
  // It cannot touch the lobby.
  for (const m of [{ t: "start" }, { t: "track", trackId: "bad" }, { t: "kick", id: host.lobby!.hostId }, { t: "ready", ready: true }]) {
    tv.seen.length = 0;
    expect(await tv.say(m).error()).toContain("versteht der Server nicht");
  }
  tv.ws.send(encodeInputs(1, [1]));

  await go(host, a);
  await tv.until(() => tv.race);
  expect(tv.race!.start.you).toBe(-1);
  // Another one tunes in halfway.
  await host.until(() => host.race!.player.lap >= 2, 30_000);
  const late = await new Tv().open();
  await late.say({ t: "watch", code }).until(() => late.race);
  await host.until(() => host.result, 60_000);
  for (const t of [tv, late]) {
    const m = await t.until(() => t.seen.find((x) => x.t === "standings"));
    expect(m.t === "standings" && m.standings).toEqual(host.result!.standings);
    await t.until(() => t.race!.done);
    expect(t.race!.world.racers.map((r) => r.finished)).toEqual([true, true]);
    expect(t.highlights.filter((h) => h.type === "finish")).toHaveLength(2);
    // Nothing guessed, nothing corrected: no car ever jumps.
    expect(Math.max(...t.jumps.map(Math.abs))).toBeLessThan(0.6);
    t.race!.takePhoto();
    const photo = t.race!.photo!;
    const line = photo.findIndex((f) => f.racers.some((r) => r.finished));
    expect(line).toBeGreaterThan(20);
  }
  expect(tv.highlights.filter((h) => h.type === "go")).toHaveLength(1);
  // Nobody but the drivers earned anything.
  expect(db.prepare("SELECT COUNT(*) AS n FROM race_results").get()).toEqual({ n: 2 });
  expect(db.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 2 });
}, 70_000);

it("TV: öffnet selbst eine Lobby, der erste Fahrer leitet sie, und sie bleibt für den nächsten offen", async () => {
  const tv = await new Tv().open();
  const { code, members, hostId } = await tv.say({ t: "open" }).until(() => tv.lobby);
  expect([members, hostId]).toEqual([[], null]);
  // Pressed twice: still the same one.
  await tv.say({ t: "open" }).until(() => tv.seen.length === 2);
  expect(tv.lobby!.code).toBe(code);

  const a = await new Browser("Anna").open();
  expect((await a.player.call("GET", "/lobbies")).body).toEqual([]);
  await a.say({ t: "join", code }).until(() => a.lobby);
  expect(a.lobby!.hostId).toBe(a.lobby!.members[0].id);
  await a.say({ t: "public", on: true }).until(() => a.lobby!.isPublic);
  a.say({ t: "leave" });
  await tv.until(() => !tv.lobby!.members.length);
  expect(tv.lobby).toMatchObject({ code, hostId: null, isPublic: false });

  const b = await new Browser("Ben").open();
  await b.say({ t: "join", code }).until(() => b.lobby);
  expect(b.lobby!.hostId).toBe(b.lobby!.members[0].id);
  b.say({ t: "leave" });
  await tv.until(() => !tv.lobby!.members.length);

  // The line breaks: back within seconds, and gone if it stays away.
  tv.close();
  const again = await new Tv().open();
  await again.say({ t: "watch", code }).until(() => again.lobby);
  again.close();
  await sleep(16_000 / SPEED);
  const late = await new Tv().open();
  expect(await late.say({ t: "watch", code }).error()).toContain("gibt es nicht");
});

it("TV: falscher Code, zu viele, alte Version, fremde Seite", async () => {
  const [host, code] = await lobbyOf();
  const tvs = await Promise.all(Array.from({ length: MAX_TVS + 1 }, () => new Tv().open()));
  for (const tv of tvs.slice(0, MAX_TVS)) await tv.say({ t: "watch", code }).until(() => tv.lobby);
  expect(await tvs[MAX_TVS].say({ t: "watch", code }).error()).toContain("genug Fernseher");
  await host.until(() => host.lobby!.tvs === MAX_TVS);
  tvs[0].close();
  await host.until(() => host.lobby!.tvs === MAX_TVS - 1);
  await tvs[MAX_TVS].say({ t: "watch", code }).until(() => tvs[MAX_TVS].lobby);
  // The lobby goes on without them.
  for (const tv of tvs) tv.close();
  await host.until(() => host.lobby!.tvs === 0);
  await sleep(16_000 / SPEED);
  expect(host.ws.readyState).toBe(WebSocket.OPEN);
  expect(await host.say({ t: "start" }).error()).toContain("mindestens zwei");

  const old = await new Tv().open(url.replace("/ws?v=dev", "/tv?v=alt"));
  expect(await old.until(() => old.seen.find((m) => m.t === "bye"))).toMatchObject({ error: "version" });
  await expect(new Promise((_, no) => new WebSocket(url.replace("/ws", "/tv"), [WS_PROTOCOL], { origin: "https://boese.example" }).once("error", no))).rejects.toThrow();
});
