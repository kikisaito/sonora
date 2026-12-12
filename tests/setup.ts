import { afterAll } from "vitest";
import { closeDb } from "@/server/core/db";

// Cada archivo de pruebas cierra su conexión al terminar
afterAll(async () => {
  await closeDb();
});
