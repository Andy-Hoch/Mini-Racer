import { defineConfig } from "vite";
import { rulesVersion } from "../../packages/sim/scripts/version.mjs";

export default defineConfig(({ command }) => ({
  server: {
    port: 5173,
    // The game server (npm run dev starts both).
    proxy: { "/api": { target: "http://localhost:3000", ws: true } },
  },
  define: { __VERSION__: JSON.stringify(command === "build" ? rulesVersion() : "dev") },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
}));
