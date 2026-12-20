# Sonora — Arquitectura del backend

> Versión 0.3 · 16/12/2026 · 21 módulos implementados y probados (359 pruebas de la API, más 25 de estrés). La versión 0.2 (12/12) tenía 91
> Complementa [REQUISITOS.md](REQUISITOS.md), [DISENO_BD.md](DISENO_BD.md) y [STACK.md](STACK.md).
>
> **13/12/2026:** el backend es ahora la app `apps/api` del monorepo; todas las rutas de este documento (`src/...`, `db/...`, `tests/...`) son relativas a `apps/api`. La web es una app aparte que solo usa HTTP. Visión completa y reglas de capas: [ARQUITECTURA.md](ARQUITECTURA.md).

## 1. Capas

```
  Navegador
     │  (páginas, Server Actions, /api/*)
     ▼
┌──────────────────────────┐
│ src/app  (capa de entrada)│  Lee la sesión → construye el Viewer → valida la entrada con Zod
└────────────┬─────────────┘  → llama al módulo → convierte AppError en respuesta HTTP
             ▼
┌──────────────────────────┐
│ src/server/modules/*     │  Lógica de negocio. Un módulo por área (ver §2)
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ src/server/core          │  env, db (Kysely), errores, Viewer, paginación
└────────────┬─────────────┘
             ▼
        PostgreSQL           Reglas de acceso (can_view_*), triggers e integridad

  src/worker  ── usa los mismos módulos ──►  tareas programadas con pg-boss
```

**Reglas de la arquitectura:**
1. **La capa de entrada no tiene lógica.** Solo traduce HTTP ↔ módulo.
2. **Cada módulo expone su API pública en `index.ts`.** Los demás módulos importan solo de ahí, nunca sus archivos internos.
3. **Cada tabla tiene un módulo dueño** que es el único que escribe en ella. Otros módulos pueden leerla, pero los cambios pasan por el módulo dueño.
4. **La privacidad se decide en la BD.** Toda consulta que devuelve posts o perfiles filtra con `can_view_post` / `can_view_profile` o con `is_discoverable`. Ningún módulo reimplementa esas reglas en TypeScript.
5. **El `Viewer` se pasa explícitamente** a cada función. Ningún módulo lee cookies ni cabeceras.
6. **Los errores son `AppError`.** Los mensajes de los triggers llegan al usuario tal cual (ya están en español).

## 2. Módulos

| # | Módulo | Requisitos | Tablas de las que es dueño | Depende de |
|---|--------|-----------|----------------------------|------------|
| 0 | `core` ✅ | — | — | — |
| 1 | `auth` ✅ | M1 | `users` (alta), `user_identities`, `sessions`, `verifications`, `two_factors`, `passkeys` | core, mail |
| 2 | `users` ✅ | M2 | `users` (perfil), `user_favorite_genres`, `username_reservations` | core, media, catalog |
| 3 | `social` ✅ | M3 | `follows`, `audience_groups`, `audience_group_members` | core, users |
| 4 | `catalog` ✅ | M4 (parte) | `genres`, `genre_aliases`, `artists`, `artist_aliases`, `songs`, `provider_tracks`, `song_artists`, `song_genres` | core |
| 5 | `media` ✅ | M2, M4 | `storage_deletions` (la procesa) | core |
| 6 | `posts` ✅ | M4 | `posts`, `post_audience`, `hashtags`, `post_hashtags`, `post_mentions` | core, catalog, media, social |
| 7 | `interactions` ✅ | M7 | `likes`, `saves`, `discoveries` | core, posts, users |
| 8 | `playback` ✅ | M6 | `plays` | core, catalog, posts |
| 9 | `feed` ✅ | M5, M10 | `feed_sessions`, `feed_session_items`, `post_impressions` | core, posts, reco |
| 10 | `reco` ✅ | M10, M11 | `user_genre_affinity`, `user_artist_affinity`, `user_similarity`, `pymk_suggestions`, `pymk_dismissed`, `reco_queue` | core |
| 11 | `search` ✅ | M5 | — (solo lee) | core |
| 12 | `moderation` ✅ | M8, M9 | `reports`, `moderation_log`, `users` (suspensión y roles), `posts` (ocultar) | core, users, posts |
| 13 | `mail` ✅ | M1 | — | core |
| 15 | `privacy` ✅ | LFPDPPP | `consent_records`, `privacy_preferences`, `arco_requests` | core |
| — | `worker` ✅ | — | — (orquesta tareas) | reco, media, catalog, auth, moderation |

### 0. `core` ✅ (hecho)
**Hardening (ver SEGURIDAD.md):** `db.ts` convierte todo error de Postgres en `AppError` y fija tiempos máximos; `errors.ts` añade `RATE_LIMITED` y `toHttpError`; `text.ts` (`cleanText`, `safeText`); `rate-limit.ts` (`rateLimit`, `LIMITS`); `log.ts` (`securityLog`); `env.ts` (`checkProductionEnv`); `pagination.ts` valida cursores (`UUID_RE`).

La base que usan todos: configuración validada (`env`), cliente de BD con tipos generados (`db`, `withTx`), errores (`AppError`, `fromDbError`), identidad de quien pide (`Viewer`, `requireViewer`, `requireStaff`) y paginación por cursor.

### 1. `auth` ✅: cuentas y sesiones
**API (`index.ts`):** `auth()` (instancia de Better Auth), `getViewer(headers)`, `purgeUnverifiedUser`, `purgeStaleUnverifiedUsers`, `purgeExpiredAuthData`, `sendWelcomeIfNeeded`, `revokeUserSessions`. Rutas HTTP en `src/app/api/auth/[...all]/route.ts`.

