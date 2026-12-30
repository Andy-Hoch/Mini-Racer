import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { Awards } from "@mini-racer/protocol";
import { BADGES, CARS, trackKey, TRACKS, type BadgeId, type RunResult } from "@mini-racer/sim";
import { buildApp } from "../src/app";
import { awardsOf, badgesOf, checkBadges } from "../src/badges";
import { openDb, type Db } from "../src/db";
import { Player, testApp } from "./helpers";

let app: FastifyInstance;
let db: Db;
let me: number;
let p: Player;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-15T12:00:00Z") });
  ({ app, db } = await testApp());
  p = new Player(app);
  me = (await p.join()).id;
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const lap = (user: number, track: number, time: number, at: number, car = "flitzer") =>
  db.prepare("INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, '{}', ?)").run(user, trackKey(TRACKS[track]), car, time, at);
const badge = (id: BadgeId) => awardsOf(db, me).badges.find((b) => b.id === id)!;
const rival = async () => (await new Player(app).join("Otto")).id as number;

it("wer neu ist, hat keine Abzeichen", async () => {
  expect((await new Player(app).call("GET", "/me/awards")).status).toBe(401);
  const a = (await p.call("GET", "/me/awards")).body as Awards;
  expect(a).toMatchObject({ cups: [], records: [], others: [] });
  expect(a.badges.map((b) => b.id)).toEqual(BADGES.map((b) => b.id));
  expect(a.badges.every((b) => !b.earned.length)).toBe(true);
  expect((await p.call("GET", "/me")).body.profile.badges).toEqual({});
});

it("Pokale: nur die eigenen, die neuesten zuerst", async () => {
  const other = await rival();
  const put = db.prepare("INSERT INTO trophies (cup_id, user_id, place, races, drivers, at) VALUES (?, ?, ?, ?, ?, ?)");
  put.run("a", me, 2, 3, 4, 100);
  put.run("b", me, 1, 5, 6, 300);
  put.run("b", other, 2, 5, 6, 300);
  expect(awardsOf(db, me).cups).toEqual([{ place: 1, races: 5, drivers: 6, at: 300 }, { place: 2, races: 3, drivers: 4, at: 100 }]);
});

it("Rekorde: die beste Runde je Strecke mit Rang, ohne frühere Streckenversionen", async () => {
  const other = await rival();
  lap(me, 0, 20, 1);
  lap(me, 0, 19, 2, "rakete");
  lap(other, 0, 18, 3);
  lap(other, 0, 18.5, 4, "rakete");
  lap(me, 1, 30, 5);
  db.prepare("INSERT INTO records VALUES (?, ?, 'flitzer', 1, '{}', 9)").run(me, `${TRACKS[2].id}@0`);
  db.prepare("INSERT INTO records VALUES (?, 'mondbasis@2', 'ufo', 7, '{}', 10)").run(me);
  const { records, others } = awardsOf(db, me);
  // Nothing in the database stays hidden: slower cars, earlier layouts, even what the game no longer has.
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM records WHERE user_id = ?").get(me) as { n: number };
  expect(records.length + others.length).toBe(n);
  expect(others).toContainEqual({ trackId: TRACKS[0].id, car: "flitzer", time: 20, at: 1, old: false });
  expect(others).toContainEqual({ trackId: TRACKS[2].id, car: "flitzer", time: 1, at: 9, old: true });
  expect(others).toContainEqual({ trackId: "mondbasis", car: "ufo", time: 7, at: 10, old: true });
  // Only today's layouts count for the places and the badges.
  expect(badge("weltenbummler").value).toBe(2);
  expect(records).toEqual([
    { trackId: TRACKS[0].id, car: "rakete", time: 19, at: 2, rank: 2, drivers: 2 },
    { trackId: TRACKS[1].id, car: "flitzer", time: 30, at: 5, rank: 1, drivers: 1 },
  ]);
});

