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

## Estructura y frontera (lee primero docs/ARQUITECTURA.md)

Monorepo: `apps/api` (API + worker, único dueño de los datos), `apps/web` (solo pantallas) y `packages/contracts` (tipos del contrato HTTP).

- **La web nunca importa de la API**: ni SQL, ni Kysely, ni `src/server`. Todo dato llega por `api()` (`apps/web/src/lib/api.ts`) y sus tipos de `@sonora/contracts`. ESLint lo impide.
- **Un dato nuevo** = tipo en `packages/contracts` → caso de uso en el módulo dueño → ruta de una línea → comprobación en `apps/api/src/server/http/contract.ts` → llamada desde la web.
- Salvo que se diga otra cosa, las rutas de este documento (`src/server/...`, `db/...`, `tests/...`) son de **`apps/api`**.

## Comandos

Desde la raíz. Los de la API llevan `-w @sonora/api`.

| Comando | Para qué |
|---------|----------|
| `npm run infra:up` | Levanta Postgres (5442), Postgres de pruebas (5443), RustFS/S3 (9000) y Mailpit (8025) |
| `npm run dev:api` / `npm run dev:web` | API en :4000 / web en :3000 |
| `npm run typecheck` · `npm run lint` · `npm test` | Tipos (incluido el contrato), lint (incluida la frontera) y pruebas de los tres paquetes |
| `npm run db:migrate -w @sonora/api` / `db:test:migrate` | Migraciones de la BD de desarrollo / de pruebas |
| `npm run db:new <nombre> -w @sonora/api` | Crea una migración SQL (dbmate) |
| `npm run db:types -w @sonora/api` | Regenera `src/server/db/types.generated.ts` tras cambiar el esquema |
| `npm run test:stress -w @sonora/api` | Concurrencia y carga (10 000 posts); ~1 min |
| `npm run worker -w @sonora/api` | Proceso de tareas en segundo plano (pg-boss) |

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

## Reglas de seguridad (obligatorias, ver docs/SEGURIDAD.md)

1. **Texto de usuario** siempre con `safeText()` (`core/text.ts`) en el esquema Zod: limpia controles, bidi y caracteres invisibles.
2. **Toda acción nueva de un usuario** llama a `rateLimit("<acción>", viewer.id)` (`core/rate-limit.ts`); añade la acción a `LIMITS` si no existe.
3. **Nunca devuelvas errores crudos**: la capa HTTP usa `toHttpError(err)`. El cliente de BD ya convierte cualquier error de Postgres en `AppError`.
4. **Ids que llegan del cliente**: valida el formato (`UUID_RE`) antes de usarlos en un `where` opcional. Un id vacío nunca debe "quitar un filtro".
5. **Imágenes**: guarda rutas y sírvelas con `await publicUrl(path)` (URL firmada). El bucket es privado.
6. **Datos de proveedores**: pásalos por `sanitizeTrack`/`safeProviderUrl` antes de guardarlos.
7. **Tablas nuevas con acciones de usuario**: añade el trigger `assert_active_actor` para que una cuenta suspendida no pueda escribir.
8. Cualquier evento de seguridad relevante se registra con `securityLog()`, sin datos personales ni secretos.
9. **Anti-DoS**: una operación cara nueva (más de ~50 ms de BD) necesita su propio límite pequeño en `LIMITS` y, si se puede, reutilizar resultados recientes (ver `freshOrRecentSession` en `feed`). Nada que se ejecute en `src/proxy.ts` puede tocar la BD.
10. **Llamadas a terceros** solo con `fetchJson` de `core/http-client.ts` (tiempo límite, tamaño máximo y cortacircuitos).
11. **SQL**: prohibidos `sql.raw`, `sql.lit`, `sql.id`, `sql.ref`, nombres de tabla interpolados y SQL concatenado. La auditoría de `tests/security/sql-injection.test.ts` falla si aparecen; una excepción justificada se marca con `// sql-safe: <motivo>`.
12. **Mínimo privilegio**: la app solo tiene DML (rol `sonora_app`). Si algo necesita DDL en tiempo de ejecución, va en una función `SECURITY DEFINER` con `search_path` fijo y sin parámetros de texto.
13. **Staff = MFA**: cualquier poder nuevo del staff pasa por `requireStaff` y por una regla SQL que exija `two_factor_enabled`.
14. **CSP con nonce** (`apps/web/src/lib/csp.ts`; la API usa `default-src 'none'`): nada de `<script>` en línea propio sin nonce ni `'unsafe-inline'` en `script-src`. Un origen nuevo de imágenes o audio se añade ahí.
15. **Hooks de Better Auth**: un solo `before` y un solo `after` en `auth/auth.ts`; cada medida (bloqueo por cuenta, contraseñas filtradas) es una función en su archivo que esos hooks llaman.
16. **Atribución del proveedor**: todo lo que reproduce una preview muestra de dónde viene y enlaza a la canción completa (ver `docs/PROVEEDORES.md`).
17. **Dos modos de reproducción** (`PLAYER_MODE`, `catalog/embed.ts`): cualquier pantalla nueva que suene debe funcionar en los dos. En `embed` ninguna URL de preview sale del servidor y las URLs de iframe solo se construyen con `embedUrl()`.
18. **Identidad visual v2 «Vidrio»** (`docs/identidad/README.md`): blanco y negro; superficies con `.glass` / `.glass-strong`, huecos con `.aurora`; lo activo en blanco sólido con texto negro (`bg-white text-black`); títulos con `.font-display` (Bricolage Grotesque compacta). Sin colores sueltos salvo el tono del perfil que elige cada persona. Sin etiquetas en MAYÚSCULAS ni separadores «·» (skills frontend-design). El movimiento (hover de botones y de las tarjetas de canción) sigue las reglas de la guía de identidad.

