import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { harnessFilesPlugin, xaiProxyPlugin } from "./vite.agentOsPlugins";

export default defineConfig({
  plugins: [react(), harnessFilesPlugin(), xaiProxyPlugin()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      // GUI writes these. Watching them reloads the client mid-session and
      // resets in-memory session state. Reads go through the dev middleware.
      ignored: ["**/feature_list.json", "**/progress.md", "**/session-handoff.md", "**/runs.md"],
    },
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari13",
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});