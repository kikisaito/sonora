# Sonora — Especificación de la API HTTP

> Generada a partir de `apps/api/src/app/api/**/route.ts` (14/12/2026; al día el 16/12/2026 con 76 rutas). Los tipos de cada respuesta están en `packages/contracts/src/index.ts` y la API comprueba en compilación que los cumple (`apps/api/src/server/http/contract.ts`).

## Convenciones

| Tema | Regla |
|------|-------|
| Autenticación | Cookie de sesión `HttpOnly`, `Secure` y `SameSite=Lax` emitida por Better Auth (`/api/auth/*`). No se usan tokens en `localStorage` |
| CSRF | Toda petición que cambia datos debe traer `Origin` igual a la web; si no, `403` |
| CORS | Solo el origen de la web, con credenciales; nunca `*` |
| Formato | JSON UTF-8, `cache-control: no-store`. Errores: `{ "error": "CODIGO", "message": "texto en español" }` |
| Códigos | `400/422` validación, `401` sin sesión, `403` sin permiso u origen, `404` no existe o no se puede ver (no se distinguen a propósito), `409` conflicto, `411/413` cuerpo, `429` límite (con `Retry-After`), `503` sobrecarga |
| Paginación | Por cursor: `?cursor=…&limit=…` → `{ items, nextCursor }` |
| Niveles de acceso | **No**: pública · **Sesión**: con sesión aunque falte el onboarding · **Sesión + onboarding** · **Staff con MFA**: admin o dev con verificación en dos pasos |

## Endpoints

| Método | Ruta | Requiere autenticación |
|--------|------|------------------------|
| POST | `/api/account/reactivate` | No |
| GET | `/api/artists/:id` | Sesión + onboarding |
| GET | `/api/artists/:id/posts` | Sesión + onboarding |
| GET/POST | `/api/auth/*` | Según la operación |
| GET | `/api/catalog/search` | Sesión + onboarding |
| DELETE | `/api/comments/:id` | Sesión + onboarding |
| GET | `/api/config` | No |
| GET | `/api/feed/explore` | Sesión + onboarding |
| GET | `/api/feed/following` | Sesión + onboarding |
| GET | `/api/feed/for-you` | Sesión + onboarding |
| GET | `/api/genres` | No |
| GET | `/api/hashtags/:tag` | Sesión + onboarding |
| GET | `/api/health` | No |
| DELETE | `/api/me` | Sesión + onboarding |
| GET | `/api/me` | Sesión (cookie) |
| PATCH | `/api/me` | Sesión + onboarding |
| GET | `/api/me/arco` | Sesión + onboarding |
| POST | `/api/me/arco` | Sesión + onboarding |
| DELETE | `/api/me/avatar` | Sesión + onboarding |
| POST | `/api/me/avatar` | Sesión + onboarding |
| DELETE | `/api/me/banner` | Sesión + onboarding |
| POST | `/api/me/banner` | Sesión + onboarding |
| GET | `/api/me/consents` | Sesión + onboarding |
| PUT | `/api/me/consents` | Sesión + onboarding |
| GET | `/api/me/discoveries` | Sesión + onboarding |
| DELETE | `/api/me/discoveries/:songId` | Sesión + onboarding |
| GET | `/api/me/export` | Sesión + onboarding |
| DELETE | `/api/me/followers/:userId` | Sesión + onboarding |
| GET | `/api/me/groups` | Sesión + onboarding |
| POST | `/api/me/groups` | Sesión + onboarding |
| DELETE | `/api/me/groups/:groupId` | Sesión + onboarding |
| PATCH | `/api/me/groups/:groupId` | Sesión + onboarding |
| GET | `/api/me/groups/:groupId/members` | Sesión + onboarding |
| POST | `/api/me/groups/:groupId/members` | Sesión + onboarding |
| DELETE | `/api/me/groups/:groupId/members/:userId` | Sesión + onboarding |
| GET | `/api/me/likes` | Sesión + onboarding |
| GET | `/api/me/notifications` | Sesión + onboarding |
| POST | `/api/me/notifications/read` | Sesión + onboarding |
| GET | `/api/me/notifications/unread` | Sesión + onboarding |
| POST | `/api/me/onboarding` | Sesión (cookie) |
| PUT | `/api/me/privacy` | Sesión + onboarding |
| GET | `/api/me/requests` | Sesión + onboarding |
| POST | `/api/me/requests/:userId` | Sesión + onboarding |
| GET | `/api/me/saves` | Sesión + onboarding |
| PUT | `/api/me/space` | Sesión + onboarding |
| POST | `/api/me/space/media` | Sesión + onboarding |
| DELETE | `/api/me/status` | Sesión + onboarding |
| PUT | `/api/me/status` | Sesión + onboarding |
| POST | `/api/me/terms` | Sesión (cookie) |
| GET | `/api/me/trash` | Sesión + onboarding |
| GET | `/api/me/username` | Sesión (cookie) |
| PUT | `/api/me/username` | Sesión + onboarding |
| POST | `/api/posts` | Sesión + onboarding |
| POST | `/api/posts/media` | Sesión + onboarding |
| DELETE | `/api/posts/:id` | Sesión + onboarding |
| GET | `/api/posts/:id` | Sesión + onboarding |
| PATCH | `/api/posts/:id` | Sesión + onboarding |
| GET | `/api/posts/:id/comments` | Sesión + onboarding |
| POST | `/api/posts/:id/comments` | Sesión + onboarding |
| DELETE | `/api/posts/:id/like` | Sesión + onboarding |
| POST | `/api/posts/:id/like` | Sesión + onboarding |
| GET | `/api/posts/:id/likers` | Sesión + onboarding |
| GET | `/api/posts/:id/play` | Sesión + onboarding |
| POST | `/api/posts/:id/play` | Sesión + onboarding |
| POST | `/api/posts/:id/restore` | Sesión + onboarding |
| DELETE | `/api/posts/:id/save` | Sesión + onboarding |
| POST | `/api/posts/:id/save` | Sesión + onboarding |
| POST | `/api/reports` | Sesión + onboarding |
| GET | `/api/search` | Sesión + onboarding |
| GET | `/api/session` | No (con sesión, devuelve la cuenta) |
| GET | `/api/songs/:id` | Sesión + onboarding |
| GET | `/api/songs/:id/posts` | Sesión + onboarding |
| POST | `/api/staff/actions` | Staff con MFA |
| GET | `/api/staff/arco` | Staff con MFA |
| PATCH | `/api/staff/arco/:id` | Staff con MFA |
| GET | `/api/staff/log` | Staff con MFA |
| GET | `/api/staff/reports` | Staff con MFA |
| GET | `/api/suggestions` | Sesión + onboarding |
| DELETE | `/api/suggestions/:userId` | Sesión + onboarding |
| GET | `/api/users/:username` | Sesión + onboarding |
| DELETE | `/api/users/:username/follow` | Sesión + onboarding |
| POST | `/api/users/:username/follow` | Sesión + onboarding |
| GET | `/api/users/:username/followers` | Sesión + onboarding |
| GET | `/api/users/:username/following` | Sesión + onboarding |
| GET | `/api/users/:username/posts` | Sesión + onboarding |
| GET | `/api/users/:username/space` | Sesión + onboarding |