**v1.3:** passkeys (plugin `@better-auth/passkey`, tabla `passkeys`), bloqueo por cuenta tras 10 contraseñas fallidas (`lockout.ts`) y rechazo de contraseñas filtradas (`breach.ts`, Have I Been Pwned por rangos, falla abierto). Los dos últimos van en los hooks `before`/`after` de Better Auth. Ver SEGURIDAD.md §11.

**MFA (v1.2):** plugin `twoFactor` (TOTP + 10 códigos de respaldo cifrados, bloqueo de la cuenta tras 10 fallos). `Viewer.mfa` indica si está activo; `requireStaff` y la BD exigen MFA al staff. Ver SEGURIDAD.md §9.

**Detalles de la implementación:**
- Better Auth 1.7 ya impide por defecto unir Google a una cuenta sin verificar (`requireLocalEmailVerified`). Para que el dueño real no quede bloqueado, `mapProfileToUser` de Google borra antes la cuenta sin verificar con ese email.
- Los registros sin verificar caducan a las 24 h (tarea del worker).
- Los ids los genera la BD (`generateId: false` → `uuid_v7()`). Sesiones de 30 días.
- El login con Google solo se activa si `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` están definidos.

**Diseño original:**
- Configura **Better Auth** sobre nuestras tablas (`users`, `user_identities`, `sessions`, `verifications`).
- Registro con email y contraseña con **correo de verificación**, login con **Google**, cierre de sesión y recuperación de contraseña.
- **Defensa contra el secuestro de cuentas:** una cuenta sin verificar nunca se une a un login de Google, y se borra si alguien entra con Google usando ese email.
- Expone `getViewer(headers)`, que convierte la sesión en un `Viewer` para la capa de entrada.
- Tras verificar (o tras el primer login con Google) envía el **correo de bienvenida** con los términos y la privacidad, una sola vez (`welcome_email_sent_at`).
- Al suspender o desactivar una cuenta, invalida sus sesiones.

### 2. `users` ✅: perfil y onboarding
**API:** `getUserCards`, `getProfileByUsername`, `getProfileById`, `getMyAccount`, `isUsernameAvailable`, `changeUsername`, `completeOnboarding`, `acceptTerms`, `updateProfile`, `setPrivacy`, `setAvatar`, `setBanner`, `removeAvatar`, `removeBanner`, `deactivateAccount`, `reactivateAccount`, `purgeDeactivatedAccounts`, `purgeExpiredUsernameReservations`.

**Detalles:** `TERMS_VERSION` (`schemas.ts`) es la versión vigente de las políticas; si cambia, `getMyAccount().mustAcceptTerms` pide aceptarlas de nuevo. Un perfil que no se puede ver completo devuelve solo foto, nombre, @usuario, bio y contadores (sin ubicación, portada, géneros ni canción). Las reglas del @usuario (30 días, reservas) las aplica la BD.

- **Onboarding:** elegir @usuario, al menos 3 géneros y aceptar los términos. Marca `onboarding_completed_at`.
- **Editar perfil:** nombre, bio, ubicación, foto, portada, color de acento y canción que te define.
- **@usuario:** comprobar si está disponible y cambiarlo. El límite de 30 días y las reservas los hace cumplir la BD.
- **Privacidad:** cambiar entre perfil público y privado. La BD acepta solicitudes y recalcula `is_discoverable`.
- **Borrar cuenta** (desactivar) y **recuperarla** dentro de los 30 días.
- Leer un perfil respetando `can_view_profile` (ficha básica o perfil completo).

### 3. `social` ✅: seguidores y grupos
**API:** `follow`, `unfollow`, `removeFollower`, `listFollowRequests`, `acceptFollowRequest`, `rejectFollowRequest`, `listFollowers`, `listFollowing`, `listMyGroups`, `createGroup`, `renameGroup`, `deleteGroup`, `listGroupMembers`, `addGroupMember`, `removeGroupMember`.

**Detalles:** el estado del follow lo decide la BD; `follow` es idempotente. Las listas se paginan por `(accepted_at, id)`. "Amigos cercanos" no se puede borrar ni renombrar.

- Seguir y dejar de seguir; la BD decide si el follow queda aceptado o pendiente.
- Solicitudes: listar las pendientes, aceptar, rechazar y eliminar seguidores.
- Listas de seguidores y seguidos (solo si `can_view_profile`).
- **Grupos de audiencia:** crear, renombrar y borrar grupos; añadir y quitar miembros (la BD exige que sean seguidores). "Amigos cercanos" no se puede borrar.

### 4. `catalog` ✅: música
**API (`index.ts`):** `searchTracks`, `resolveTrack`, `getPlayable`, `checkAvailability`, `getSong`, `getArtist`, `songIdsFor`, `listGenres`, `mergeSongs`, `mergeArtists`.

**Detalles de la implementación:**
- La búsqueda **no guarda nada**: solo `resolveTrack` (al publicar) crea filas.
- La API pública de iTunes **no da ISRC**, así que las versiones de iTunes se emparejan con artistas existentes por nombre normalizado, pero la canción solo se une por ISRC (Deezer).
- La tienda de iTunes es `MX`. Los géneros que ningún alias reconoce se crean como canónicos al vuelo (migración `..._seed_genres.sql` con 30 géneros y sus alias).
- Al unir duplicados, los posts **no** cambian de canción (la BD lo impide); los lectores siguen `merged_into_id` con `songIdsFor`.
- Límite de iTunes: 18 peticiones por minuto por proceso. Caché de búsquedas: 5 minutos.