it("Weltenbummler: erst mit der letzten Strecke, dann für immer", () => {
  TRACKS.slice(1).forEach((_, i) => lap(me, i + 1, 20, 10 + i));
  expect(badge("weltenbummler")).toEqual({ id: "weltenbummler", value: TRACKS.length - 1, earned: [] });
  lap(me, 0, 20, 500);
  expect(badge("weltenbummler").earned).toEqual([500]);
  db.exec("DELETE FROM records");
  expect(badge("weltenbummler")).toEqual({ id: "weltenbummler", value: 0, earned: [500] });
});

it("Streckenkönig: nur vor anderen Fahrern, und wer überholt wird, behält das Abzeichen", async () => {
  const other = await rival();
  for (let i = 0; i < 3; i++) lap(me, i, 20, i + 1);
  expect(badge("streckenkoenig")).toMatchObject({ value: 0, earned: [] });
  lap(other, 0, 21, 9);
  expect(badge("streckenkoenig")).toMatchObject({ value: 1, earned: [1] });
  lap(other, 1, 21, 9);
  // Just as fast, but later.
  lap(other, 2, 20, 9);
  expect(badge("streckenkoenig")).toMatchObject({ value: 3, earned: [1, 3] });
  for (let i = 0; i < 3; i++) lap(other, i, 10, 20);
  expect(badge("streckenkoenig")).toMatchObject({ value: 0, earned: [1, 3] });
});

it("Seriensieger zählt Online-Siege mit Gegnern, auch frühere mit ihrem Datum", () => {
  const race = (n: number, place: number, time: number | null, xp: number) => {
    db.prepare("INSERT INTO races VALUES (?, 'x', 0, ?)").run(`r${n}`, n);
    db.prepare("INSERT INTO race_results VALUES (?, ?, 'flitzer', ?, ?, 1, 0, ?)").run(`r${n}`, me, place, time, xp);
  };
  race(1, 2, 50, 20);
  race(2, 1, null, 0);
  race(3, 1, 50, 0);
  expect(badge("seriensieger")).toMatchObject({ value: 0, earned: [] });
  for (let i = 0; i < 10; i++) race(100 + i, 1, 50, 30);
  expect(badge("seriensieger")).toMatchObject({ value: 10, earned: [100, 109] });
});

it("Sammler und Schrauber kommen sofort beim Kaufen und Tunen", async () => {
  db.prepare("UPDATE users SET coins = 1000000 WHERE id = ?").run(me);
  const priced = CARS.filter((c) => c.price);
  let profile;
  for (const c of priced) profile = (await p.call("POST", "/cars", { carId: c.id })).body;
  expect(profile.badges).toEqual({ sammler: 1 });
  const tuning = Object.fromEntries(["engine", "gearbox", "tires", "steering", "armor"].map((k) => [k, 5]));
  const almost = (await p.call("POST", "/cars/flitzer/workshop", { tuning: { ...tuning, engine: 4 } })).body;
  expect(almost.badges).toEqual({ sammler: 1 });
  expect((await p.call("POST", "/cars/flitzer/workshop", { tuning })).body.badges).toEqual({ sammler: 1, schrauber: 1 });
});

it("Waldpark-Champion bekommt das Datum, an dem die EP voll waren", () => {
  const put = db.prepare("INSERT INTO ledger (user_id, coins, xp, reason, at) VALUES (?, 0, ?, 'run:x', ?)");
  put.run(me, 3999, 10);
  put.run(me, 1, 20);
  put.run(me, 500, 30);
  db.prepare("UPDATE users SET xp = 4500 WHERE id = ?").run(me);
  expect(badge("champion")).toEqual({ id: "champion", value: 4500, earned: [20] });
});

