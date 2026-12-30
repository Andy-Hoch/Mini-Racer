import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { carOn, CARS, NO_TUNING, START_COINS, TRACKS } from "@mini-racer/sim";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { openDb, type Db } from "../src/db";
import { GIFTS, giftOf, keyFor, onceKeyFor, readSecret } from "../src/keys";
import { replay } from "../src/replay";
import { Player, testApp } from "./helpers";

const SECRET = "nur-fuer-tests-".repeat(3);
let app: FastifyInstance;
let db: Db;
let p: Player;
beforeEach(async () => {
  // Not at Christmas, when everything is open.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-15T12:00:00Z") });
  db = openDb(":memory:");
  app = await buildApp({ db, replay: async (job) => replay(job), secret: SECRET });
  p = new Player(app);
  await p.join();
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const unlock = (id: string, who = p) => who.call("POST", "/unlock", { key: keyFor(SECRET, id) });
const drive = async (trackId: string, carId = "flitzer") =>
  (await p.call("POST", "/runs", { mode: "race", trackId, carId, difficulty: "normal", version: "dev" })).status;

it("öffnet alle Strecken auf Dauer, auch die Premium-Strecken, ohne Münzen und EP", async () => {
  expect(await drive("monaco")).toBe(400);
  const { status, body } = await unlock("alle-strecken");
  expect(status).toBe(200);
  expect(body).toMatchObject({ coins: START_COINS, xp: 0, owned: ["flitzer", "kart"] });
  for (const t of TRACKS) expect(await drive(t.id, carOn(t, "flitzer")), t.id).toBe(200);
  // Someone else still has only the first one.
  const other = new Player(app);
  expect((await other.join("Otto")).tracks).toEqual([]);
});

it("öffnet eine einzelne Strecke und sonst nichts", async () => {
  expect((await unlock("beachcity")).body.tracks).toEqual(["beachcity"]);
  expect(await drive("beachcity")).toBe(200);
  expect(await drive("monaco")).toBe(400);
  // Bought already, so to say.
  expect((await p.call("POST", "/tracks", { trackId: "beachcity" })).status).toBe(409);
});

it("schenkt Autos, die man fahren und tunen kann, und lässt vorhandene in Ruhe", async () => {
  await p.call("POST", "/cars/flitzer/workshop", { tuning: { armor: 1 }, paint: null });
  const { body } = await unlock("rakete");
  expect(body.owned.sort()).toEqual(["flitzer", "kart", "rakete"]);
  expect(body.tuning.rakete).toEqual(NO_TUNING);
  expect(await drive("kinderzimmer", "rakete")).toBe(200);
  const all = (await unlock("alle-autos")).body;
  expect(all.owned.sort()).toEqual(CARS.map((c) => c.id).sort());
  expect(all.tuning.flitzer.armor).toBe(1);
  expect(all.paint.rakete).toBe(body.paint.rakete);
});

it("ein zweites Mal ändert nichts", async () => {
  const first = (await unlock("alle-strecken")).body;
  expect((await unlock("alle-strecken")).body).toEqual(first);
  expect(db.prepare("SELECT coins, xp FROM ledger WHERE reason = 'key:alle-strecken'").all()).toEqual([{ coins: 0, xp: 0 }]);
});

it("lehnt geratene, vertauschte und kaputte Schlüssel ab", async () => {
  const code = keyFor(SECRET, "monaco").slice("monaco-".length);
  const wrong = ["monaco", "monaco-", "monaco-AAAAAAAAAAAA", `beachcity-${code}`, `alle-strecken-${code}`, `constructor-${code}`, code, "", "x".repeat(5000), 5, null, {}, ["monaco"], keyFor("ein anderes Geheimnis", "monaco")];
  for (const key of wrong) expect((await p.call("POST", "/unlock", { key })).status, String(key).slice(0, 40)).toBe(400);
  expect((await p.call("GET", "/me")).body.profile.tracks).toEqual([]);
  expect((await new Player(app).call("POST", "/unlock", { key: keyFor(SECRET, "monaco") })).status).toBe(401);
});

it("ein Einmal-Link gilt nur für den ersten Spieler", async () => {
  const key = onceKeyFor(SECRET, "monaco");
  const otto = new Player(app);
  await otto.join("Otto");
  const redeem = (who: Player, k = key) => who.call("POST", "/unlock", { key: k });
  expect((await redeem(p)).body.tracks).toEqual(["monaco"]);
  const late = await redeem(otto, key.toLowerCase());
  expect(late.status).toBe(409);
  expect(late.body.message).toBe("Dieser Einmal-Link wurde schon eingelöst.");
  expect((await otto.call("GET", "/me")).body.profile.tracks).toEqual([]);
  // Opening it again is no mistake for the one who has it.
  expect((await redeem(p)).status).toBe(200);
  // Another link for the same track is another gift, and the lasting link still works.
  expect((await redeem(otto, onceKeyFor(SECRET, "monaco"))).body.tracks).toEqual(["monaco"]);
  const eva = new Player(app);
  await eva.join("Eva");
  expect((await unlock("monaco", eva)).body.tracks).toEqual(["monaco"]);
});

it("ein Einmal-Link ist nicht verbraucht, solange er nichts geöffnet hat", async () => {
  const key = onceKeyFor(SECRET, "monaco");
  await unlock("alle-strecken");
  expect((await p.call("POST", "/unlock", { key })).status).toBe(200);
  const otto = new Player(app);
  await otto.join("Otto");
  expect((await otto.call("POST", "/unlock", { key })).body.tracks).toEqual(["monaco"]);
});

it("zwei Spieler gleichzeitig: genau einer bekommt das Auto", async () => {
  const key = onceKeyFor(SECRET, "rakete");
  const players = await Promise.all(["Otto", "Eva", "Ida"].map(async (name) => {
    const q = new Player(app);
    await q.join(name);
    return q;
  }));
  const answers = await Promise.all(players.map((q) => q.call("POST", "/unlock", { key })));
  expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409]);
});