**Diseño original:**
- Interfaz **`MusicProvider`** con dos implementaciones: `deezer` (principal) e `itunes` (respaldo). Métodos: `search(q)`, `getTrack(id)`, `getPreview(id)`.
- **Resolución canónica:** convierte un resultado del proveedor en `songs` + `provider_tracks`, emparejando por ISRC, y crea o empareja `artists` y `genres` mediante sus alias.
- **Previews:** devuelve una URL válida; si caducó, pide una nueva. Si la versión está `unavailable`, usa otra versión de la misma canción.
- Páginas de canción y de artista (datos del catálogo; los posts los pone `posts`).
- Unir canciones o artistas duplicados (lo usa `moderation`).
- Límite de peticiones a los proveedores (iTunes ≈ 20 por minuto) y caché de búsquedas.

### 5. `media` ✅: imágenes y vídeos
**API:** `processImage`, `uploadImage`, `uploadVideo`, `sniffImageType`, `sniffVideoType`, `mp4DurationSeconds`, `scrubMp4Metadata`, `publicUrl`, `publicUrls`, `processStorageDeletions`, `discardUpload`.

**Detalles:** avatar 400×400, portada 1600×600 (recorte), post y Space hasta 1600 px sin agrandar; todo en WebP, sin metadatos EXIF. Los GIF de posts y del Space quedan como **WebP animado** (máx. 300 fotogramas, 720 px de ancho); en avatar y portada solo el primer fotograma. El bucket es **privado**: en la BD se guarda la ruta y al servirla se firma una URL de 2 h (agrupada por hora para que el navegador la cachee).

- **Imágenes:** tipo real por sus primeros bytes (SVG, HTML o PDF se rechazan antes de llegar a sharp), límite de 25 Mpx contra bombas de descompresión, recodificación a WebP.
- **Vídeos (Space):** MP4, MOV o WebM por sus primeros bytes; hasta 20 MB; en MP4/MOV la duración se lee de la caja `mvhd` (máx. 60 s) y las cajas `udta`/`meta` (ubicación GPS, modelo del teléfono) se vacían sin mover ningún byte. No se recodifican.
- Devuelve la **ruta** (no la URL) que se guarda en la BD. `publicUrl` solo firma rutas con la forma esperada.
- Procesa la cola `storage_deletions` para borrar los archivos huérfanos.

### 6. `posts` ✅: publicaciones
**API:** `createPost`, `uploadPostMedia`, `purgeOrphanPostMedia`, `editPost`, `deletePost`, `restorePost`, `listTrash`, `purgeDeletedPosts`, `setPostHidden`, `moderationDeletePost`, `getVisiblePostRef`, `getPost`, `pageOfVisiblePosts`, `listByAuthor`, `listBySong`, `listByArtist`, `listByHashtag`, `hydratePosts`, `extractHashtags`, `extractMentions`.

**Detalles:** `hydratePosts` convierte ids (ya filtrados por `can_view_post`) en `PostView` con un número fijo de consultas. Un post que no puedes ver responde **404 igual que uno que no existe**, para no revelar posts privados. El contador de guardados y la audiencia del post solo los ve el autor. Las menciones a usuarios inexistentes quedan como texto. Máximo 10 hashtags y 10 menciones por post.

- **Publicar:** canción (vía `catalog`), imagen o GIF opcional (vía `media`), descripción, visibilidad, grupo o lista personalizada y **estilo de la tarjeta**: tema `glass`/`light`/`dark`/`color` (con color `#rrggbb`), composición `stack`/`overlay`/`quote`, texto `normal`/`headline`/`quiet` y un emoji (se comprueba que sea uno solo con `Intl.Segmenter`).
- Extrae **#hashtags** y **@menciones** del texto. Las menciones se guardan por ID y posición.
- **Editar:** el texto, el estilo y la visibilidad (la BD impide cambiar la canción o la foto).
- **Borrar** (papelera de 30 días) y **restaurar**.
- Leer un post y "hidratarlo": canción, artistas, stats, menciones con el @usuario actual y si yo le di like o lo guardé. Siempre filtrado con `can_view_post`.
- Listados por autor (perfil) y por canción o artista.

### 7. `interactions` ✅: me gusta, guardados, reposts y nuevos descubrimientos
**API:** `like`, `unlike`, `save`, `unsave`, `repost`, `unrepost`, `listLikers`, `listMyLikes`, `listMySaves`, `listDiscoveries`, `forgetDiscovery`.

- Dar y quitar me gusta; guardar y quitar de guardados (solo si `can_view_post`).
- **Reposts** (migraciones 0039 y 0040, v3.12): compartir en tu perfil la publicación de otra persona. La BD exige que sea **descubrible** (pública, sin ocultar ni borrar, de una cuenta activa y pública) y **ajena** (`reposts_rules`); una cuenta suspendida no puede (`assert_active_actor`). Contador `post_stats.repost_count` (con la guarda de cascadas) y aviso `repost` a la autora, uno solo aunque se comparta y quite varias veces. Quitar siempre se puede. La pestaña «Reposts» del perfil es `listRepostsByUser` (módulo `posts`): por fecha del repost, solo lo que quien mira puede ver (`can_view_post`) y nada si no puede ver el perfil (`can_view_profile`). `PostView.viewer.canRepost` dice si se puede compartir y `stats.reposts` cuántas veces se compartió. Entra en la exportación ARCO.
- **"Quién dio me gusta"** de un post.
- **Mis me gusta / mis guardados:** los borrados desaparecen; los que ya no puedo ver se devuelven como "no disponible" (decisión 18).
- **Nuevos descubrimientos** (migración 0017): al dar me gusta a un post **de otra persona**, el trigger `likes_record_discovery` guarda su canción en `discoveries`, una sola vez por canción y con el primer origen (post y autor). Se conserva aunque se quite el me gusta o se borre el post (`from_post_id`/`from_user_id` quedan en `NULL`). `listDiscoveries` pagina por `(discovered_at, song_id)` con el índice `discoveries_user_recent` y devuelve la canción, quién la compartió (si su cuenta está activa) y el post solo si `can_view_post`. `forgetDiscovery` la quita de la lista.