## Mapa de módulos (`src/server/modules/`)

| Módulo | Para qué | Dueño de |
|--------|----------|----------|
| `auth` | Better Auth, `getViewer(headers)`, sesiones, bienvenida, MFA, passkeys, bloqueo por cuenta (`lockout.ts`), contraseñas filtradas (`breach.ts`) | users (alta), user_identities, sessions, verifications, two_factors, passkeys |
| `users` | Onboarding, perfil, @usuario, privacidad, fotos, borrar/recuperar cuenta | users (perfil), user_favorite_genres, username_reservations |
| `social` | Seguir, solicitudes, listas, grupos de audiencia | follows, audience_groups, audience_group_members |
| `catalog` | Deezer/iTunes, canciones y artistas canónicos, previews | genres, *_aliases, artists, songs, provider_tracks, song_* |
| `media` | Imágenes (sharp + S3), cola de borrado | storage_deletions |
| `posts` | Publicar, editar, papelera, `hydratePosts`, listados | posts, post_audience, post_colors, hashtags, post_hashtags, post_mentions |
| `interactions` | Me gusta, guardados, reposts | likes, saves, reposts |
| `playback` | Preview de un post, reproducciones | plays |
| `feed` | Explorar, Siguiendo, Para ti (sesiones) | feed_sessions, feed_session_items, post_impressions |
| `reco` | Afinidades, similitud, ranking, sugerencias | user_*_affinity, user_similarity, pymk_*, reco_queue |
| `search` | Búsqueda global | — |
| `moderation` | Reportes, acciones del staff, auditoría, invitaciones a moderar | reports, moderation_log, staff_invitations |
| `space` | Space del perfil (mosaico de canciones, álbumes, artistas, fotos, GIFs, vídeos, notas y encabezados, con ancho, alto, color y letra), estado de 24 h que se puede escuchar y fondo del perfil | profile_tiles, profile_status, space_media, profile_backdrop |
| `mail` | Correos (API de Resend o SMTP) | — |
| `privacy` | Consentimientos, preferencias, exportación y ARCO | consent_records, privacy_preferences, arco_requests |
| `comments` | Comentarios en los posts, con respuestas, menciones y «nota» (me gusta con sonido) | comments, comment_mentions, comment_likes |
| `notifications` | Bandeja de notificaciones (las crean triggers) | notifications |
| `gifs` | Buscador de GIPHY; resuelve el GIF elegido a partir de su id | — |
| `metrics` | Panel de métricas de la cuenta dueña (solo conteos y datos públicos) | — |
| `lyrics` | Letras sincronizadas de LRCLIB; un post solo muestra su fragmento | song_lyrics |
| `badges` | Insignias: de rol, otorgadas y ganadas usando Sonora (con aviso), y la chapa elegida del catálogo | user_badges, user_badge_art |

El detalle de la API de cada módulo está en `docs/BACKEND.md`. Las tareas programadas están en `src/worker/jobs.ts`.

## Lecciones aprendidas (evita repetir estos errores)

