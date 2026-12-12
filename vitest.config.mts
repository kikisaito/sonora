import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import path from "node:path";

/** Misma BD de pruebas, pero con el usuario de la app (ver tests/global-setup.ts). */
function appUrl(ownerUrl: string): string {
  if (!ownerUrl) return "";
  const u = new URL(ownerUrl);
  u.username = "sonora_test_app";
  u.password = "sonora_test_app";
  return u.toString();
}

export default defineConfig(({ mode }) => {
  // Carga todas las variables de .env (no solo las VITE_*) y usa la BD de pruebas
  const fileEnv = loadEnv(mode, process.cwd(), "");
  return {
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
    test: {
      environment: "node",
      // `vitest run --mode stress` ejecuta solo las pruebas de estrés (tests/stress/*.stress.ts)
      include: mode === "stress" ? ["tests/stress/**/*.stress.ts"] : ["tests/**/*.test.ts"],
      testTimeout: mode === "stress" ? 120_000 : 15_000,
      hookTimeout: mode === "stress" ? 300_000 : 30_000,
      // La app se conecta con un usuario de MÍNIMO PRIVILEGIO (miembro de sonora_app);
      // OWNER_DATABASE_URL (dueño) solo la usan resetDb y la creación del usuario.
      env: {
        ...fileEnv,
        NODE_ENV: "test",
        DATABASE_URL: appUrl(fileEnv.TEST_DATABASE_URL ?? ""),
        OWNER_DATABASE_URL: fileEnv.TEST_DATABASE_URL ?? "",
      },
      globalSetup: ["tests/global-setup.ts"],
      // Las pruebas comparten la BD de pruebas: se ejecutan una detrás de otra
      fileParallelism: false,
      setupFiles: ["tests/setup.ts"],
    },
  };
});