### 8. `playback` ✅: reproducción
**API:** `getPlayable`, `recordPlay`, `maintainPlayPartitions`, `MIN_LISTEN_MS`.

- `getPlayable(viewer, postId)`: comprueba `can_view_post` y devuelve la URL de preview vía `catalog`.
- `recordPlay(viewer, postId, listenedMs)`: registra la reproducción si supera el umbral (5 s), una por día UTC. La BD suma el contador.

### 9. `feed` ✅: los tres feeds
**API:** `explore({genre, cursor})`, `following({cursor})`, `forYou({sessionId, cursor})`, `purgeFeedData`. En "Para ti" el cliente debe reenviar `sessionId` y el cursor (la posición) para seguir la misma sesión; sin `sessionId` o con una sesión caducada (30 min) se calcula un ranking nuevo.

- **Explorar:** posts `is_discoverable` por fecha, con filtro por género. Cursor (fecha, id).
- **Siguiendo:** posts de mis seguidos que puedo ver, por fecha.
- **Para ti:** crea una **sesión de feed** con el ranking que calcula `reco` (hasta 500 posts) y la pagina por posición. Registra impresiones y vuelve a comprobar `can_view_post` en cada página.

### 10. `reco` ✅: recomendaciones
**API:** `recomputeUser`, `processRecoQueue`, `rankForYou`, `listSuggestions`, `dismissSuggestion`.

**Algoritmo (todo en SQL, `compute.ts` y `rank.ts`):**
- **Señales** con decaimiento e^(−días/30): género favorito 3, guardado 2.5, me gusta 2, reproducción 1. Cada interacción reparte su peso entre los géneros de la canción.
- **Usuarios parecidos:** similitud coseno sobre las canciones con las que interactuó cada uno (top 50).
- **Para ti:** `(1 + 2·género + 2·artista + 3·parecidos + 1.5·sigo + 0.3·popularidad) × (0.3 + 0.7·e^(−horas/72))`, sobre posts visibles de 30 días que no me gustaron ni vi en 7 días; máximo 3 por autor; si salen menos de 50, relleno con lo popular de 90 días; si aun así no queda nada (ya viste o te gustó todo), vuelve lo más reciente que puedes ver, incluido lo que te gustó, para que el muro no quede vacío.
- **Personas que quizá conozcas:** `3·personas en común + 5·similitud + 0.5·géneros compartidos` (los géneros solo de perfiles públicos); top 30; excluye seguidos, pendientes y descartados.

- **Cálculo (lo ejecuta el worker cada 5 min):** procesa `reco_queue` y recalcula las afinidades por género y artista, los usuarios parecidos y las sugerencias de personas.
- **Ranking de "Para ti":** puntúa los candidatos visibles con afinidad, likes de usuarios parecidos, autores que sigo, popularidad y antigüedad. Si hay poco contenido, completa con lo popular.
- **Personas que quizá conozcas:** lectura de `pymk_suggestions` y descartar sugerencias.
- Es el único módulo que conoce los algoritmos. Si un día se usa Neo4j, solo cambia aquí.

### 11. `search` ✅: búsqueda
**API:** `search(viewer, q, { types?, limit? })` → `{ songs, artists, users, hashtags, posts }`.

**Detalles:** nombres con `ILIKE` + similitud trigram sin tildes (usa los índices GIN); posts con `websearch_to_tsquery('spanish', …)` (admite comillas y `-palabra`). El lematizador de español de Postgres no siempre une singular y plural ("atardeceres" ≠ "atardecer").

- Una búsqueda que devuelve canciones, artistas, usuarios y hashtags (trigram, sin tildes), y posts por texto completo en español.
- Los resultados de posts y perfiles pasan por las reglas de acceso.

### 12. `moderation` ✅: reportes y staff
**API:** `report`, `listReports`, `hidePost`, `unhidePost`, `deletePostAsStaff`, `suspendUser`, `reactivateUser`, `changeRole`, `resolveReport`, `dismissReport`, `mergeSongs`, `mergeArtists`, `listModerationLog`.

**Detalles:** cada acción comprueba `can_moderate_user` y escribe la auditoría en la misma transacción. Al resolver con una acción se puede pasar `reportId` para cerrar el reporte a la vez. Suspender cierra las sesiones del usuario.

- **Reportar** un post o un usuario (spam, contenido ofensivo, suplantación).
- **Panel del staff:** reportes pendientes, ocultar y mostrar posts, borrar posts, suspender y reactivar usuarios, cambiar roles (solo Dev) y unir duplicados del catálogo.
- Cada acción comprueba `can_moderate_user` y escribe en `moderation_log` **en la misma transacción**.

