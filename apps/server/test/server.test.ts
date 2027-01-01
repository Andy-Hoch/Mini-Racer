import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { CommandLog, encodeCommand, NO_INPUT, NO_TUNING, projectOnPath, SoloRun, START_COINS, trackKey, trackPrice, TRACKS, upgradeCost, carById } from "@mini-racer/sim";
import { Accounts } from "../src/accounts";
import { openDb, type Db } from "../src/db";
import { getTrack } from "../src/tracks";
import { botDriver } from "../../../packages/sim/test/bot";
import { driveRun, Player, testApp } from "./helpers";

let app: FastifyInstance;
let db: Db;
let p: Player;
beforeEach(async () => {
  // Not at Christmas, when everything is open.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-15T12:00:00Z") });
  ({ app, db } = await testApp());
  p = new Player(app);
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const RACE = { mode: "race", trackId: "kinderzimmer", carId: "flitzer", difficulty: "normal", version: "dev" };
const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe("Konten", () => {
  it("Gast startet mit Startgeld und den Gratis-Autos", async () => {
    expect((await p.call("GET", "/me")).status).toBe(401);
    expect(await p.join("  Jörg  der 2. ")).toMatchObject({ name: "Jörg der 2.", coins: START_COINS, xp: 0, owned: ["flitzer", "kart"], username: null });
    expect((await p.call("GET", "/me")).body.profile.name).toBe("Jörg der 2.");
  });

  it("erkennt den Spieler am Token, nach dem Abmelden nicht mehr", async () => {
    await p.join();
    const res = await app.inject({ method: "GET", url: "/api/me", headers: { authorization: `Bearer ${p.token}` } });
    expect(res.json().profile.name).toBe("Tina");
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect((await p.call("POST", "/me/name", { name: "Tina 2" })).body.name).toBe("Tina 2");
    expect((await p.call("POST", "/logout", {})).status).toBe(204);
    expect((await p.call("GET", "/me")).status).toBe(401);
  });

  it("übernimmt Spieler mit dem früheren Cookie", async () => {
    const { id } = await p.join();
    const cookie = `andere=1; mini-racer=${p.token}`;
    const old = new Player(app);
    // Only /me accepts the cookie.
    expect((await old.call("POST", "/me/name", { name: "Otto" }, { cookie })).status).toBe(401);
    const first = await old.call("GET", "/me", undefined, { cookie });
    expect(first.body).toMatchObject({ token: p.token, profile: { id, name: "Tina" } });
    // The cookie stays until the browser shows up with the token.
    expect(first.headers["set-cookie"]).toBeUndefined();
    const second = await old.call("GET", "/me", undefined, { cookie });
    expect(second.body.token).toBeUndefined();
    expect(second.headers["set-cookie"]).toMatch(/^mini-racer=;.*Max-Age=0/);
    expect((await new Player(app).call("GET", "/me", undefined, { cookie: "mini-racer=falsch" })).status).toBe(401);
  });

  it("lehnt Namen mit HTML und fremde Seiten ab", async () => {
    for (const name of ["<b>x</b>", "x", "a".repeat(17), 5, null]) expect((await p.call("POST", "/guest", { name })).status).toBe(400);
    expect((await p.call("POST", "/guest", { name: "Tina" }, { origin: "https://evil.example" })).status).toBe(400);
  });

  it("sichern, anmelden, Passwort zurücksetzen", async () => {
    await p.join();
    expect((await p.call("POST", "/me/secure", { username: "tina", password: "kurz" })).status).toBe(400);
    const secured = await p.call("POST", "/me/secure", { username: "Tina", password: "geheimgeheim" });
    expect(secured.body.profile.username).toBe("tina");
    expect((await p.call("POST", "/me/secure", { username: "tina2", password: "geheimgeheim" })).status).toBe(409);

    const other = new Player(app);
    await other.join("Otto");
    expect((await other.call("POST", "/me/secure", { username: "TINA", password: "geheimgeheim" })).status).toBe(409);
    expect((await other.call("POST", "/login", { username: "tina", password: "falschfalsch" })).status).toBe(400);
    expect((await other.call("POST", "/login", { username: "TINA", password: "geheimgeheim" })).body.profile.name).toBe("Tina");

    const code = secured.body.recoveryCode as string;
    expect((await other.call("POST", "/recover", { username: "tina", code: "AAAA", password: "neuesgeheimnis" })).status).toBe(400);
    expect((await other.call("POST", "/recover", { username: "tina", code: code.toLowerCase(), password: "neuesgeheimnis" })).status).toBe(200);
    // Old sessions and the used code are gone.
    expect((await p.call("GET", "/me")).status).toBe(401);
    expect((await p.call("POST", "/recover", { username: "tina", code, password: "neuesgeheimnis" })).status).toBe(400);
    expect((await p.call("POST", "/login", { username: "tina", password: "neuesgeheimnis" })).status).toBe(200);
    // Nothing readable in the database.
    const row = db.prepare("SELECT password, recovery FROM users WHERE username = 'tina'").get() as Record<string, string>;
    expect(JSON.stringify(row)).not.toContain("geheim");
  });

  it("bremst das Raten von Passwörtern", async () => {
    await p.join();
    await p.call("POST", "/me/secure", { username: "tina", password: "geheimgeheim" });
    for (let i = 0; i < 10; i++) await p.call("POST", "/login", { username: "tina", password: "falschfalsch" });
    expect((await p.call("POST", "/login", { username: "tina", password: "geheimgeheim" })).status).toBe(429);
  });

  it("merkt sich nur harmlose Einstellungen", async () => {
    await p.join();
    await p.call("PUT", "/me/preferences", { prefs: { view: "chase", x: { a: 1 }, long: "x".repeat(99) }, settings: { trackId: "bad" }, coins: 9 });
    expect((await p.call("GET", "/me")).body.profile.preferences).toEqual({ prefs: { view: "chase" }, settings: { trackId: "bad" } });
  });
});

describe("Werkstatt", () => {
  it("rechnet Preise selbst aus und lehnt ab, was nicht geht", async () => {
    await p.join();
    expect((await p.call("POST", "/cars", { carId: "rakete" })).status).toBe(400);
    expect((await p.call("POST", "/cars", { carId: "flitzer" })).status).toBe(409);
    expect((await p.call("POST", "/cars/rakete/workshop", { tuning: { engine: 1 } })).status).toBe(400);
    for (const tuning of [{ engine: 6 }, { engine: 1.5 }, { engine: "5" }, { engine: -1 }]) expect((await p.call("POST", "/cars/flitzer/workshop", { tuning })).status).toBe(400);
    expect((await p.call("POST", "/cars/flitzer/workshop", { tuning: { engine: 5 } })).status).toBe(400);
    expect((await p.call("POST", "/cars/flitzer/workshop", { paint: 0x123456 })).status).toBe(400);
    const cost = upgradeCost(carById("flitzer"), "armor", 1);
    const ok = await p.call("POST", "/cars/flitzer/workshop", { tuning: { armor: 1 }, paint: null });
    expect(ok.body).toMatchObject({ coins: START_COINS - cost, tuning: { flitzer: { armor: 1 } } });
  });

  it("gekaufte Stufen lassen sich kostenlos senken und wieder anheben", async () => {
    const { id } = await p.join();
    db.prepare("UPDATE users SET coins = 5000 WHERE id = ?").run(id);
    const fit = async (tuning: object) => (await p.call("POST", "/cars/flitzer/workshop", { tuning })).body;
    const bookings = () => (db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE user_id = ?").get(id) as { n: number }).n;
    const { coins } = await fit({ engine: 3, tires: 1 });
    const booked = bookings();

    expect(await fit({ engine: 1 })).toMatchObject({ coins, tuning: { flitzer: { engine: 1, tires: 1 } }, maxTuning: { flitzer: { engine: 3, tires: 1 } } });
    // Races use what is fitted.
    expect((await p.call("POST", "/runs", RACE)).body.setup.tuning).toMatchObject({ engine: 1, tires: 1 });
    expect(await fit({ engine: 3 })).toMatchObject({ coins, tuning: { flitzer: { engine: 3 } } });
    expect(await fit({ engine: 0 })).toMatchObject({ coins, tuning: { flitzer: { engine: 0 } } });
    expect(bookings()).toBe(booked);

    // Beyond the highest level only the new one costs something.
    const cost = upgradeCost(carById("flitzer"), "engine", 4);
    expect(await fit({ engine: 4 })).toMatchObject({ coins: coins - cost, tuning: { flitzer: { engine: 4 } }, maxTuning: { flitzer: { engine: 4, tires: 1 } } });
  });

  it("ältere Spielstände behalten ihr Tuning als Maximum", () => {
    const dir = mkdtempSync(join(tmpdir(), "mini-racer-"));
    try {
      const path = join(dir, "alt.db");
      const old = openDb(path);
      old.exec("ALTER TABLE cars DROP COLUMN max_tuning; DROP TABLE tracks; DROP TABLE trophies; DROP TABLE badges; DROP TABLE solo_wins; PRAGMA user_version = 2;");
      old.exec("INSERT INTO users (id, name, coins, created_at, seen_at) VALUES (1, 'Tina', 0, 0, 0)");
      old.exec(`INSERT INTO cars (user_id, car, tuning, paint) VALUES (1, 'flitzer', '{"engine":4}', 0)`);
      old.close();
      const migrated = openDb(path);
      expect(migrated.prepare("SELECT tuning, max_tuning FROM cars WHERE car = 'flitzer'").get()).toEqual({ tuning: '{"engine":4}', max_tuning: '{"engine":4}' });
      migrated.close();
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("eine Datenbank von vor dem Grand Prix wird ohne Verlust erweitert", () => {
    const dir = mkdtempSync(join(tmpdir(), "mini-racer-"));
    try {
      const path = join(dir, "alt.db");
      const old = openDb(path);
      old.exec("DROP TABLE trophies; DROP TABLE badges; DROP TABLE solo_wins; PRAGMA user_version = 4;");
      old.exec("INSERT INTO users (id, name, coins, xp, created_at, seen_at) VALUES (1, 'Tina', 321, 4000, 0, 0)");
      old.exec("INSERT INTO tracks (user_id, track) VALUES (1, 'monaco')");
      old.exec("INSERT INTO records VALUES (1, 'kueche@4', 'flitzer', 12.345678901234567, '{}', 7)");
      old.close();
      const migrated = openDb(path);
      expect(new Accounts(migrated).profile(1)).toMatchObject({ name: "Tina", coins: 321, xp: 4000, tracks: ["monaco"], trophies: [0, 0, 0], records: { "kueche:flitzer": 12.345678901234567 } });
      migrated.close();
      // The way back: a copy an older server can still open. Starting again does not touch it.
      openDb(path).close();
      expect(readdirSync(dir).sort()).toEqual(["alt.db", "alt.db.stand-4"]);
      const copy = new DatabaseSync(`${path}.stand-4`, { readOnly: true });
      expect(copy.prepare("PRAGMA user_version").get()).toEqual({ user_version: 4 });
      expect(copy.prepare("SELECT track, time FROM records").all()).toEqual([{ track: "kueche@4", time: 12.345678901234567 }]);
      copy.close();
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("wer schon ein Konto hat, bekommt das Kart beim Update, genau einmal", () => {
    const dir = mkdtempSync(join(tmpdir(), "mini-racer-"));
    try {
      const path = join(dir, "alt.db");
      const old = openDb(path);
      old.exec("PRAGMA user_version = 6;");
      const put = old.prepare("INSERT INTO users (id, name, coins, created_at, seen_at) VALUES (?, ?, 5, 0, 0)");
      put.run(1, "Tina");
      put.run(2, "Otto");
      // As if one of them had it already.
      old.exec(`INSERT INTO cars (user_id, car, tuning, max_tuning, paint) VALUES (2, 'kart', '{"engine":3}', '{"engine":3}', 0)`);
      old.close();
      const accounts = new Accounts(openDb(path));
      expect(accounts.profile(1)).toMatchObject({ coins: 5, owned: ["kart"], tuning: { kart: NO_TUNING }, maxTuning: { kart: NO_TUNING }, paint: { kart: carById("kart").defaultColor } });
      expect(accounts.profile(2)).toMatchObject({ owned: ["kart"], tuning: { kart: { engine: 3 } }, paint: { kart: 0 } });
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("räumt nur Gäste weg, die nie etwas erreicht haben", async () => {
    const put = db.prepare("INSERT INTO users (id, name, username, coins, xp, created_at, seen_at) VALUES (?, ?, ?, 150, ?, 0, ?)");
    put.run(1, "Nie gefahren", null, 0, 0);
    put.run(2, "Nur Bestzeit", null, 0, 0);
    put.run(3, "Mit EP", null, 5, 0);
    put.run(4, "Mit Konto", "konto", 0, 0);
    put.run(5, "Gerade da", null, 0, Date.now());
    db.exec("INSERT INTO records VALUES (2, 'kueche@4', 'flitzer', 12.5, '{}', 0)");
    new Accounts(db).cleanUp();
    expect(db.prepare("SELECT id FROM users ORDER BY id").all().map((u) => u.id)).toEqual([2, 3, 4, 5]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM records").get()).toEqual({ n: 1 });
  });

  it("gleichzeitige Käufe buchen nur einmal, das Kassenbuch geht auf", async () => {
    const { id } = await p.join();
    db.prepare("UPDATE users SET coins = 1000 WHERE id = ?").run(id);
    db.prepare("INSERT INTO ledger (user_id, coins, reason, at) VALUES (?, 850, 'test', 0)").run(id);
    const all = await Promise.all(Array.from({ length: 5 }, () => p.call("POST", "/cars", { carId: "seifenkiste" })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(1);
    const { coins } = (await p.call("GET", "/me")).body.profile;
    expect(coins).toBe(200);
    expect(db.prepare("SELECT SUM(coins) AS s FROM ledger WHERE user_id = ?").get(id)).toEqual({ s: coins });
  });
});

describe("Premium-Strecke", () => {
  it("braucht erst EP, dann Münzen, und wird nur einmal gekauft", async () => {
    const { id } = await p.join();
    const have = (coins: number, xp: number) => db.prepare("UPDATE users SET coins = ?, xp = ? WHERE id = ?").run(coins, xp, id);
    const buy = async (trackId: unknown = "monaco") => p.call("POST", "/tracks", { trackId });
    const drive = async () => (await p.call("POST", "/runs", { ...RACE, trackId: "monaco" })).status;
    const price = trackPrice("monaco");

    have(price, 3999);
    expect((await buy()).body.message).toContain("EP");
    have(price - 1, 4000);
    expect((await buy()).body.message).toContain("Münzen");
    expect(await drive()).toBe(400);
    for (const other of ["waldpark", "mond", null, { a: 1 }]) expect((await buy(other)).status).toBe(400);
    expect((await p.call("GET", "/me")).body.profile).toMatchObject({ coins: price - 1, tracks: [] });

    have(price + 7, 4000);
    expect((await buy()).body).toMatchObject({ coins: 7, tracks: ["monaco"] });
    expect(db.prepare("SELECT coins FROM ledger WHERE user_id = ? AND reason = 'track:monaco'").get(id)).toEqual({ coins: -price });
    expect(await drive()).toBe(200);
    have(price, 4000);
    expect((await buy()).status).toBe(409);
    expect((await p.call("GET", "/me")).body.profile.coins).toBe(price);

    // The other premium track is bought on its own.
    expect((await p.call("POST", "/runs", { ...RACE, trackId: "beachcity" })).status).toBe(400);
    expect((await buy("beachcity")).body).toMatchObject({ coins: 0, tracks: ["beachcity", "monaco"] });
    expect((await p.call("POST", "/runs", { ...RACE, trackId: "beachcity" })).status).toBe(200);
  });

  it("bis zum ersten beendeten Rennen fahren die Gegner auf Normal ohne Tuning", async () => {
    const { id } = await p.join();
    const setup = async (o: object = {}) => (await p.call("POST", "/runs", { ...RACE, ...o })).body.setup;
    expect(await setup()).toMatchObject({ stockRivals: true });
    // Started again without having finished: still the first one.
    expect(await setup()).toMatchObject({ stockRivals: true });
    expect(await setup({ difficulty: "hard" })).not.toHaveProperty("stockRivals");
    expect(await setup({ mode: "timeTrial" })).not.toHaveProperty("stockRivals");
    // Nobody can ask for it.
    db.prepare("UPDATE users SET xp = 20 WHERE id = ?").run(id);
    expect(await setup({ stockRivals: true })).not.toHaveProperty("stockRivals");
  });

  it("auf den Schumi-Ring dürfen nur Karts, die hat jeder", async () => {
    await p.join();
    const drive = (carId: string, trackId = "schumiring") => p.call("POST", "/runs", { ...RACE, trackId, carId });
    const no = await drive("flitzer");
    expect(no.status).toBe(400);
    expect(no.body.message).toContain("nicht erlaubt");
    expect((await drive("kart")).body.setup).toMatchObject({ trackId: "schumiring", carId: "kart" });
    expect((await drive("kart", "kinderzimmer")).status).toBe(200);
  });

  it.each(["bauernhof", "monaco", "beachcity", "eifelgp", "deutschlandring", "karlmayring"])("%s: allein ist die Boxengasse zu, und die Runde zählt", async (trackId) => {
    const { id: user } = await p.join();
    db.prepare("INSERT INTO tracks (user_id, track) VALUES (?, ?)").run(user, trackId);
    const { id, setup } = (await p.call("POST", "/runs", { ...RACE, mode: "timeTrial", trackId })).body;
    const run = new SoloRun(setup, getTrack(trackId));
    const bot = botDriver();
    const log = new CommandLog();
    const pit = run.world.track.shortcuts.find((s) => s.def.pit)!;
    while (run.player.lapTimes.length < 1 && log.length < 60 * 150) {
      const { state: s, lap, nearest } = run.player;
      let c = bot(run.world, run.playerId);
      // Tries to turn in and scrapes along the pylons.
      const past = (nearest - pit.from + run.world.track.count) % run.world.track.count;
      if (lap === 1 && past < 25) {
        const k = Math.min(pit.count - 1, projectOnPath(pit, s.x, s.y).i + 5);
        const want = Math.atan2(pit.ys[k] - s.y, pit.xs[k] - s.x) - s.heading;
        const err = Math.atan2(Math.sin(want), Math.cos(want));
        c = encodeCommand({ ...NO_INPUT, throttle: true, steer: err > 0.05 ? 1 : err < -0.05 ? -1 : 0 });
      }
      log.push(c);
      run.step(c);
      expect(run.player.shortcut).not.toBe(pit.index);
    }
    expect(run.player.fuel).toBe(1);
    pass((log.length / 60) * 1000);
    const done = await p.call("POST", `/runs/${id}/finish`, { log: log.encode() });
    expect(done.body.result.lapTimes).toEqual(run.player.lapTimes);
    expect(done.body.profile.records[`${trackId}:flitzer`]).toBe(run.player.bestLap);
  });

  it("ist an Weihnachten für alle offen, danach wieder zu", async () => {
    await p.join();
    vi.setSystemTime(new Date("2026-12-25T12:00:00+01:00"));
    expect((await p.call("POST", "/runs", { ...RACE, trackId: "monaco" })).status).toBe(200);
    vi.setSystemTime(new Date("2026-12-27T00:00:00+01:00"));
    expect((await p.call("POST", "/runs", { ...RACE, trackId: "monaco" })).status).toBe(400);
  });
});

describe("Weihnachten", () => {
  it("öffnet alle Strecken und Autos, ungekaufte nur ohne Tuning", async () => {
    const { id } = await p.join();
    db.prepare("UPDATE users SET coins = 10000 WHERE id = ?").run(id);
    const gift = { ...RACE, carId: "rakete", trackId: "waldpark" };
    expect((await p.call("POST", "/runs", gift)).status).toBe(400);

    vi.setSystemTime(new Date("2026-12-24T12:00:00+01:00"));
    const started = await p.call("POST", "/runs", gift);
    expect(started.body.setup).toMatchObject({ carId: "rakete", trackId: "waldpark", tuning: NO_TUNING, color: carById("rakete").defaultColor });
    expect((await p.call("POST", "/runs", { ...gift, carId: "mond" })).status).toBe(400);
    // Racing it does not make it yours: no tuning, no paint.
    expect((await p.call("POST", "/cars/rakete/workshop", { tuning: { engine: 1 } })).status).toBe(400);
    expect((await p.call("POST", "/cars/rakete/workshop", { paint: 0 })).status).toBe(400);
    expect((await p.call("GET", "/me")).body.profile).toMatchObject({ owned: ["flitzer", "kart"], coins: 10000 });
    // Bought, it can be tuned as always.
    await p.call("POST", "/cars", { carId: "rakete" });
    expect((await p.call("POST", "/cars/rakete/workshop", { tuning: { engine: 1 } })).status).toBe(200);
    expect((await p.call("POST", "/runs", gift)).body.setup.tuning).toMatchObject({ engine: 1 });

    vi.setSystemTime(new Date("2026-12-27T00:00:00+01:00"));
    expect((await p.call("POST", "/runs", { ...RACE, carId: "brummi" })).status).toBe(400);
    expect((await p.call("POST", "/runs", { ...RACE, trackId: "waldpark" })).status).toBe(400);
  });

  it("wertet ein Rennen, das vor Mitternacht begonnen hat", async () => {
    await p.join();
    vi.setSystemTime(new Date("2026-12-26T23:59:30+01:00"));
    const { id, setup } = (await p.call("POST", "/runs", { ...RACE, carId: "rakete", trackId: "kueche" })).body;
    const { log, ticks, run } = driveRun(setup);
    pass((ticks / 60) * 1000);
    const done = await p.call("POST", `/runs/${id}/finish`, { log });
    expect(done.status).toBe(200);
    expect(done.body.result.lapTimes).toEqual(run.player.lapTimes);
  });
});

describe("Rennen", () => {
  it("prüft Auto, Strecke und Version vor dem Start", async () => {
    await p.join();
    for (const bad of [{ carId: "rakete" }, { trackId: "waldpark" }, { trackId: "mond" }, { mode: "x" }, { difficulty: "constructor" }])
      expect((await p.call("POST", "/runs", { ...RACE, ...bad })).status, JSON.stringify(bad)).toBe(400);
    expect((await p.call("POST", "/runs", { ...RACE, version: "alt" })).body.error).toBe("version");
  });

  it("rechnet ein Rennen nach und schreibt es genau einmal gut", async () => {
    await p.join();
    const { id, setup } = (await p.call("POST", "/runs", RACE)).body;
    const { log, ticks, run } = driveRun(setup);
    pass((ticks / 60) * 1000);
    const done = (await p.call("POST", `/runs/${id}/finish`, { log })).body;
    expect(done.result).toMatchObject({ finished: true, newRecord: true, lapTimes: run.player.lapTimes });
    expect(done.profile.coins).toBe(START_COINS + done.result.reward.total);
    expect(done.profile.xp).toBe(done.result.xp);
    const key = trackKey(TRACKS[0]);
    expect(done.profile.records[`${TRACKS[0].id}:flitzer`]).toBe(run.player.bestLap);
    expect((await p.call("GET", `/ghosts/${encodeURIComponent(key)}/flitzer`)).body.lapTime).toBe(run.player.bestLap);

    const again = (await p.call("POST", `/runs/${id}/finish`, { log })).body;
    expect(again.profile.coins).toBe(done.profile.coins);
    expect(again.result).toEqual(done.result);
  });

  it("lehnt zu schnelle, kaputte, fremde und überholte Läufe ab", async () => {
    await p.join();
    let { id, setup } = (await p.call("POST", "/runs", RACE)).body;
    const { log, ticks } = driveRun(setup, 1);
    pass((ticks / 60) * 500);
    expect((await p.call("POST", `/runs/${id}/finish`, { log })).status).toBe(410);

    ({ id } = (await p.call("POST", "/runs", RACE)).body);
    pass(60_000);
    const other = new Player(app);
    await other.join("Otto");
    expect((await other.call("POST", `/runs/${id}/finish`, { log })).status).toBe(410);
    expect((await p.call("POST", `/runs/${id}/finish`, { log: "????" })).status).toBe(410);

    ({ id } = (await p.call("POST", "/runs", RACE)).body);
    await p.call("POST", "/runs", RACE);
    pass(60_000);
    expect((await p.call("POST", `/runs/${id}/finish`, { log })).status).toBe(410);
    expect((await p.call("GET", "/me")).body.profile).toMatchObject({ coins: START_COINS, xp: 0, records: {} });
  });

  it("Herumstehen bringt nichts", async () => {
    await p.join();
    const { id } = (await p.call("POST", "/runs", RACE)).body;
    const log = new CommandLog();
    for (let i = 0; i < 3600; i++) log.push(0);
    pass(60_000);
    const done = (await p.call("POST", `/runs/${id}/finish`, { log: log.encode() })).body;
    expect(done.result).toMatchObject({ finished: false, xp: 0 });
    expect(done.profile.coins).toBe(START_COINS);
  });
});

describe("Bestenliste", () => {
  it("zählt pro Fahrer die beste Runde, filtert nach Auto und zeigt die eigene Zeile", async () => {
    const track = trackKey(TRACKS[0]);
    const put = db.prepare("INSERT INTO records (user_id, track, car, time, ghost, at) VALUES (?, ?, ?, ?, ?, ?)");
    const drivers: number[] = [];
    for (let i = 0; i < 52; i++) {
      const id = Number(db.prepare("INSERT INTO users (name, coins, created_at, seen_at) VALUES (?, 0, 0, 0)").run(`F${i}`).lastInsertRowid);
      put.run(id, track, "flitzer", 20 + i, `{"von":${id}}`, i);
      drivers.push(id);
    }
    put.run(drivers[3], track, "rakete", 10, "{}", 99);
    const { id } = await p.join();
    put.run(id, track, "flitzer", 500, "{}", 100);

    const url = `/leaderboards/${encodeURIComponent(track)}`;
    const all = (await p.call("GET", url)).body;
    expect(all.entries).toHaveLength(50);
    expect(all.entries[0]).toEqual({ rank: 1, userId: drivers[3], name: "F3", car: "rakete", time: 10 });
    expect(all.entries.filter((e: { userId: number }) => e.userId === drivers[3])).toHaveLength(1);
    expect(all.me).toMatchObject({ rank: 53, userId: id });
    expect((await p.call("GET", `${url}?car=flitzer`)).body.entries[0]).toMatchObject({ name: "F0", rank: 1 });
    expect((await p.call("GET", `${url}?car=rakete`)).body).toMatchObject({ entries: [{ name: "F3" }], me: null });
    expect((await p.call("GET", `/ghosts/${encodeURIComponent(track)}/flitzer?user=${drivers[0]}`)).body).toEqual({ von: drivers[0] });
  });

  it("Zeiten von früheren Fassungen einer Strecke zählen genauso", async () => {
    const [{ id: track }, other] = TRACKS;
    const put = db.prepare("INSERT INTO records (user_id, track, car, time, ghost, at) VALUES (?, ?, 'flitzer', ?, ?, ?)");
    const { id: rival } = await new Player(app).join("Otto");
    const { id } = await p.join();
    put.run(rival, `${track}@4`, 20, "{}", 1);
    // My fastest lap is from before two rebuilds, driven when keys had no version yet.
    put.run(id, track, 5, '{"alt":1}', 2);
    put.run(id, `${track}@3`, 21, "{}", 3);
    put.run(id, `${track}@4`, 30, "{}", 4);
    // Another track whose name begins the same way.
    put.run(id, `${track}2@4`, 1, "{}", 5);
    put.run(id, `${other.id}@3`, 40, "{}", 6);

    const { profile } = (await p.call("GET", "/me")).body;
    expect(profile.records[`${track}:flitzer`]).toBe(5);
    expect(profile.records[`${other.id}:flitzer`]).toBe(40);
    for (const key of [track, trackKey(TRACKS[0])]) {
      const board = (await p.call("GET", `/leaderboards/${encodeURIComponent(key)}`)).body;
      expect(board.entries.map((e: { userId: number; time: number }) => [e.userId, e.time])).toEqual([[id, 5], [rival, 20]]);
      expect((await p.call("GET", `/ghosts/${encodeURIComponent(key)}/flitzer`)).body).toEqual({ alt: 1 });
    }
    expect(profile.badges.streckenkoenig).toBe(1);

    // A slower lap today is no new record, and takes nothing away.
    const { id: run, setup } = (await p.call("POST", "/runs", RACE)).body;
    const { log, ticks } = driveRun(setup, 1);
    pass((ticks / 60) * 1000);
    const done = (await p.call("POST", `/runs/${run}/finish`, { log })).body;
    expect(done.result.newRecord).toBe(false);
    expect(done.profile.records[`${track}:flitzer`]).toBe(5);
    expect(db.prepare("SELECT COUNT(*) AS n FROM records WHERE user_id = ?").get(id)).toEqual({ n: 5 });
  });
});
