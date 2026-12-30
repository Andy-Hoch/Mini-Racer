import { spawn } from "node:child_process";
import * as esbuild from "esbuild";
import { rulesVersion } from "../../packages/sim/scripts/version.mjs";

const watch = process.argv.includes("--watch");
const options = {
  absWorkingDir: import.meta.dirname,
  entryPoints: { main: "src/main.ts", replayWorker: "src/replayWorker.ts", backup: "src/backup.ts", links: "src/links.ts" },
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  // Our own packages are TypeScript sources and get bundled, npm packages stay outside.
  external: ["fastify", "@fastify/*", "ws"],
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  define: { __VERSION__: JSON.stringify(watch ? "dev" : rulesVersion()) },
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.rebuild();
  await ctx.watch();
  const child = spawn(process.execPath, ["--watch", "--enable-source-maps", "dist/main.mjs"], { cwd: import.meta.dirname, stdio: "inherit", env: { ...process.env, PORT: "3000" } });
  child.on("exit", (code) => process.exit(code ?? 0));
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
} else await esbuild.build(options);