### 14. `space` ✅: Space del perfil y estado
**Dueño de:** `profile_tiles`, `profile_status` (migración 0015), `space_media` (migración 0016).
**API (`index.ts`):** `getSpace(viewer, username)`, `saveSpace(viewer, { tiles })`, `uploadSpaceMedia(viewer, file)`, `setStatus(viewer, { text, track? })`, `clearStatus(viewer)`, `purgeExpiredStatuses()`, `purgeOrphanMedia()`.
- Fichas: `song`, `album`, `artist`, `header` (40 caracteres), `note` (140), `photo` (foto o GIF) y `video`, con pie opcional de 80 caracteres. Cada una con **ancho y alto de 1 a 4 celdas** (`cols`, `rows`), tema `cover`/`glass`/`light`/`dark` y **color** `#rrggbb` opcional. Máximo 24, en orden.
- Archivos: `POST /api/me/space/media` (multipart, campo `file`). El tipo se decide por el contenido: imagen → WebP (GIF → WebP animado), vídeo MP4/MOV/WebM de hasta 60 s y 20 MB, con los metadatos borrados. Hasta 48 por persona; los que ninguna ficha usa se borran a las 24 h (worker). La BD comprueba que el archivo de una ficha es de su dueño y del tipo correcto.
- Guardar **reemplaza** el Space entero en una transacción. Las canciones y artistas nuevos se resuelven contra el proveedor (`catalog.resolveTrack`); los ids recibidos deben existir.
- Privacidad: mismas reglas que el perfil (`can_view_profile`); un perfil privado no enseña su Space a quien no lo sigue.
- Estado: texto de 80 caracteres, canción o los dos (migración 0018: la BD exige uno de ellos); caduca a las 24 h (el worker borra los viejos cada día).
- Rutas: `GET /api/users/:username/space`, `PUT /api/me/space`, `POST /api/me/space/media`, `PUT`/`DELETE /api/me/status`.

### 13. `mail` ✅: correos
**API:** `sendVerificationEmail`, `sendWelcomeEmail`, `sendPasswordResetEmail`. Las plantillas son HTML simple en `templates.ts` (se descartó React Email: para 3 correos no compensaba la dependencia). Las pruebas leen la bandeja de Mailpit.

- Plantillas: verificación, bienvenida (con enlaces a los términos y la privacidad) y recuperación de contraseña.
- Envío: en producción por la API HTTP de Resend (`RESEND_API_KEY`; Railway bloquea el SMTP en su plan); en local, SMTP a Mailpit (`localhost:8025`).

### `worker` ✅: tareas en segundo plano
Proceso aparte (`npm run worker`) con pg-boss (esquema `pgboss` en la misma Postgres). Las tareas están en `src/worker/jobs.ts` como funciones normales; `npm run worker -- --once <tarea>` ejecuta una sola vez. Nombres: `reco-recompute`, `badges-award`, `daily-purge`, `storage-cleanup`, `plays-partitions`, `catalog-availability`, `post-colors`. Antes de arrancar (pre-deploy en Railway) aplica las migraciones, ajusta el rol de mínimo privilegio y asigna el staff. Programa:

| Tarea | Frecuencia | Módulo |
|-------|-----------|--------|
| Recalcular recomendaciones | Cada 5 min | `reco` |
| Insignias que dependen de otras personas (me gusta, seguidores, descubrimientos) | Cada 10 min | `badges` |
| Copia de seguridad de la BD (`db-backup`, `src/worker/backup.ts`): `pg_dump` al almacenamiento privado, 14 días | Diaria 03:30 UTC y al arrancar si hace falta | `media` (`storeBackup`, `listBackups`, `deleteBackup`) |
| Purga de notificaciones de más de 90 días y de estados y archivos del Space caducados | Diaria | `notifications`, `space` |
| Purga de cuentas y posts borrados hace más de 30 días, reservas, sesiones e impresiones vencidas | Diaria | `users`, `posts`, `feed`, `auth` |
| Borrar archivos huérfanos | Cada hora | `media` |
| Particiones de `plays` | Mensual | `playback` |
| Comprobar la disponibilidad de canciones | Diaria | `catalog` |

Las purgas borran **por tandas** (`core/batch.ts`, `inBatches`): sentencias cortas que caben en el tiempo límite de 5 s, reintento ante conflictos pasajeros entre cascadas y `SKIP LOCKED` para que dos ejecuciones se repartan el trabajo. En `daily-purge` cada paso va por su cuenta: si uno falla, los demás siguen y la tarea termina en error para que pg-boss la reintente.

## 3. Estructura de un módulo

```
src/server/modules/posts/
├─ index.ts          # API pública: lo único que importan los demás
├─ service.ts        # casos de uso (publicar, editar, borrar…)
├─ queries.ts        # consultas Kysely del módulo
├─ schemas.ts        # validación Zod de la entrada
└─ types.ts          # tipos que expone el módulo
tests/modules/posts.test.ts   # pruebas contra la BD de pruebas
```

## 4. Orden de construcción

| Paso | Módulos | Resultado visible |
|------|---------|-------------------|
| 1 | `catalog` ✅ | Buscar canciones en Deezer/iTunes y guardarlas sin duplicados |
| 2 | `mail` + `auth` | Registro, verificación, Google y sesiones |
| 3 | `users` + `media` | Onboarding y perfil editable con fotos |
| 4 | `social` ✅ | Seguir, solicitudes y grupos |
| 5 | `posts` + `interactions` | Publicar, editar, borrar, likes y guardados |
| 6 | `playback` + `feed` (Explorar y Siguiendo) | Feeds y reproducción |
| 7 | `reco` + worker + `feed` (Para ti) | Recomendaciones y personas que quizá conozcas |
| 8 | `search` ✅ | Buscador |
| 9 | `moderation` ✅ | Reportes y panel del staff |

`catalog` va primero porque no depende de nadie y permite probar contra los proveedores reales desde el inicio, incluido el spike de sus términos de uso.

## 5. API HTTP (`src/app/api/**`)

