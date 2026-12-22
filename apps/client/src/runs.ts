import type { FinishedRun, StartedRun } from "@mini-racer/protocol";
import type { RunSetup } from "@mini-racer/sim";
import type { RaceSettings } from "./game";
import { api, OfflineError, ServerError } from "./net/api";
import { getProfile, isSignedIn, paintOf, setProfile, tuningOf } from "./profile";
import { readStored, writeStored } from "./storage";

/**
 * Single-player runs. The server hands out the race, the browser drives it
 * and sends back what the player pressed; the server replays that and books
 * coins, EP and records. Runs it could not be told about yet wait here.
 */

const PENDING = "mini-racer.pending";

interface PendingRun {
  id: string;
  user: number;
  log: string;
}

export interface Run {
  setup: RunSetup;
  /** null: training without the server, nothing counts. */
  id: string | null;
}

const pending = () => (readStored<PendingRun[]>(PENDING) ?? []).filter((r) => r.user === getProfile().id);
const forget = (id: string) => writeStored(PENDING, (readStored<PendingRun[]>(PENDING) ?? []).filter((r) => r.id !== id));

const sending = new Map<string, Promise<FinishedRun>>();

function send(run: PendingRun): Promise<FinishedRun> {
  let p = sending.get(run.id);
  if (!p) {
    p = deliver(run).finally(() => sending.delete(run.id));
    sending.set(run.id, p);
  }
  return p;
}

async function deliver(run: PendingRun): Promise<FinishedRun> {
  for (let attempt = 0; ; attempt++) {
    try {
      const done = await api<FinishedRun>("POST", `/runs/${run.id}/finish`, { log: run.log });
      forget(run.id);
      setProfile(done.profile);
      return done;
    } catch (e) {
      if (!(e instanceof ServerError)) throw e;
      // Still checking an earlier try whose answer got lost.
      if (e.code === "busy" && attempt < 20) {
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
      if (e.code !== "busy" && e.code !== "server" && e.code !== "unauthorized") forget(run.id);
      throw e;
    }
  }
}

/** Sends everything that is still waiting. */
export async function sendPending(): Promise<void> {
  for (const run of pending()) await send(run).catch((e) => console.warn("Rennen nicht gewertet:", e.message));
}

/** Hands a driven run to the server; it stays stored until the server has it. */
export function finishRun(id: string, log: string): Promise<FinishedRun> {
  const run = { id, user: getProfile().id, log };
  writeStored(PENDING, [...pending(), run].slice(-5));
  return send(run);
}

/** Starts a run: with the server if possible, else as training. */
export async function startRun(s: RaceSettings): Promise<Run> {
  if (isSignedIn()) {
    try {
      // Starting a new run makes the server drop an unfinished one, so waiting ones go first.
      await sendPending();
      const { mode, trackId, carId, difficulty } = s;
      return await api<StartedRun>("POST", "/runs", { mode, trackId, carId, difficulty, version: __VERSION__ });
    } catch (e) {
      if (!(e instanceof OfflineError)) throw e;
    }
  }
  return { id: null, setup: { ...s, seed: 1 + Math.floor(Math.random() * 0xffff), tuning: tuningOf(s.carId), color: paintOf(s.carId) } };
}