## Endpoints de privacidad (LFPDPPP)

| Método y ruta | Qué hace |
|---------------|----------|
| `GET /api/me/consents` | Preferencias (novedades por correo, personalización) e historial de consentimientos |
| `PUT /api/me/consents` | `{ secondaryEmail?, personalization? }`: dar o revocar consentimiento; queda registrado con fecha, IP cifrada y versión |
| `GET /api/me/export` | Derecho de Acceso: descarga JSON de todos mis datos (5 por hora) |
| `GET` · `POST /api/me/arco` | Mis solicitudes ARCO / crear una `{ right, details }` (plazo: 20 días hábiles) |
| `GET /api/staff/arco` · `PATCH /api/staff/arco/:id` | Panel del staff: abiertas por vencimiento; `{ status, response }` |

## Comentarios y notificaciones

| Método y ruta | Qué hace |
|---------------|----------|
| `GET /api/posts/:id/comments` | Comentarios del post, del más antiguo al más nuevo (si puedes ver el post) |
| `POST /api/posts/:id/comments` | `{ body }` (1–500 caracteres): comentar; avisa al autor del post |
| `DELETE /api/comments/:id` | Borrar: quien lo escribió, el autor del post o el staff con MFA |
| `GET /api/me/notifications` | Bandeja: seguidores, solicitudes, me gusta, guardados, comentarios y menciones |
| `GET /api/me/notifications/unread` | `{ unread }` (máximo 99) |
| `POST /api/me/notifications/read` | Marcar todas como leídas |

Al publicar (`POST /api/posts`), `previewStartSec` (0–25) indica desde qué segundo de la vista previa de 30 s empieza a sonar el post.

## Vídeos y GIF

| Método y ruta | Qué hace |
|---------------|----------|
| `GET /api/gifs?q=&offset=` | Buscador de GIPHY (sin `q`, los populares). 24 por página; `next` para pedir más |
| `POST /api/posts` | Además de `image`, acepta un archivo `video` (hasta 20 MB y 60 s) o `gifId` en `data`. Solo uno de los tres |
| `POST /api/posts/:id/comments` | `{ body?, gifId? }`: texto, GIF o los dos |
| `PUT /api/me/space` | Una ficha `photo` puede llevar `gifId` en lugar de `mediaId` |
| `GET /api/config` | Incluye `gifs: true` si hay clave de GIPHY |

## Equipo de moderación

| Método y ruta | Qué hace |
|---------------|----------|
| `GET /api/staff/team` | Equipo (rol y si tiene MFA) e invitaciones; solo la cuenta dueña |
| `POST /api/staff/team` | Invitar a moderar: `{ username }`. Le llega un aviso `staff_invite` |
| `DELETE /api/staff/team?userId=` | Retirar la invitación pendiente o quitar el rol de moderación |
| `POST /api/me/staff-invitation` | Responder a mi invitación: `{ accept }`. Aceptar da el rol `admin` |

