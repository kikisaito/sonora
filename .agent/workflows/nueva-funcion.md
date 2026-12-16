---
description: Añadir un dato o una función nueva respetando la frontera web/API
---

1. Tipo en `packages/contracts/src/index.ts`.
2. Caso de uso en el módulo dueño (`apps/api/src/server/modules/<módulo>/`), exportado en su `index.ts`. Valida con Zod y `safeText()`; llama a `rateLimit("<acción>", viewer.id)` (añádela a `LIMITS`); privacidad con `can_view_post` / `can_view_profile` en SQL; errores con `AppError`.
3. Ruta de una línea en `apps/api/src/app/api/...` con `route("user", ...)`.
4. Comprobación del contrato en `apps/api/src/server/http/contract.ts`.
5. Llamada desde la web con `api()` de `apps/web/src/lib/api.ts` y tipos de `@/lib/types` (la web nunca importa de la API).
6. Pruebas en `apps/api/tests/modules/` (también casos de abuso: ids raros, sin permiso, límites).
7. Identidad visual «Vidrio» (regla 18 de `AGENTS.md`), las dos formas de reproducción si suena algo (regla 17) y la documentación en el mismo commit.
8. Ejecuta `/probar`.
