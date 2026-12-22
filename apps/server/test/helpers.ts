import type { FastifyInstance, InjectOptions } from "fastify";
import { CommandLog, MAX_RUN_TICKS, SoloRun, type RunSetup } from "@mini-racer/sim";
import { buildApp } from "../src/app";
import { openDb, type Db } from "../src/db";
import { replay } from "../src/replay";
import { getTrack } from "../src/tracks";
import { botDriver } from "../../../packages/sim/test/bot";

export async function testApp(): Promise<{ app: FastifyInstance; db: Db }> {
  const db = openDb(":memory:");
  return { app: await buildApp({ db, replay: async (job) => replay(job) }), db };
}

/** One browser: keeps its token. */
export class Player {
  token = "";
  constructor(private app: FastifyInstance) {}

  async call(method: "GET" | "POST" | "PUT", url: string, body?: object, headers: Record<string, string> = {}) {
    const req: InjectOptions = { method, url: `/api${url}`, headers: { ...(this.token && { authorization: `Bearer ${this.token}` }), ...headers } };
    if (body) req.payload = body;
    const res = await this.app.inject(req);
    const answer = res.body ? res.json() : null;
    if (answer?.token) this.token = answer.token;
    return { status: res.statusCode, body: answer, headers: res.headers };
  }

  async join(name = "Tina") {
    return (await this.call("POST", "/guest", { name })).body.profile;
  }
}

/** Drives a run the way the browser would and returns its recording. */
export function driveRun(setup: RunSetup, laps = Infinity) {
  const run = new SoloRun(setup, getTrack(setup.trackId));
  const bot = botDriver();
  const log = new CommandLog();
  while (!run.player.finished && run.player.lapTimes.length < laps && run.world.tick < MAX_RUN_TICKS.race) {
    const c = bot(run.world, run.playerId);
    log.push(c);
    run.step(c);
  }
  return { log: log.encode(), ticks: log.length, run };
}