Todas las rutas usan `route(acceso, fn)` de `src/server/http/route.ts`, que se encarga de:

- leer la sesión y exigir el nivel de acceso;
- **comprobar el `Origin`** en POST/PATCH/PUT/DELETE (CSRF);
- devolver JSON con `cache-control: no-store`;
- convertir errores con `toHttpError` (`{ error, message }`, más `Retry-After` en 429 y 503);
- dejar pasar los errores internos de Next con `unstable_rethrow`.

Niveles de acceso: `public` (sin sesión), `session` (con sesión, aunque falte el onboarding), `user` (sesión y onboarding completo) y `staff` (admin o dev con MFA).

| Método y ruta | Acceso | Módulo |
|---------------|--------|--------|
| `GET /api/health` | public | estado de la BD |
| `GET /api/genres` | public | catalog |
| `GET` · `PATCH` · `DELETE /api/me` | session · user · user | users (cuenta, perfil, desactivar) |
| `POST /api/me/onboarding` · `POST /api/me/terms` | session | users |
| `POST /api/me/tour` | user | users (recorrido guiado visto; idempotente) |
| `GET` · `PUT /api/me/username` (`?u=`) | session · user | users |
| `PUT /api/me/privacy` | user | users |
| `POST` · `DELETE /api/me/avatar` · `/api/me/banner` (multipart `image`) | user | users + media |
| `GET /api/me/likes` · `/saves` · `/trash` · `/requests` | user | interactions, posts, social |
| `GET /api/me/discoveries` · `DELETE /api/me/discoveries/[songId]` | user | interactions |
| `POST /api/me/requests/[userId]` `{action: accept\|reject}` | user | social |
| `DELETE /api/me/followers/[userId]` | user | social |
| `GET` · `POST /api/me/groups` · `PATCH` · `DELETE /api/me/groups/[groupId]` | user | social |
| `GET` · `POST /api/me/groups/[groupId]/members` · `DELETE …/members/[userId]` | user | social |
| `POST /api/account/reactivate` | sesión de Better Auth | users |
| `GET /api/feed/explore` (`?genre`, `?color=rrggbb`) · `/following` · `/for-you` (`?session`) | user | feed |
| `GET /api/search?q&types` · `GET /api/catalog/search?q` | user | search, catalog |
| `GET /api/catalog/discover` | user | catalog (éxitos de Deezer para rellenar Explorar; caché de 1 h compartida, límite `catalog.chart`, sin preview, con `providerUrl` para la atribución) |
| `GET /api/catalog/discover/[trackId]/preview` | user | catalog (`discoverPreview`: vista previa de un éxito al abrir su ficha; solo para canciones de la lista actual y con id numérico; límite `catalog.preview`; caché de 10 min en la que no se guardan los fallos; `null` en modo `embed`) |
| `POST /api/posts` (multipart: `data` JSON + `image`) | user | posts |
| `GET` · `PATCH` · `DELETE /api/posts/[id]` · `POST …/restore` | user | posts |
| `POST` · `DELETE /api/posts/[id]/like` · `/save` · `/repost` · `GET …/likers` | user | interactions |
| `GET /api/users/[username]/reposts` | user | posts (pestaña «Reposts»; privacidad en la BD) |
| `GET` · `POST /api/posts/[id]/play` | user | playback |
| `GET /api/users/[username]` · `/posts` · `/followers` · `/following` | user | users, posts, social |
| `POST` · `DELETE /api/users/[username]/follow` | user | social |
| `GET /api/songs/[id]` · `/api/artists/[id]` · `/api/hashtags/[tag]` | user | catalog + posts |
| `GET /api/suggestions` · `DELETE /api/suggestions/[userId]` | user | reco |
| `POST /api/reports` | user | moderation |
| `GET /api/staff/reports` · `/api/staff/log` · `POST /api/staff/actions` | staff | moderation |
| `/api/auth/*` | Better Auth | auth (login, registro, MFA) |

Pruebas: `tests/api/api.test.ts`, con sesiones reales, CSRF, multipart y formato de errores.

### 15. `privacy` ✅: consentimiento y derechos ARCO
**API:** `recordConsents`, `getPrivacySettings`, `updatePrivacyPreferences`, `allowsPersonalization`, `exportMyData`, `createArcoRequest`, `listMyArcoRequests`, `listArcoRequests`, `updateArcoRequest`, `arcoDueDate`, `PRIVACY_DOCS_VERSION`.

- **Consentimiento:** `users.completeOnboarding` y `acceptTerms` registran en la misma transacción términos+aviso, mayoría de edad y finalidad secundaria con la IP (cifrada) y el navegador que les pasa la capa HTTP (`requestMeta`).
- **Preferencias:** dar o retirar consentimiento solo registra los cambios reales; bloqueo de fila contra cambios simultáneos.
- **Oposición:** `reco` no calcula nada para quien se opone ni lo usa como «usuario parecido»; `rankForYou` pone a 0 los pesos personales.
- **ARCO:** textos cifrados, plazo calculado en hora de México, máximo 5 abiertas (bloqueo por persona), staff con MFA.
- **Exportación:** todas las tablas personales del usuario en un JSON; las IP y los textos se devuelven descifrados solo a su dueño.
- Rutas: `GET`/`PUT /api/me/consents`, `GET /api/me/export`, `GET`/`POST /api/me/arco`, `GET /api/staff/arco`, `PATCH /api/staff/arco/:id`.

