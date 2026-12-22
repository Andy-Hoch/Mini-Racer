import { join } from "node:path";

declare const __VERSION__: string | undefined;

/** Rules version, set by the build (see packages/sim/scripts/version.mjs). */
export const VERSION = typeof __VERSION__ === "undefined" ? "dev" : __VERSION__;

export interface Config {
  /** Several ports: ONCE wants 80, docker-compose uses 8080. */
  ports: number[];
  dataDir: string;
  /** Built client; null in development, where Vite serves it. */
  clientDir: string | null;
  /** Addresses of proxies whose X-Forwarded-* headers count, e.g. "loopback,uniquelocal". */
  proxies: string[];
  /** Online races at the same time. */
  maxRaces: number;
}

export function readConfig(env = process.env): Config {
  return {
    ports: (env.PORT ?? "3000").split(",").map(Number),
    dataDir: env.DATA_DIR ?? join(import.meta.dirname, "../data"),
    clientDir: env.CLIENT_DIR ?? null,
    proxies: (env.TRUST_PROXY ?? "").split(",").filter(Boolean),
    maxRaces: Number(env.MAX_RACES ?? 6),
  };
}
