import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import path from "node:path";

export default defineConfig(({ mode }) => {
  // Carga todas las variables de .env (no solo las VITE_*) y usa la BD de pruebas
  const fileEnv = loadEnv(mode, process.cwd(), "");
  return {
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
    test: {
      environment: "node",
      include: ["tests/**/*.test.ts"],
      env: { ...fileEnv, NODE_ENV: "test", DATABASE_URL: fileEnv.TEST_DATABASE_URL ?? "" },
      // Las pruebas comparten la BD de pruebas: se ejecutan una detrás de otra
      fileParallelism: false,
      setupFiles: ["tests/setup.ts"],
    },
  };
});