### 16. `comments` ✅: comentarios
**Dueño de:** `comments` (migración 0021). **API:** `listComments`, `addComment`, `deleteComment`.
- Solo comenta y lee quien puede ver el post: lo comprueba la API y, además, un trigger con `can_view_post`. No se comenta en posts borrados u ocultos.
- 1–500 caracteres con `safeText`; límite de 60 por hora. Lo borran su autor, el autor del post o el staff (`can_moderate_user`).
- `post_stats.comment_count` lo mantiene la BD; `PostView.stats.comments` lo muestra.

### 17. `notifications` ✅: notificaciones
**Dueño de:** `notifications` (migración 0021). **API:** `listNotifications`, `unreadCount`, `markAllRead`, `purgeOldNotifications`.
- Las crea la BD con triggers: `follows` (seguidor nuevo, solicitud, solicitud aceptada), `likes`, `saves`, `comments` y `post_mentions` (solo si la persona mencionada puede ver el post). Nunca a uno mismo.
- Deshacer la acción (quitar el me gusta, dejar de seguir, borrar el comentario) borra la notificación; repetirla no duplica (índices únicos parciales).
- No se muestran las de cuentas suspendidas ni las menciones en posts que ya no puedes ver. El worker borra las de más de 90 días.

### Inicio de la vista previa
`posts.preview_start_ms` (migración 0022, 0–25 000): al publicar se elige desde qué segundo del fragmento de 30 s del proveedor empieza a sonar. El reproductor usa un fragmento de medio (`#t=`). En `PLAYER_MODE=embed` no aplica (el iframe es del proveedor).

### 18. `gifs` ✅: buscador de GIPHY
**Sin tablas.** **API:** `searchGifs`, `resolveGif`, `storedGifView`, `gifsEnabled`.
- Busca en GIPHY con `fetchJson` (ahora en `core/http-client.ts`, compartido con el catálogo de música) y devuelve solo GIF con URLs de `media*.giphy.com` y títulos limpios.
- `resolveGif(id)` es la única forma de guardar un GIF: posts (`createPost` con `gifId`), comments (`addComment` con `gifId`, el texto pasa a ser opcional) y profile_tiles (ficha `photo` con `gifId`).

### Vídeos en publicaciones
`createPost(viewer, input, image, video)`: un vídeo de hasta 60 s y 20 MB (`uploadVideo`, como en el Space; se borran los metadatos de ubicación). Foto, vídeo o GIF: como mucho uno. `PostView.videoUrl` es una URL firmada; la web lo reproduce sin sonido y solo mientras se ve (lo que suena es la canción).

**Carrusel (v3.3):** cada foto o vídeo se sube antes con `POST /api/posts/media` (`uploadPostMedia`, límite `post.media` y como mucho 30 subidas sin publicar) y queda en `post_media` sin `post_id`. `createPost` recibe `media: [{type:"upload", id} | {type:"gif", gifId}]` (hasta 10, en orden) y, dentro de la transacción, asigna las subidas propias y libres e inserta los GIF. Los límites (10 en total, 8 fotos o GIF, 2 vídeos) los exige el trigger `post_media_check`. `PostView.media` trae el carrusel con URLs firmadas e `imageUrl` es su primera foto o GIF (portada, OG). Las subidas sin publicar se borran a las 24 h (`purgeOrphanPostMedia`, tarea diaria) y sus archivos pasan a la cola de borrado. Las publicaciones de antes siguen con `image_path`/`video_path`/`gif_*` y `media` vacío.

