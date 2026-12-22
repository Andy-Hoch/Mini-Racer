import { parentPort } from "node:worker_threads";
import { replay, type ReplayJob } from "./replay";

parentPort!.on("message", (job: ReplayJob) => parentPort!.postMessage({ outcome: replay(job) }));