## Menciones

| Método y ruta | Qué hace |
|---------------|----------|
| `GET /api/me/mentionable?q=` | Personas que puedo mencionar: las que me siguen y a las que sigo (`{ users: UserCard[] }`, como mucho 8) |

`@usuario` en la descripción de un post o en un comentario solo se enlaza y avisa si las dos personas se siguen mutuamente; si no, queda como texto. `CommentView.mentions` trae las menciones enlazadas; el aviso de un comentario llega como `kind: "comment_mention"`.

## Letras (LRCLIB)

| Método y ruta | Qué hace |
|---------------|----------|
| `GET /api/lyrics?songId=` · `?provider=&trackId=` | Letra completa con tiempos, para elegir con qué línea empieza el fragmento (`{ lyrics: LyricsView \| null }`) |
| `GET /api/posts/:id/lyrics` | Solo las líneas del fragmento de la publicación, con los tiempos en la vista previa |
| `POST /api/posts` · `PATCH /api/posts/:id` | Aceptan `lyricsOffsetMs` (opcional; `null` quita la letra) |

## Respuestas, insignias y panel de la cuenta dueña

| Método y ruta | Qué hace |
|---------------|----------|
| `POST /api/posts/:id/comments` | Con `parentId`, responde a ese comentario (un solo nivel) |
| `GET /api/me/badges` | `MyBadges`: todas las insignias con mi progreso, el catálogo de chapas y las nuevas sin ver (antes comprueba si gané alguna) |
| `POST /api/me/badges/seen` | Marca como vistas las nuevas (cierra «¡Nueva insignia!») |
| `PUT /api/me/badges/art` | Elige la chapa de una insignia que tengo: `{ badge, art }`, solo del catálogo |
| `GET /api/staff/metrics` | Métricas (solo rol dev con MFA) |
| `GET /api/staff/members` | Quién se ha unido: nombre, @usuario y fecha (solo rol dev con MFA) |
| `GET /api/staff/badges?username=` · `POST /api/staff/badges` | Ver, dar o quitar insignias especiales (`{ username, badge, granted }`) |

`Profile.badges` trae las insignias visibles del perfil.

## Sonora v3 (migración 0030)

| Método y ruta | Para qué |
|---|---|
| `GET /api/posts/:id` | Acepta el uuid **o el enlace corto** (`shortId`, 10 caracteres). La web enlaza siempre `/p/<shortId>` |
| `POST` / `DELETE /api/comments/:id/like` | Dar o quitar la «nota» (me gusta) a un comentario. Devuelve `{ likes, likedByMe }`. Idempotente. Límite `interaction` |
| `GET /api/public/card/:username` y `/avatar` | Sin sesión: nombre, @usuario y foto en PNG de un perfil **público** (404 si es privado), para la vista previa de los enlaces `/@usuario` (`opengraph-image` de la web). Límite por IP |
| `GET /api/users/:username/avatar` | La foto de perfil en WebP servida por Sonora (204 si no hay), para dibujar la tarjeta de «Compartir perfil» |
| `GET /api/users/:username/status-song` | La canción del estado de alguien: `{ playable: StatusPlayable \| null }`. En modo embed solo `embedUrl` |
| `PUT /api/me/backdrop` | Fondo del perfil (`BackdropInput`): `gradient` (2–3 colores y ángulo), `media` (archivo de `/api/me/space/media`), `gif` o `none` para quitarlo. Límite `profile` |

Campos nuevos: `PostView.shortId`; `PostStyle.font` y `PostStyle.badge` (al publicar se manda el id de una insignia propia; se rechaza una que no tengas o junto a un emoji); `Profile.nameFont` (se cambia con `PATCH /api/me`); `SpaceTile.font`; `ProfileSpace.backdrop`; `CommentView.likes` y `likedByMe`; aviso `comment_like`. Las tipografías válidas: `sonora`, `revista`, `poster`, `clasica`, `manuscrita`, `maquina`, `redonda`, `artistica`.

La web sirve los perfiles en `/@usuario` (reescritura a `/u/usuario` en `next.config.ts`).

## Carrusel y «Solo yo» (v3.3 a v3.5)

| Ruta | Qué cambia |
|---|---|
| `POST /api/posts/media` | Multipart con un `file` (foto de hasta 10 MB o vídeo de hasta 20 MB y 60 s). Devuelve `{ id, kind, url, width, height }`. Lo que no se publica en 24 h se borra |
| `POST /api/posts` | `data.media`: lista en orden de `{ type: "upload", id }` y `{ type: "gif", gifId }`; de 1 a 10, como máximo 8 fotos o GIF y 2 vídeos. `PostView.media` trae el carrusel y `imageUrl` es su primera foto o GIF |
| `POST /api/posts` · `PATCH /api/posts/:id` | `visibility: "private"` («Solo yo»): solo la ve quien la publicó |

