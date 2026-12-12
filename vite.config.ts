/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.TAURI_DEV_HOST;

const reloadOnScriptChange: Plugin = {
  name: "reload-on-script-change",
  hotUpdate({ file }) {
    if (this.environment.name !== "client" || !/\.[cm]?[jt]sx?$/.test(file)) return;
    this.environment.hot.send({ type: "full-reload" });
    return [];
  },
};

export default defineConfig({
  plugins: [react(), reloadOnScriptChange],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: { main: "index.html", about: "about.html", reference: "reference.html" },
    },
  },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["{src,runtime}/**/*.test.ts"] } },
      { extends: true, test: { name: "ui", include: ["src/**/*.test.tsx"], environment: "happy-dom", setupFiles: ["src/test/setup-ui.ts"] } },
    ],
  },
});
