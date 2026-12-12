import pg from "pg";
import { loadEnv } from "vite";

/**
 * Antes de las pruebas (ya migradas): crea un usuario de login que solo es
 * miembro de `sonora_app`, igual que en producción. Toda la batería se
 * ejecuta con él, así se demuestra que la app funciona con mínimo privilegio.
 */
export const APP_TEST_USER = "sonora_test_app";
export const APP_TEST_PASSWORD = "sonora_test_app";

export default async function setup(): Promise<void> {
  const env = loadEnv("test", process.cwd(), "");
  const owner = new pg.Client({ connectionString: env.TEST_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_TEST_USER}') THEN
          CREATE ROLE ${APP_TEST_USER} LOGIN PASSWORD '${APP_TEST_PASSWORD}' IN ROLE sonora_app;
        END IF;
      END $$;`); // sql-safe: constantes de la prueba
  } finally {
    await owner.end();
  }
}
