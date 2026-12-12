<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Sonora — guía para agentes y colaboradores

Red social para descubrir música (feed tipo Pinterest con previews de canciones). Lee primero
`docs/REQUISITOS.md`, `docs/DISENO_BD.md`, `docs/STACK.md` y `docs/BACKEND.md`.

## Comandos

| Comando | Para qué |
|---------|----------|
| `npm run infra:up` | Levanta Postgres (5442), Postgres de pruebas (5443), RustFS/S3 (9000) y Mailpit (8025) |
| `npm run db:migrate` / `npm run db:test:migrate` | Aplica migraciones a la BD de desarrollo / de pruebas |
| `npm run db:new <nombre>` | Crea una migración SQL (dbmate) |
| `npm run db:types` | Regenera `src/server/db/types.generated.ts` tras cambiar el esquema |
| `npm test` | Migra la BD de pruebas y ejecuta Vitest |
| `npm run typecheck` | Comprueba tipos |
| `npm run worker` | Proceso de tareas en segundo plano (pg-boss) |

## Reglas de arquitectura (obligatorias)

1. **El esquema vive en `db/migrations/*.sql`** (SQL puro, con secciones `migrate:up` y `migrate:down`).
   Nunca edites una migración ya publicada: crea una nueva. Después, `npm run db:types`.
2. **La privacidad se decide en la BD.** Toda consulta que devuelva posts o perfiles filtra con
   `can_view_post(viewer, post)`, `can_view_profile(viewer, owner)` o `posts.is_discoverable`.
   No reimplementes esas reglas en TypeScript.
3. **Módulos en `src/server/modules/<módulo>/`.** Cada uno expone su API pública en `index.ts`;
   los demás módulos importan solo de ahí. Cada tabla tiene un único módulo dueño que escribe en ella
   (ver tabla en `docs/BACKEND.md`).
4. **El `Viewer` se pasa explícitamente** a los servicios. Ningún módulo lee cookies ni cabeceras;
   eso lo hace la capa de entrada (`src/app`) con `getViewer()` del módulo `auth`.
5. **Errores:** lanza `AppError` (`src/server/core/errors.ts`). Los errores de Postgres se traducen con
   `fromDbError`; los mensajes de los triggers ya están en español y llegan tal cual al usuario.
6. **Paginación por cursor** (`src/server/core/pagination.ts`), nunca con `OFFSET`.
7. **Sin `server-only`:** los módulos también se ejecutan en el worker (Node puro).
8. **Proveedores de música** solo a través de `MusicProvider` (módulo `catalog`). Nunca guardes audio.

## Pruebas

- Viven en `tests/`, usan la BD de pruebas (`TEST_DATABASE_URL`) y se ejecutan en serie.
- Usa `resetDb()` de `tests/helpers/db.ts` al inicio de cada archivo y los creadores de
  `tests/helpers/factories.ts` para los datos.
- Las llamadas a Deezer/iTunes se simulan con `vi.stubGlobal("fetch", ...)`; nunca dependas de la red.
- `db/tests/rules_smoke.sql` prueba las reglas SQL directamente (ver README).

## Commits

Mensajes en español con prefijo convencional (`feat(modulo):`, `fix:`, `docs:`, `test:`, `chore:`),
un commit por unidad lógica de trabajo, y la documentación actualizada en el mismo commit.