it("Einmal-Links lassen sich nicht umschreiben", async () => {
  const [, number, code] = onceKeyFor(SECRET, "monaco").match(/^monaco-einmal-(\w+)-(\w+)$/)!;
  const plain = keyFor(SECRET, "monaco").slice("monaco-".length);
  for (const key of [`monaco-einmal-AAAAAAAA-${code}`, `beachcity-einmal-${number}-${code}`, `monaco-${code}`, `monaco-einmal-${code}`, `monaco-einmal-${number}-${plain}`, `monaco-einmal-${plain}`])
    expect((await p.call("POST", "/unlock", { key })).status, key).toBe(400);
});

it("bremst das Durchprobieren", async () => {
  for (let i = 0; i < 30; i++) await p.call("POST", "/unlock", { key: "monaco-AAAAAAAAAAAA" });
  expect((await unlock("monaco")).status).toBe(429);
});

it("ohne Geheimnis gibt es keine Links", async () => {
  const plain = await testApp();
  const q = new Player(plain.app);
  await q.join();
  for (const secret of [SECRET, "", "undefined"]) expect((await q.call("POST", "/unlock", { key: keyFor(secret, "monaco") })).status).toBe(400);
  await plain.app.close();
});

it("jeder Schlüssel führt zu seinem Geschenk, auch klein geschrieben", () => {
  // Tracks and cars share one list of names.
  expect(Object.keys(GIFTS)).toHaveLength(TRACKS.length + CARS.length + 2);
  for (const id of Object.keys(GIFTS)) {
    expect(keyFor(SECRET, id)).toMatch(/^[a-z-]+-[A-Z2-9]{12}$/);
    expect(giftOf(SECRET, keyFor(SECRET, id).toLowerCase())).toEqual({ id, gift: GIFTS[id], once: false });
    const once = onceKeyFor(SECRET, id);
    expect(once.length).toBeLessThanOrEqual(60);
    expect(giftOf(SECRET, once.toLowerCase())).toMatchObject({ gift: GIFTS[id], once: true });
  }
});

it("legt das Geheimnis einmal an und behält es", () => {
  const dir = mkdtempSync(join(tmpdir(), "mini-racer-"));
  try {
    const secret = readSecret(join(dir, "neu"));
    expect(secret.length).toBeGreaterThanOrEqual(43);
    expect(readSecret(join(dir, "neu"))).toBe(secret);
    const file = join(dir, "neu", "unlock-secret");
    expect(readFileSync(file, "utf8")).toBe(secret);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
