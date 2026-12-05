import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { harnessFilesPlugin, xaiProxyPlugin } from "./vite.agentOsPlugins";

export default defineConfig({
  plugins: [react(), harnessFilesPlugin(), xaiProxyPlugin()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari13",
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});