import path from "node:path";
import { defineConfig } from "vitest/config";

/** Pruebas de la web: sin base de datos ni servidor (la web no tiene datos propios). */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
