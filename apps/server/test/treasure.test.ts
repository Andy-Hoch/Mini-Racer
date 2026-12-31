import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { encodeInputs, type RaceStart, type ServerMessage } from "@mini-racer/protocol";
import { encodeCommand, NO_INPUT, START_COINS, TREASURE_COINS, type World } from "@mini-racer/sim";
import { Accounts } from "../src/accounts";
import { openDb, type Db } from "../src/db";
import { Garage } from "../src/garage";
import { Lobbies, type Connection } from "../src/lobbies";
import { Records } from "../src/records";

/** The server's clock runs this much faster. */
const SPEED = 12;
const TRACK = "deutschlandring";
const CUP = [TRACK, "kinderzimmer", "kinderzimmer"];
const GAS = encodeCommand({ ...NO_INPUT, throttle: true });

let db: Db;
let accounts: Accounts;
let lobbies: Lobbies;
beforeEach(() => {
  // Not at Christmas, when everything is open.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-15T12:00:00Z") });
  db = openDb(":memory:");
  accounts = new Accounts(db);
  lobbies = new Lobbies(db, accounts, new Garage(db, accounts), new Records(db), { now: () => performance.now() * SPEED });
});
afterEach(() => {
  lobbies.stop();
  vi.useRealTimers();
});

/** A driver without a browser. */
class Driver implements Connection {
  readonly id: number;
  seen: ServerMessage[] = [];

  constructor(name: string) {
    accounts.createGuest(name);
    this.id = (db.prepare("SELECT MAX(id) AS id FROM users").get() as { id: number }).id;
    db.prepare("INSERT INTO tracks (user_id, track) VALUES (?, ?)").run(this.id, TRACK);
    lobbies.connect(this.id, this);
  }

  send(m: ServerMessage): void {
    this.seen.push(m);
  }
  sendBytes(): void {}
  close(): void {}

  say(m: Parameters<Lobbies["handle"]>[2]): void {
    lobbies.handle(this.id, this, m);
  }

  last<T extends ServerMessage["t"]>(t: T) {
    return this.seen.findLast((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined;
  }
  get race(): RaceStart {
    return this.last("race")!.race;
  }
  get finds() {
    return this.seen.filter((m) => m.t === "treasure");
  }
  get coins(): number {
    return accounts.profile(this.id).coins;
  }
  get booked(): number[] {
    return (db.prepare("SELECT coins FROM ledger WHERE user_id = ? AND reason LIKE 'treasure:%'").all(this.id) as { coins: number }[]).map((r) => r.coins);
  }
}

const until = (what: () => unknown) => vi.waitFor(() => expect(what()).toBeTruthy(), { timeout: 8000, interval: 10 });

/** Both in a new lobby and off they go. Returns the server's world. */
async function race(host: Driver, guest: Driver, cup: boolean): Promise<World> {
  host.say({ t: "create" });
  const { code } = host.last("lobby")!.lobby;
  guest.say({ t: "join", code });
  host.say(cup ? { t: "cup", tracks: CUP } : { t: "track", trackId: TRACK });
  guest.say({ t: "ready", ready: true });
  host.say({ t: "start" });
  const { world } = (lobbies as unknown as { lobbies: Map<string, { running: { race: { world: World } } }> }).lobbies.get(code)!.running.race;
  await until(() => world.phase === "racing");
  return world;
}

/** Puts a driver into the blind alley, just short of its end, and steps on the gas: the way there would take a minute. */
function rush(world: World, d: Driver): void {
  const { deadEnds, shortcuts } = world.track;
  const [end] = deadEnds;
  const k = end.count - 7;
  const r = world.racers[d.race.you];
  Object.assign(r.state, { x: end.xs[k], y: end.ys[k], vx: 0, vy: 0, heading: Math.atan2(end.ty[k], end.tx[k]) });
  Object.assign(r, { nearest: shortcuts[end.side].from + 20, shortcut: end.side, lap: 1, nextGate: 1, gatesPassed: 1 });
  lobbies.input(d.id, encodeInputs(world.tick + 1, Array(50).fill(GAS)));
}

const leave = (...all: Driver[]) => all.forEach((d) => d.say({ t: "leave" }));

it("der Schatz: einmal pro Konto, sofort gutgeschrieben, jeder findet seinen eigenen", async () => {
  const [a, b] = [new Driver("Anna"), new Driver("Bert")];
  const first = await race(a, b, true);
  expect(a.race.entrants.map((e) => e.treasure)).toEqual([true, true]);
  rush(first, a);
  await until(() => a.finds.length);
  expect(a.finds).toEqual([{ t: "treasure", coins: TREASURE_COINS, profile: expect.objectContaining({ id: a.id, coins: START_COINS + TREASURE_COINS }) }]);
  expect(b.finds).toEqual([]);
  // Out of the race right afterwards: the coins stay. The other one still finds theirs.
  leave(a);
  rush(first, b);
  await until(() => b.finds.length);
  expect([a, b].map((d) => [d.coins, d.booked])).toEqual(Array(2).fill([START_COINS + TREASURE_COINS, [TREASURE_COINS]]));
  leave(b);

  // The next grand prix: nothing left for them, but for somebody new.
  const c = new Driver("Cleo");
  const second = await race(a, c, true);
  expect(second.racers[a.race.you].treasure).toBe(false);
  expect(second.racers[c.race.you].treasure).toBe(true);
  rush(second, a);
  const from = second.tick;
  await until(() => second.tick > from + 120);
  expect([a.finds.length, a.coins, a.booked]).toEqual([1, START_COINS + TREASURE_COINS, [TREASURE_COINS]]);
}, 30_000);

it("im einzelnen Rennen liegt keiner da", async () => {
  const [a, b] = [new Driver("Anna"), new Driver("Bert")];
  const world = await race(a, b, false);
  expect(a.race.entrants.map((e) => e.treasure)).toEqual([false, false]);
  rush(world, a);
  const from = world.tick;
  await until(() => world.tick > from + 120);
  expect([a.finds, a.coins, a.booked]).toEqual([[], START_COINS, []]);
}, 30_000);