it("Maschinenstürmer: nur gewonnene Rennen auf Schwer zählen, jede Strecke einmal", async () => {
  let result: Partial<RunResult> = {};
  const fixed = await buildApp({ db, replay: async () => ({ result: { finished: true, place: 1, lapTimes: [], bestLap: null, newRecord: false, reward: { total: 5, lines: [] }, xp: 5, ...result }, ghost: null }) });
  const q = new Player(fixed);
  q.token = p.token;
  const drive = async (setup: object, outcome: Partial<RunResult> = {}) => {
    result = outcome;
    const { id } = (await q.call("POST", "/runs", { mode: "race", trackId: "kinderzimmer", carId: "flitzer", difficulty: "hard", version: "dev", ...setup })).body;
    const { status, body } = await q.call("POST", `/runs/${id}/finish`, { log: "" });
    expect(status).toBe(200);
    return body.profile.badges.maschinenstuermer;
  };
  expect(await drive({ difficulty: "normal" })).toBeUndefined();
  expect(await drive({ mode: "timeTrial" })).toBeUndefined();
  expect(await drive({}, { place: 2 })).toBeUndefined();
  expect(await drive({}, { finished: false })).toBeUndefined();
  expect(await drive({})).toBe(1);
  expect(await drive({})).toBe(1);
  expect(badge("maschinenstuermer").value).toBe(1);
  for (const t of TRACKS.slice(0, 6)) db.prepare("INSERT OR IGNORE INTO solo_wins VALUES (?, ?, 5)").run(me, t.id);
  expect(badge("maschinenstuermer").earned).toHaveLength(2);
  await fixed.close();
});

it("ein Abzeichen wird nur einmal vergeben und behält sein Datum", () => {
  const cup = db.prepare("INSERT INTO trophies (cup_id, user_id, place, races, drivers, at, sweep) VALUES (?, ?, 1, 3, 2, ?, ?)");
  cup.run("a", me, 50, 0);
  expect(badge("durchmarsch").earned).toEqual([]);
  cup.run("b", me, 60, 1);
  checkBadges(db, me);
  cup.run("c", me, 55, 1);
  checkBadges(db, me);
  expect(badge("durchmarsch").earned).toEqual([60]);
  expect(badgesOf(db, me)).toEqual({ durchmarsch: 1 });
});

it("beim Update zählen die noch gespeicherten Siege auf Schwer mit", () => {
  const dir = mkdtempSync(join(tmpdir(), "mini-racer-"));
  try {
    const path = join(dir, "alt.db");
    const old = openDb(path);
    old.exec("DROP TABLE badges; DROP TABLE solo_wins; DROP TABLE trophies; PRAGMA user_version = 4;");
    old.exec("INSERT INTO users (id, name, coins, created_at, seen_at) VALUES (1, 'Tina', 0, 0, 0)");
    const run = old.prepare("INSERT INTO runs (id, user_id, setup, version, status, started_at, finished_at, result) VALUES (?, 1, ?, 'v', ?, 0, ?, ?)");
    const put = (id: string, at: number | null, o: { mode?: string; difficulty?: string; trackId?: string; status?: string; finished?: boolean; place?: number }) =>
      run.run(id, JSON.stringify({ mode: o.mode ?? "race", difficulty: o.difficulty ?? "hard", trackId: o.trackId ?? "kueche" }), o.status ?? "done", at,
        o.status ? null : JSON.stringify({ result: { finished: o.finished ?? true, place: o.place ?? 1 }, xpBefore: 0 }));
    put("a", 20, {});
    put("b", 10, {});
    put("c", 5, { trackId: "bad", difficulty: "normal" });
    put("d", 5, { trackId: "bad", place: 2 });
    put("e", 5, { trackId: "bad", finished: false });
    put("f", 5, { trackId: "bad", mode: "timeTrial" });
    put("g", null, { trackId: "bad", status: "open" });
    old.close();
    const now = openDb(path);
    expect(now.prepare("SELECT * FROM solo_wins").all()).toEqual([{ user_id: 1, track: "kueche", at: 10 }]);
    expect(awardsOf(now, 1).badges.find((b) => b.id === "maschinenstuermer")).toEqual({ id: "maschinenstuermer", value: 1, earned: [10] });
    now.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});
