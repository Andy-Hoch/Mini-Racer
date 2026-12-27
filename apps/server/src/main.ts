import { createServer } from "node:http";
import { join } from "node:path";
import { buildApp } from "./app";
import { readConfig, VERSION } from "./config";
import { openDb } from "./db";
import { readSecret } from "./keys";
import { replayPool } from "./replay";

const config = readConfig();
const db = openDb(join(config.dataDir, "mini-racer.db"));
const pool = replayPool();
const app = await buildApp({ db, replay: pool.run, secret: readSecret(config.dataDir), clientDir: config.clientDir, proxies: config.proxies, lobbies: { maxRaces: config.maxRaces }, logger: true });

const [first, ...more] = config.ports;
await app.listen({ port: first, host: "0.0.0.0" });
const extra = more.map((port) =>
  createServer(app.routing)
    .on("upgrade", (...args) => app.server.emit("upgrade", ...args))
    .listen(port, "0.0.0.0"),
);
console.log(`Mini-Racer ${VERSION} läuft auf Port ${config.ports.join(", ")}`);

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    for (const s of extra) s.close();
    await app.close();
    await pool.close();
    db.close();
    process.exit(0);
  });