- **Palabras reservadas en SQL:** no nombres una CTE `similar` (es parte de `SIMILAR TO`). Usa nombres como `sim`.
- **Operadores de pg_trgm (`%`)**: Kysely no los tipa; escribe esas condiciones con `sql<boolean>`.
- **Errores silenciosos en la cola de reco:** `processRecoQueue` registra con `console.error` y reencola; si una prueba de reco devuelve vacío, llama a `recomputeUser` directamente para ver el error.
- **`moderation_log.id` es `bigint`:** Kysely lo tipa como `string`.
- **pg-boss 12 es solo ESM** y exporta `{ PgBoss }` (no default). El worker no debe usar `await` de nivel superior.
- **Scripts sueltos con tsx:** el proyecto es CommonJS; usa extensión `.mts` si necesitas `await` de nivel superior.
- **PowerShell estropea UTF-8** al redirigir archivos a `psql`: usa Bash para `< apps/api/db/tests/rules_smoke.sql`.
- **`mockFetch` solo afecta a `fetch`:** el cliente S3 usa su propio HTTP, así que las pruebas de imágenes van contra RustFS real aunque fetch esté simulado.
- **Lematizador de español:** "atardeceres" y "atardecer" no comparten raíz; no escribas pruebas que dependan de eso.
- **Las pruebas usan un usuario de mínimo privilegio**: `resetDb`, `ownerQuery` y el setup global usan la conexión de dueño (`OWNER_DATABASE_URL`); nada más debería necesitarla.
- **`$'` en `String.replace`** es un patrón especial (texto tras la coincidencia): al editar código con expresiones regulares que terminan en `$'`, usa `split/join`.
- **MFA de Better Auth tiene dos capas de bloqueo**: por reto (pocos fallos) y por cuenta (10 fallos en total → 15 min).
- **Descarte de carga por espera, no por cola**: un tope fijo de peticiones en cola bloquea ráfagas legítimas; se usa la espera estimada (`core/db.ts`).
- **Next.js guarda el cuerpo antes del proxy**: el límite de tamaño del proxy no frena un cuerpo lento (slowloris); eso lo hace nginx.
- **PL/pgSQL y `NEW`**: un `CASE` que menciona `NEW.columna` falla en las tablas sin esa columna aunque esa rama no se ejecute; usa `IF/ELSIF` por tabla.
- **`next build` se ejecuta en modo producción**: no evalúes `env()` ni `auth()` al importar un módulo de `src/app`; hazlo dentro del handler (ver `api/auth/[...all]/route.ts`).
- **La BD de pruebas vive en memoria (tmpfs)**: si Docker se reinicia se vacía; `npm test` la vuelve a migrar.
- **Datos de prueba de proveedores**: usa dominios reales (`*.dzcdn.net`, `*.mzstatic.com`); otros se descartan a propósito.
- **Monorepo y Next**: cada app tiene su `next.config.ts` con `outputFileTracingRoot` en la raíz; la imagen standalone deja el servidor en `apps/<app>/server.js`. Las variables `NEXT_PUBLIC_*` de la web se fijan **al compilar**.
- **Los retornos de Better Auth deben ser absolutos** (`webUrl("/onboarding")`): uno relativo se resolvería contra la API.
- **La instancia de Better Auth vive en `globalThis`** y sobrevive al recargado en caliente: tras cambiar `auth/auth.ts`, **reinicia `npm run dev:api`** o probarás el código viejo.
- **Un error lanzado en un hook `before` de Better Auth** se lanza (no se devuelve) en las llamadas internas `auth().api.*`, aunque pidas `asResponse`; por HTTP sí llega como respuesta. En pruebas, captúralo con `isAPIError`.
- **CSP con nonce exige HTML por petición**: el layout raíz llama a `connection()`. No vuelvas a precompilar páginas o los scripts perderán el nonce.
- **Tipos globales de Next (`LayoutProps`, `PageProps`)** solo existen después de `next build`/`next typegen`; en CI el typecheck va antes, así que tipa las props a mano.
- **Docker construye la ÚLTIMA etapa** por defecto: la de la app debe ir al final del Dockerfile.
- **`env()` se guarda en caché**: para probar otra configuración usa `vi.stubEnv` + `resetEnvCache()`.
- **Windows puede bloquear `dbmate.exe`** (Control de aplicaciones). No lo desactives: aplica las migraciones locales con `bash scripts/migrar-docker.sh <contenedor> <bd> apps/api/db/migrations` (psql dentro del contenedor, sección `migrate:up` en una transacción y la versión en `schema_migrations`) y ejecuta las pruebas con `npx vitest run`.
- **Tipografías del usuario**: el catálogo vive en `core/fonts.ts` (API), `is_font()` (BD) y `lib/fonts.ts` (web); si añades una, van las tres. next/font exige las opciones **literales** (sin `...spread`) y las clases `.font-u-*` van **fuera de las capas** de CSS para ganar a `font-display`.
- **`ON DELETE SET NULL` dispara los triggers `BEFORE UPDATE`** de la tabla que referencia: si ese trigger exige el valor, bloquea el borrado del padre. Deja pasar ese caso (`OLD` con valor, `NEW` sin él).
- **Valores nuevos de un enum en la misma migración**: no se pueden usar como literal en esa transacción (ni en un índice parcial). En un CHECK usa `kind::text IN (...)`.
- **Borrados masivos (purgas del worker)**: por tandas con `inBatches` (`core/batch.ts`), nunca un `DELETE` de todo lo caducado: con volumen choca con `statement_timeout` y falla siempre.
- **Triggers de contadores y cascadas**: al borrar en cascada, el padre de la fila de contadores puede haber desaparecido ya en la misma sentencia; un `UPDATE` sobre ella rompe la FK. Pon `AND EXISTS (SELECT 1 FROM <padre> ...)` en el descuento.
- **Claves foráneas nuevas llevan índice** en la columna que referencia (o una justificación en `tests/modules/indices.test.ts`, que falla si no).
- **Movimiento**: usa los tokens de `globals.css` (`--ease-out`, `--ease-in`, `--dur-*`) y anima solo `transform` y `opacity`; nada de `transition-all`. Lo que entra con `animation` lleva `backwards` (no `both`) para no pisar el hover. Todo se apaga con `prefers-reduced-motion`. La transición entre pantallas está en `app-shell.tsx` (`<ViewTransition key={pathname}>`): no la pongas por consulta (la búsqueda cambia la URL al escribir).
- **APIs del navegador recientes** (`AbortSignal.any`, `AbortSignal.timeout`…): no existen en iOS anteriores a 17.4 y romperían la app; haz el equivalente a mano como `withTimeout` en `lib/api.ts`.
- **Fechas en listas**: nunca `toLocaleString(locale, opciones)` por elemento (crea un `Intl.DateTimeFormat` en cada llamada, ~5 ms en un móvil lento); usa los de `lib/time.ts`, que se guardan.
- **Navegar siempre espera al servidor**: con la CSP por nonce todas las pantallas son dinámicas y Next no tiene App Shell que pintar. Ni `<Link prefetch>` completo ni `loading.tsx` lo evitan (probado en la v3.14.2). La señal inmediata la dan `useLinkStatus` en los botones de navegación y `NavProgress`; no los quites.
- **Lienzos que dependen del tamaño** (Explorar): no pintes imágenes con un tamaño supuesto; mide en `useLayoutEffect` y pinta después, o el `srcset` pedirá dos tamaños.
- **Better Auth 1.7** ya impide unir Google a una cuenta sin verificar (`requireLocalEmailVerified`); la limpieza de esa cuenta se hace en `mapProfileToUser` de Google (`auth/auth.ts`).

