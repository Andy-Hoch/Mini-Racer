import { CARS, NO_TUNING, PAINT_COLORS, START_COINS } from "@mini-racer/sim";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Db } from "../src/db";
import { Player, testApp } from "./helpers";

let app: FastifyInstance;
let db: Db;
let p: Player;
let id: number;
beforeEach(async () => {
  ({ app, db } = await testApp());
  p = new Player(app);
  ({ id } = await p.join());
});
afterEach(() => app.close());

const [RED, ORANGE] = PAINT_COLORS;
const SAVE = {
  owned: ["flitzer", "muscle"],
  tuning: { flitzer: { ...NO_TUNING, engine: 5, tires: 2 }, muscle: { ...NO_TUNING, gearbox: 3 }, rakete: { ...NO_TUNING, engine: 5 } },
  paint: { flitzer: RED, muscle: ORANGE },
};
const adopt = (save: object = SAVE, who = p) => who.call("POST", "/me/old-save", save);

it("übernimmt Autos, Tuning und Lack, aber keine Münzen und EP", async () => {
  const { status, body } = await adopt({ ...SAVE, coins: 99999, xp: 99999 });
  expect(status).toBe(200);
  expect(body).toMatchObject({ coins: START_COINS, xp: 0, tuning: { flitzer: { engine: 5, tires: 2 }, muscle: { gearbox: 3 } }, paint: SAVE.paint });
  expect(body.owned.sort()).toEqual(["flitzer", "kart", "muscle"]);
  expect(body.maxTuning).toEqual(body.tuning);
  // Bought is bought: down and up again costs nothing, and races use it.
  expect((await p.call("POST", "/cars/flitzer/workshop", { tuning: { engine: 0 } })).status).toBe(200);
  expect((await p.call("POST", "/cars/flitzer/workshop", { tuning: { engine: 5 } })).body.coins).toBe(START_COINS);
  const run = await p.call("POST", "/runs", { mode: "race", trackId: "kinderzimmer", carId: "muscle", difficulty: "normal", version: "dev" });
  expect(run.body.setup.tuning).toMatchObject({ gearbox: 3 });
});

it("nimmt nichts weg: neu Gekauftes, eingebaute Teile und Lack bleiben", async () => {
  db.prepare("UPDATE users SET coins = 5000 WHERE id = ?").run(id);
  const now = (await p.call("POST", "/cars/flitzer/workshop", { tuning: { engine: 1, armor: 2 }, paint: PAINT_COLORS[5] })).body;
  const { body } = await adopt();
  expect(body.coins).toBe(now.coins);
  expect(body.tuning.flitzer).toEqual(now.tuning.flitzer);
  expect(body.paint.flitzer).toBe(now.paint.flitzer);
  expect(body.maxTuning.flitzer).toEqual({ ...NO_TUNING, engine: 5, tires: 2, armor: 2 });
});

it("geht nur einmal pro Konto, ein leerer Stand zählt nicht", async () => {
  expect((await adopt({ owned: ["flitzer"], tuning: {} })).status).toBe(200);
  expect((await adopt()).status).toBe(200);
  const again = await adopt({ owned: CARS.map((c) => c.id) });
  expect(again.status).toBe(409);
  expect((await p.call("GET", "/me")).body.profile.owned.sort()).toEqual(["flitzer", "kart", "muscle"]);
  expect((await adopt(SAVE, new Player(app))).status).toBe(401);
});

it("übersteht kaputte Stände", async () => {
  const before = (await p.call("GET", "/me")).body.profile;
  const broken = [{}, [], { owned: "muscle", tuning: 5, paint: "rot" }, { owned: [null, {}, "gibtsnicht"], tuning: { flitzer: null }, paint: [1] }, { tuning: { flitzer: { engine: "5", tires: -3, armor: { toString: 1 }, nitro: 4 } }, paint: { flitzer: 123 } }];
  for (const save of broken) {
    const r = await adopt(save);
    expect(r.status, JSON.stringify(save)).toBe(200);
    expect(r.body).toEqual(before);
  }
  expect((await adopt({ tuning: { flitzer: { engine: 99, tires: 2.4 } } })).body.maxTuning.flitzer).toMatchObject({ engine: 5, tires: 2 });
});
