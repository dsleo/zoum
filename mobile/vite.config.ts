import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    host: true,
    port: 5173,
    allowedHosts: true
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    allowedHosts: true
  },
  worker: {
    format: "es"
  },
  build: {
    target: "es2022",
    sourcemap: true
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"]
  }
});
