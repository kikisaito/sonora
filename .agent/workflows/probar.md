---
description: Ejecutar todas las comprobaciones de Sonora antes de un commit
---

// turbo
1. `npm run typecheck`
// turbo
2. `npm run lint`
// turbo
3. Pruebas de la API: `cd apps/api; npx vitest run` (usa la BD de pruebas en el puerto 5443; si Docker se reinició, migra primero con `/migrar`).
// turbo
4. Pruebas de la web: `cd apps/web; npx vitest run`
5. Si tocaste algo con carga o concurrencia: `cd apps/api; npx vitest run --mode stress` (unos 50 s).
6. Si cambiaste reglas SQL: en Bash, `psql -h localhost -p 5443 -U sonora -d sonora_test -v ON_ERROR_STOP=1 -q -f apps/api/db/tests/rules_smoke.sql` (no uses PowerShell para redirigir: rompe UTF-8).
7. Informa los conteos reales (por ejemplo, «403 de 403 pruebas de la API»), nunca cifras sin su salida.
