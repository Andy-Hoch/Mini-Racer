/** Online races for the tests: a server with a fast clock, and browsers and TVs without a screen. */

import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { afterEach, beforeEach, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { encodeInputs, tokenProtocol, WS_PROTOCOL, type CupResultMessage, type LobbyState, type RaceResultMessage, type RaceStart, type ServerMessage } from "@mini-racer/protocol";
import { TICK_RATE, type Command, type World } from "@mini-racer/sim";
import { OnlineRace } from "../../client/src/net/onlineRace";
import { WatchRace, type Highlight } from "../../client/src/net/watchRace";
import { botDriver } from "../../../packages/sim/test/bot";
import { buildApp } from "../src/app";
import { openDb, type Db } from "../src/db";
import { replay } from "../src/replay";
import { getTrack } from "../src/tracks";
import { Player } from "./helpers";

/** The server's clock runs this much faster, so a race takes seconds. */
export const SPEED = 8;
export const clock = () => performance.now() * SPEED;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export let app: FastifyInstance;
export let db: Db;
export let url: string;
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
export class Browser {
  player = new Player(app);
  ws!: WebSocket;
  seen: ServerMessage[] = [];
  lobby: LobbyState | null = null;
  race: OnlineRace | null = null;
  result: RaceResultMessage | null = null;
  cup: CupResultMessage | null = null;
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
    if (m.t === "cup") this.cup = m;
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
export class Tv {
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

export async function lobbyOf(...guests: Browser[]): Promise<[Browser, string]> {
  const host = await new Browser("Host").open();
  const { code } = await host.say({ t: "create" }).until(() => host.lobby);
  for (const g of guests) {
    await g.open();
    await g.say({ t: "join", code: code.toLowerCase() }).until(() => g.lobby);
  }
  await host.until(() => host.lobby!.members.length === guests.length + 1);
  return [host, code];
}

export async function go(host: Browser, ...guests: Browser[]): Promise<void> {
  for (const g of guests) g.say({ t: "ready", ready: true });
  await host.until(() => host.lobby!.members.every((m) => m.ready || m.id === host.lobby!.hostId));
  host.say({ t: "start" });
  for (const b of [host, ...guests]) await b.until(() => b.race);
}