## Pruebas

- Viven en `tests/`, usan la BD de pruebas (`TEST_DATABASE_URL`) y se ejecutan en serie.
- Usa `resetDb()` de `tests/helpers/db.ts` al inicio de cada archivo y los creadores de
  `tests/helpers/factories.ts` para los datos.
- Las llamadas a Deezer/iTunes se simulan con `vi.stubGlobal("fetch", ...)`; nunca dependas de la red.
- `db/tests/rules_smoke.sql` prueba las reglas SQL directamente (ver README).
- Ayudas: `tests/helpers/posts.ts` (`mockDeezerCatalog`, `publish`), `mailpit.ts` (leer correos), `images.ts` (imágenes de prueba).
- Antes de hacer commit, desde la raíz: `npm run typecheck`, `npm run lint` y `npm test` deben pasar. El CI (`.github/workflows/ci.yml`) repite todo eso más las reglas SQL y los dos builds en cada push.
- La web tiene sus propias pruebas (`apps/web/tests`, sin BD): la CSP.
- `npm run seed:demo -w @sonora/api` llena la BD **local** con 10 personas y 18 publicaciones reales (contraseña: `DEMO_PASSWORD` de `apps/api/.env`).

## Commits

Mensajes en español con prefijo convencional (`feat(modulo):`, `fix:`, `docs:`, `test:`, `chore:`),
un commit por unidad lógica de trabajo, y la documentación actualizada en el mismo commit.
