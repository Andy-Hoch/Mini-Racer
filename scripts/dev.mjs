// Starts the game server (port 3000) and Vite (port 5173) together.
import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const children = ["@mini-racer/server", "@mini-racer/client"].map((w) => spawn(npm, ["run", "dev", "-w", w], { stdio: "inherit" }));
const stop = () => children.forEach((c) => c.kill());
for (const c of children) c.on("exit", stop);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, stop);
