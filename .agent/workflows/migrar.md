---
description: Crear y aplicar una migración de base de datos en local (BD de desarrollo y de pruebas)
---

1. Crea el archivo `apps/api/db/migrations/<AAAAMMDDhhmmss>_<nombre>.sql` con las secciones `-- migrate:up` y `-- migrate:down` (SQL puro). Nunca edites una migración ya publicada en producción: crea una nueva.
2. Si añades una tabla con acciones de usuario, añade el trigger `assert_active_actor`. Si hace falta un valor nuevo de un enum, no lo uses como literal en la misma migración (usa `kind::text IN (...)`).
3. Comprueba que Docker esté levantado: `npm run infra:up`.
// turbo
4. Aplica en las dos BD: `bash scripts/migrar-docker.sh sonora-db-test-1 sonora_test apps/api/db/migrations` y `bash scripts/migrar-docker.sh sonora-db-1 sonora apps/api/db/migrations`.
5. Prueba la bajada y la subida en la BD de pruebas: `bash scripts/migrar-docker.sh sonora-db-test-1 sonora_test apps/api/db/migrations down <version>` y vuelve a aplicar.
// turbo
6. Regenera los tipos: `npm run db:types -w @sonora/api`.
7. Documenta la migración en `docs/DISENO_BD.md`.
