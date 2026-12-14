import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
    allowedHosts: ["localhost", "127.0.0.1"]
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    allowedHosts: ["localhost", "127.0.0.1"]
  },
  worker: {
    format: "es"
  },
  build: {
    target: "es2022",
    sourcemap: false
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"]
  }
});
