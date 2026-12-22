import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { expect, it } from "vitest";
import { NO_TUNING, type RunSetup } from "@mini-racer/sim";
import { replay, replayPool } from "../src/replay";
import { driveRun } from "./helpers";

it("die Worker rechnen viele Läufe nacheinander nach und überstehen Fehler", async () => {
  const outfile = join(import.meta.dirname, "../dist/test/replayWorker.mjs");
  await build({ entryPoints: [join(import.meta.dirname, "../src/replayWorker.ts")], outfile, bundle: true, platform: "node", format: "esm" });
  const pool = replayPool(2, pathToFileURL(outfile));
  const setup: RunSetup = { mode: "timeTrial", trackId: "kinderzimmer", carId: "flitzer", difficulty: "normal", seed: 1, tuning: NO_TUNING, color: 0 };
  const job = { setup, log: driveRun(setup, 1).log, record: null, maxTicks: 1e5 };
  const want = replay(job);
  expect(want!.result.lapTimes).toHaveLength(1);
  const jobs = [job, { ...job, log: "?" }, job, { ...job, setup: { ...setup, trackId: "mond" } }, job, job, job];
  const got = await Promise.allSettled(jobs.map(pool.run));
  expect(got.map((g) => (g.status === "rejected" ? "Fehler" : g.value === null ? null : g.value.result.bestLap))).toEqual(
    [0, null, 0, "Fehler", 0, 0, 0].map((x) => (x === 0 ? want!.result.bestLap : x)),
  );
  await pool.close();
});