**Color de las portadas (v3.14):** la tarea `post-colors` (`computePostColors`, cada 5 min, hasta 200 por pasada) calcula el color dominante de la imagen con que se ve cada publicación descubrible (su foto, la primera foto o GIF del carrusel o la portada del álbum a 250 px) con `dominantColor` del módulo `media` y lo guarda en `post_colors` (hex y HSL). Si la imagen falla se apunta sin color y se reintenta pasado un día. `explore` acepta `color` (6 cifras hex, con o sin #; otro valor es un 400, nunca quita el filtro): con un color neutro compara la luminosidad y con uno con color, el tono (±24°) y una luminosidad parecida.

### 19. `metrics` ✅: panel de la cuenta dueña
**Sin tablas.** **API:** `getMetrics`, `listNewMembers`. Solo rol `dev` con MFA (API y BD: `is_staff` + rol). Conteos, altas y publicaciones por día (30 días, hora de CDMX), canciones más compartidas en publicaciones **públicas** y la lista de quién se unió (nombre, @usuario, avatar, fecha, publicaciones). Nunca correos, IP ni contenido privado. Cada consulta: `securityLog("staff_metrics_viewed")`; límite `staff.metrics`.

### 20. `badges` ✅: insignias
**Dueño de:** `user_badges` y `user_badge_art` (migraciones 0025 y 0026). **API:** `badgesFor`, `myBadges`, `awardBadges`, `awardRecentActivity`, `markBadgesSeen`, `setBadgeArt`, `grantedBadgesOf`, `setGrantedBadge`, `badgeLabel`.
- De rol (calculadas): Dev y Moderación. Otorgadas por la cuenta dueña: Socio, Fundador, Artista, Colaborador (el trigger `user_badges_check` exige dev con MFA).
- Ganadas (se guardan para siempre, `source = 'earned'`): Primera canción, Con identidad (foto, portada, color, presentación e himno), Curador (6 fichas), Melómano (25 canciones), Ecléctico (5 géneros), Constante (7 días distintos), Conversador (25 comentarios), Buen oído (10 me gusta en una publicación), Descubridor (5 descubrimientos gracias a ti) y Comunidad (10 seguidores). Los conteos paran en el umbral.
- Cuándo se dan: `awardBadges` tras publicar, comentar, editar el perfil o las fotos y guardar el Space (nunca lanza); las que dependen de otras personas, el worker cada 10 min (`badges-award`). Al guardarse, el trigger `user_badges_notify` crea la notificación `kind: "badge"` (sin actor) y la web muestra «¡Nueva insignia!» hasta `POST /api/me/badges/seen`.
- Chapas: cada insignia se muestra con una chapa del catálogo fijo `CHAPAS` (archivos en `apps/web/public/chapas/`; varias son de terceros y están en revisión, ver `NOTICE` y `LICENCIAS_TERCEROS.md`). `setBadgeArt` solo acepta ids del catálogo y solo para insignias que la persona tiene.
- En un perfil privado que no sigues solo salen las de rol y las otorgadas.

### Equipo de moderación (migración 0029)
`moderation`: `staffTeam`, `inviteModerator`, `removeFromTeam` (solo la cuenta dueña, límite `staff.team`) y `respondStaffInvitation`. Aceptar llama a `accept_staff_invitation` y queda en `moderation_log` como `change_role`; quitar del equipo también. Los permisos son del rol, no de las insignias; la insignia «Moderación» aparece sola con el rol.

### Menciones entre personas que se siguen (migración 0028)
`social.mutualsAmong(userId, ids)` decide a quién se puede mencionar (seguimiento aceptado en los dos sentidos) y `social.listMentionable` alimenta el menú de la web. `posts` (descripción) y `comments` (cuerpo, tabla `comment_mentions`, dueño `comments`) solo enlazan a esas personas; el resto queda como texto. La BD lo vuelve a exigir con `mentions_require_mutuals`.

### 21. `lyrics` ✅: letras sincronizadas (LRCLIB)
**Dueño de:** `song_lyrics` (migración 0027). **API:** `lyricsForSong`, `lyricsForPicker`, `lyricsForPost`, `parseLrc`, `clipLines`.
- `lyricsForPicker` (`GET /api/lyrics`): letra completa con tiempos para elegir la línea de inicio al publicar o editar (límite `catalog.search`).
- `lyricsForPost` (`GET /api/posts/:id/lyrics`): solo las líneas del fragmento de 30 s, con los tiempos ya en la vista previa; exige `can_view_post` y que el post tenga `lyrics_offset_ms`.
- `posts.lyrics_offset_ms` lo escribe el módulo `posts` (`createPost`, `editPost`); `PostView` trae `hasLyrics` y `lyricsOffsetMs`. Detalle del proveedor: [PROVEEDORES.md](PROVEEDORES.md).

### Respuestas a comentarios
`comments.parent_id` (migración 0024), un solo nivel y del mismo post (trigger `comments_reply_check`). El autor del comentario recibe un aviso que la API presenta como `kind: "reply"`; el autor del post, «comentó tu publicación» (nunca dos avisos a la misma persona).

## Sonora v3

- **posts**: `resolvePostId(idOrShort)` acepta uuid o enlace corto; `styleColumns` valida la insignia del sticker con `badges.badgesFor` y guarda su chapa. `hydratePosts` devuelve `shortId`, `style.font` y `style.badge`.
- **comments** (también dueño de `comment_likes`): `likeComment(viewer, commentId, liked)`. Contador y aviso los llevan los triggers; si no puedes ver el post responde «Comentario no encontrado» (no revela nada).
- **space** (también dueño de `profile_backdrop`): `statusPlayable(viewer, username)` (mismas reglas que el Space y solo con el estado vivo) y `setBackdrop(viewer, input)`. `getSpace` devuelve `backdrop`.
- **users**: `nameFont` en el perfil y en `updateProfile`.
- **core/fonts.ts**: catálogo de tipografías (`FONT_IDS`, `fontSchema`).

## Ajustes por el estrés de v3.6

- `processStorageDeletions` reclama su lote borrándolo de la cola con `FOR UPDATE SKIP LOCKED`: con varios workers, cada archivo se procesa una vez; si el almacenamiento falla, vuelve a la cola.
- Descarte de carga (`core/db.ts`): el tope absoluto de consultas en espera es 5 000 (antes 500). Una apertura de post lanza ~8 consultas en paralelo y 400 personas a la vez superaban 500 aunque las consultas fueran de 2 ms; decide el tiempo de espera estimado, cuyo umbral pasa de 1 s a 2 s (la ráfaga de 400 se sirve en < 1 s, pero la estimación rozaba 1 s y descartaba ~40 %; el límite duro sigue siendo 3 s para conseguir conexión).
- **Vídeo (v3.7):** `sniffVideoType` acepta cualquier marca de MP4 (salvo las de imagen HEIF/AVIF) y `mp4DurationSeconds` calcula la duración de los MP4 fragmentados sumando sus fragmentos (`tfdt` + muestras de `trun`, con la duración por defecto de `tfhd`/`trex`); `webmDurationSeconds` toma la mayor entre la declarada y la de sus bloques (Clusters de tamaño desconocido incluidos). El límite sigue siendo 60 s y 20 MB.
- **Proxy de la web y subidas:** todo `/api/*` pasa por `apps/web/src/proxy.ts` y Next guarda el cuerpo solo hasta 10 MB por defecto; `experimental.proxyClientMaxBodySize: "25mb"` en `apps/web/next.config.ts` evita que los vídeos de más de 10 MB lleguen cortados.
- `readForm(req)` (`http/route.ts`): lee el multipart y convierte un cuerpo mal formado en 422. Todas las rutas con archivo lo usan.
- Detalle y cifras: [RENDIMIENTO_Y_ESTRES.md](RENDIMIENTO_Y_ESTRES.md).

