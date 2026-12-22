import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import { decodeLog, encodeGhost, MAX_RUN_TICKS, replayRun, runResult, type RunResult, type RunSetup } from "@mini-racer/sim";
import { getTrack } from "./tracks";

export interface ReplayJob {
  setup: RunSetup;
  log: string;
  /** Best lap on this track and car so far. */
  record: number | null;
  /** The run cannot contain more ticks than time has passed. */
  maxTicks: number;
}

/** null: the recording is damaged or claims more time than has passed. */
export type ReplayOutcome = { result: RunResult; ghost: string | null } | null;

export function replay(job: ReplayJob): ReplayOutcome {
  const commands = decodeLog(job.log, Math.min(job.maxTicks, MAX_RUN_TICKS[job.setup.mode]));
  if (!commands) return null;
  const run = replayRun(job.setup, getTrack(job.setup.trackId), commands);
  return { result: runResult(run, job.record), ghost: run.ghost.best ? encodeGhost(run.ghost.best) : null };
}

export type Replayer = (job: ReplayJob) => Promise<ReplayOutcome>;

/** Far more than the longest run needs; only a stuck worker takes that long. */
const JOB_TIMEOUT_MS = 120_000;

/** Replays runs in worker threads, so online races on the main thread keep their pace. */
export function replayPool(
  size = Math.max(1, Math.min(2, availableParallelism() - 1)),
  script = new URL("./replayWorker.mjs", import.meta.url),
): { run: Replayer; close: () => Promise<void> } {
  interface Task {
    job: ReplayJob;
    resolve: (o: ReplayOutcome) => void;
    reject: (e: Error) => void;
  }
  interface Slot {
    worker: Worker;
    task: Task | null;
    timer?: NodeJS.Timeout;
  }
  const queue: Task[] = [];
  const slots = new Set<Slot>();
  let closed = false;

  const spawn = (): Slot => {
    const slot: Slot = { worker: new Worker(script), task: null };
    slots.add(slot);
    slot.worker.on("message", (m: { outcome?: ReplayOutcome }) => {
      // Node itself uses this channel too (in watch mode).
      if (m.outcome === undefined || !slot.task) return;
      const { resolve } = slot.task;
      clearTimeout(slot.timer);
      slot.task = null;
      resolve(m.outcome);
      next();
    });
    const lost = (e: Error) => {
      if (!slots.delete(slot)) return;
      clearTimeout(slot.timer);
      void slot.worker.terminate();
      slot.task?.reject(e);
      next();
    };
    slot.worker.on("error", lost);
    slot.worker.on("exit", () => lost(new Error("replay worker stopped")));
    return slot;
  };
  const next = () => {
    while (queue.length && !closed) {
      const slot = [...slots].find((s) => !s.task) ?? (slots.size < size ? spawn() : null);
      if (!slot) return;
      slot.task = queue.shift()!;
      slot.timer = setTimeout(() => void slot.worker.terminate(), JOB_TIMEOUT_MS);
      slot.worker.postMessage(slot.task.job);
    }
  };
  return {
    run: (job) =>
      new Promise((resolve, reject) => {
        queue.push({ job, resolve, reject });
        next();
      }),
    close: async () => {
      closed = true;
      await Promise.all([...slots].map((s) => s.worker.terminate()));
    },
  };
}
