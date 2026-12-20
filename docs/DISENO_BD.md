# Sonora — Diseño de la base de datos

> Versión 0.2 · 12/12/2026 · PostgreSQL 16+
> Complementa [REQUISITOS.md](REQUISITOS.md). El diseño no depende del stack: las tablas de sesiones de la librería de login se añadirán cuando elijamos el stack, y se enlazan con `users.id`.
> La v0.2 corrige los 18 hallazgos de la prueba de estrés lógica (ver §10).

## 1. Decisiones de diseño

| # | Tema | Decisión | Consecuencia en la BD |
|---|------|----------|-----------------------|
| 1 | Canción | Es una entidad compartida y **canónica**: la misma grabación en Deezer y en iTunes es una sola canción | `songs` (canónica, agrupada por ISRC) + `provider_tracks` (versión de cada proveedor) |
| 2 | Canciones por post | Una | `posts.song_id NOT NULL` |
| 3 | Editar post | Solo texto y visibilidad | Un trigger impide cambiar `song_id`, `track_id` e `image_path` |
| 4 | Borrado | Lógico, con 30 días para recuperar | `deleted_at` + tarea diaria que purga |
| 5 | Interacciones | Me gusta, guardar (privado), compartir enlace, reproducciones | `likes`, `saves`, `plays`. Compartir es solo una URL |
| 6 | Artistas | Entidad canónica con página propia; una canción puede tener varios | `artists` + `artist_aliases` (por proveedor) + `song_artists` |
| 7 | Géneros | Los da el proveedor, todos los que dé | `genres` + `genre_aliases` + `song_genres` |
| 8 | Contadores | Públicos: me gusta, reproducciones, seguidores, seguidos | Tablas aparte `post_stats` y `user_stats`; los de canción, artista y hashtag solo cuentan posts descubribles |
| 9 | Listas de likes y seguidores | Visibles si puedo ver el perfil | Las consultas usan `can_view_profile` |
| 10 | @usuario | Se puede cambiar cada 30 días; el antiguo queda reservado 30 días | `username_changed_at` + `username_reservations` |
| 11 | Reproducción | Una por usuario, post y **día UTC**, tras escuchar unos segundos | PK `(user_id, post_id, played_on)` |
| 12 | Feeds | Para ti (inicio), Siguiendo y Explorar | Para ti usa un ranking fijo por sesión de feed |
| 13 | Frescura de Para ti | Se recalcula en minutos | Tablas precalculadas + cola |
| 14 | Sugerencias | Los perfiles privados aparecen (solo foto y nombre) | `pymk_suggestions` |
| 15 | Búsqueda | Canciones, artistas, usuarios, hashtags y texto | `pg_trgm` + búsqueda de texto en español |
| 16 | Arranque | Al registrarse se eligen al menos 3 géneros | `user_favorite_genres` |
| 17 | Auditoría | Se registra cada acción de moderación y **sobrevive al borrado de cuentas** | `moderation_log` con copia del @usuario y FKs `SET NULL` |
| 18 | Acceso perdido | Si se restringe la visibilidad o se oculta por moderación: "no disponible". Si el autor lo **borra**: desaparece | Las listas filtran `deleted_at`; `can_view_post` decide el resto |
| 19 | Historial | Detalle 90 días, después solo totales | `plays` particionada por mes |
| 20 | Cuenta borrada | Se borran sus likes, guardados, follows y reproducciones. **El total histórico de reproducciones no se resta** | CASCADE + triggers solo de likes y follows |
| 21 | Hashtags y menciones | Se escriben en el texto; las menciones se enlazan **por ID** | `post_mentions` con la posición en el texto |
| 22 | Reportes | Spam, contenido ofensivo, suplantación | Enum `report_reason` |
| 23 | "Todos excepto…" | Perfil público: **cualquiera** excepto la lista. Perfil privado: mis seguidores excepto la lista | Regla en `can_view_post` |
| 24 | Jerarquía | **Dev > Admin > Usuario** (ver §5.3) ✅ confirmado | Función `can_moderate_user` |
| 25 | Acceso del staff | Ve el contenido no público **solo si fue reportado** ✅ confirmado | Regla en `can_view_post` |
| 26 | Registro | La cuenta solo se crea **tras verificar** el email. Google y email se pueden unir solo si los dos están verificados | `pending_signups` + `user_identities` |

## 2. Diagrama entidad-relación

```mermaid
erDiagram
  users ||--o{ user_identities : "entra con"
  users ||--|| user_stats : ""
  users ||--o{ posts : publica
  users ||--o{ follows : "sigue / es seguido"
  users ||--o{ audience_groups : crea
  audience_groups ||--o{ audience_group_members : contiene
  users ||--o{ user_favorite_genres : elige
  songs ||--o{ provider_tracks : "versiones"
  songs ||--o{ posts : "se comparte en"
  provider_tracks |o--o{ posts : "versión usada"
  songs ||--o{ song_artists : ""
  artists ||--o{ song_artists : ""
  artists ||--o{ artist_aliases : ""
  songs ||--o{ song_genres : ""
  genres ||--o{ song_genres : ""
  genres ||--o{ genre_aliases : ""
  posts ||--|| post_stats : ""
  posts ||--o{ post_audience : "lista personalizada"
  audience_groups |o--o{ posts : "visibilidad grupo"
  posts ||--o{ post_hashtags : ""
  hashtags ||--o{ post_hashtags : ""
  posts ||--o{ post_mentions : ""
  users ||--o{ likes : da
  users ||--o{ saves : guarda
  users ||--o{ plays : escucha
  users ||--o{ post_impressions : "ha visto"
  users ||--o{ feed_sessions : ""
  feed_sessions ||--o{ feed_session_items : ""
  users |o--o{ reports : reporta
  users |o--o{ moderation_log : "actor"
```

## 3. Tipos enumerados

```sql
CREATE TYPE user_role         AS ENUM ('user', 'admin', 'dev');
CREATE TYPE account_status    AS ENUM ('active', 'suspended', 'deactivated');
CREATE TYPE identity_provider AS ENUM ('email', 'google');
CREATE TYPE follow_status     AS ENUM ('pending', 'accepted');
CREATE TYPE post_visibility   AS ENUM ('public', 'followers', 'group', 'custom');
CREATE TYPE audience_mode     AS ENUM ('include', 'exclude');
CREATE TYPE music_provider    AS ENUM ('deezer', 'itunes');
CREATE TYPE track_availability AS ENUM ('available', 'unavailable');
CREATE TYPE report_reason     AS ENUM ('spam', 'offensive', 'impersonation');
CREATE TYPE report_status     AS ENUM ('pending', 'resolved', 'dismissed');
CREATE TYPE moderation_action AS ENUM ('hide_post', 'unhide_post', 'delete_post',
  'suspend_user', 'reactivate_user', 'resolve_report', 'dismiss_report',
  'change_role', 'merge_songs', 'merge_artists');
```

Extensiones: `citext`, `pg_trgm` y `unaccent`.

## 4. Tablas

Convenciones: las claves primarias son `uuid` v7 (ordenables por tiempo) salvo en catálogos pequeños; las fechas son `timestamptz` y se guardan en UTC; los nombres van en inglés y en `snake_case`.

### 4.1 Cuentas, identidades y perfil

> **Cambio al implementar (migración `..._users_auth.sql`):** se adoptó la opción 1 de [STACK.md](STACK.md) §3. No existe `pending_signups`: Better Auth crea el usuario al registrarse con `users.email_verified = false`, y la defensa contra el secuestro de cuentas la aplica el módulo `auth` (una cuenta sin verificar nunca se une a un login de Google y se borra si alguien entra con Google con ese email). `user_identities` sigue el modelo `account` de Better Auth (`provider_id`, `account_id`, `password_hash`, tokens) y se añadieron `sessions` y `verifications`. Lo descrito abajo para `pending_signups` queda como referencia histórica.

**`pending_signups`**: registros con email y contraseña que **aún no verificaron** el correo. No son usuarios, así que no pueden reservar un email ni unirse a otra cuenta *(hallazgo 2)*.
`id uuid PK, email citext, password_hash text, token_hash text UNIQUE, expires_at timestamptz (24 h), created_at`
- Al verificar: se crea `users` + `user_identities('email')` y se borra la fila.
- Si alguien entra con Google con ese mismo email, las filas pendientes de ese email se **borran**.
- Una tarea borra las filas vencidas.

**`user_identities`**: las formas de entrar de cada usuario.
`id uuid PK, user_id FK → users ON DELETE CASCADE, provider identity_provider, provider_subject text, email citext, verified_at timestamptz NOT NULL, created_at`
- UNIQUE `(provider, provider_subject)`. Para `email`, `provider_subject` es el propio email; para `google`, es el `sub` de Google.
- Unir Google con una cuenta de email existente solo ocurre si el email ya está verificado en ambos lados.

**`users`**
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | |
| `email` | citext UNIQUE NOT NULL | Siempre verificado (nunca se crea un usuario sin verificar) |
| `username` | citext UNIQUE | `NULL` hasta el onboarding. CHECK `^[a-z0-9_.]{3,30}$` |
| `username_changed_at` | timestamptz | |
| `display_name` | text NOT NULL | ≤ 50 |
| `bio`, `location` | text | ≤ 300, ≤ 60 |
| `avatar_path`, `banner_path` | text | Ruta en el almacenamiento |
| `accent_color` | char(7) | CHECK `^#[0-9a-f]{6}$` |
| `anthem_song_id` | uuid FK → songs ON DELETE SET NULL | |
| `is_private` | boolean NOT NULL DEFAULT false | |
| `tour_seen_at` | timestamptz | Cuándo vio el recorrido guiado; NULL = pendiente (solo cuenta tras terminar el registro) |
| `role` | user_role NOT NULL DEFAULT 'user' | |
| `status` | account_status NOT NULL DEFAULT 'active' | **Única fuente** del estado de la cuenta *(hallazgo 6)* |
| `deactivated_at` | timestamptz | CHECK `(status = 'deactivated') = (deactivated_at IS NOT NULL)` |
| `suspended_at`, `suspended_by` | timestamptz, uuid FK → users ON DELETE SET NULL | CHECK `(status = 'suspended') = (suspended_at IS NOT NULL)` |
| `onboarding_completed_at` | timestamptz | |
| `terms_version`, `terms_accepted_at` | text, timestamptz | |
| `welcome_email_sent_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | |

- "Borrar cuenta" significa `status = 'deactivated'`: el usuario desaparece de inmediato y puede volver a entrar durante 30 días para recuperarla. Pasado ese plazo se purga.
- Al suspender o desactivar una cuenta se invalidan sus sesiones.

**`user_stats`** *(hallazgo 13)*: contadores fuera de `users`, para que las actualizaciones frecuentes no bloqueen ni engorden la fila del perfil.
`user_id PK FK → users ON DELETE CASCADE, follower_count, following_count, post_count int`

**`username_reservations`**: `username citext PK, user_id FK → users ON DELETE CASCADE, reserved_until timestamptz`

**`user_favorite_genres`**: `PK (user_id, genre_id)`

### 4.2 Catálogo musical *(hallazgos 7, 8, 11 y 12)*

**`genres`**: `id smallint PK, name text, slug text UNIQUE`
**`genre_aliases`**: `PK (provider, provider_key), genre_id FK → genres`

**`artists`** (canónico)
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | |
| `name` | text NOT NULL | Índice trigram |
| `normalized_name` | text | En minúsculas, sin tildes ni signos; sirve para emparejar |
| `image_url` | text | |
| `public_post_count` | int DEFAULT 0 | Solo posts descubribles |
| `merged_into_id` | uuid FK → artists | Si el staff une dos duplicados, el viejo apunta al nuevo |

**`artist_aliases`**: el ID del artista en cada proveedor.
`PK (provider, provider_artist_id), artist_id FK → artists`
- Emparejamiento automático: si comparten canciones con el mismo ISRC, o si `normalized_name` es idéntico y no hay otro candidato.
- Si hay duda se crea un artista nuevo, y el staff puede unirlos después (`merge_artists`).

**`songs`** (canónica: una grabación)
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | |
| `isrc` | text UNIQUE | Puede ser `NULL` si el proveedor no lo da |
| `title` | text NOT NULL | Índice trigram |
| `album_title`, `cover_url` | text | De la mejor versión disponible |
| `duration_ms` | int | |
| `public_post_count` | int DEFAULT 0 | "N personas compartieron esta canción": solo posts descubribles |
| `merged_into_id` | uuid FK → songs | |

**`provider_tracks`**: la versión concreta de la canción en cada proveedor.
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | |
| `song_id` | uuid FK → songs NOT NULL | |
| `provider`, `provider_track_id` | music_provider, text | UNIQUE juntos |
| `isrc` | text | Índice |
| `provider_url` | text | Atribución |
| `preview_url`, `preview_expires_at` | text, timestamptz | Caché |
| `availability` | track_availability DEFAULT 'available' | |
| `checked_at` | timestamptz | Última comprobación |

- Al elegir una canción para publicar: se busca `provider_tracks` por `(provider, id)`. Si no existe, se busca `songs` por ISRC. Si tampoco existe, se crea la canción.
- Al reproducir: se usa la versión del post. Si está `unavailable`, se usa otra versión disponible de la misma canción. Si no queda ninguna, el post muestra "Audio no disponible".
- Una tarea revisa periódicamente las versiones con `checked_at` antiguo.

**`song_artists`**: `PK (song_id, artist_id), position smallint, is_main boolean`
**`song_genres`**: `PK (song_id, genre_id)`

### 4.3 Publicaciones

**`posts`**
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | |
| `author_id` | uuid FK → users ON DELETE CASCADE | |
| `song_id` | uuid FK → songs NOT NULL | No se puede cambiar |
| `track_id` | uuid FK → provider_tracks | Versión elegida al publicar. No se puede cambiar |
| `image_path` | text | No se puede cambiar. `NULL` → portada de la canción |
| `description` | text | ≤ 280. Columna generada `description_tsv` |
| `visibility` | post_visibility NOT NULL DEFAULT 'public' | |
| `audience_group_id` | uuid FK → audience_groups ON DELETE SET NULL | CHECK: obligatorio solo con `group` |
| `audience_mode` | audience_mode | CHECK: obligatorio solo con `custom` |
| `is_discoverable` | boolean NOT NULL | Derivada (triggers): post público + autor público y activo + post no oculto ni borrado |
| `hidden_at`, `hidden_by` | timestamptz, uuid FK → users ON DELETE SET NULL | *(hallazgo 1)* |
| `created_at`, `edited_at`, `deleted_at` | timestamptz | |

Si se borra el grupo de un post con visibilidad `group`, el `audience_group_id` queda en `NULL` y `can_view_post` trata el post como **visible solo para el autor**: nunca se abre por accidente.

**`post_stats`** *(hallazgo 13)*: `post_id PK FK → posts ON DELETE CASCADE, like_count, save_count, play_count int`
- `play_count` es el total histórico: **solo suma, nunca resta** *(hallazgo 10)*.
- `like_count` y `save_count` sí bajan cuando se borra un like o un guardado, incluso en cascada.

**`post_audience`**: la lista de personas para `custom`.
`PK (post_id, user_id)`
- Trigger *(hallazgo 4)*: si el autor es **privado**, cada persona de la lista debe ser su seguidora `accepted`.
- Si el autor pasa de público a privado, las personas de la lista que no lo siguen se **eliminan** de las listas `include` (en `exclude` no hace falta, porque ya quedan fuera).

**`hashtags`**: `id bigint PK, tag citext UNIQUE, public_post_count int` *(hallazgo 12)*
**`post_hashtags`**: `PK (post_id, hashtag_id)`

**`post_mentions`** *(hallazgo 5)*: `PK (post_id, start_offset), mentioned_user_id FK → users ON DELETE CASCADE, length smallint`
- Al mostrar el post, el fragmento `@...` de esa posición se sustituye por el **@usuario actual** de `mentioned_user_id`, con un enlace por ID.
- Si la persona mencionada se borra, la mención queda como texto plano y sin enlace.

### 4.4 Grafo social y audiencias

**`follows`**: `PK (follower_id, followee_id), status follow_status, created_at, accepted_at`. CHECK `follower_id <> followee_id`.
Triggers:
- Mantienen `user_stats` (solo cuentan los `accepted`).
- Al borrar un follow: sacan al seguidor de los grupos del seguido y, si el seguido es privado, de sus listas `include`.
- Al pasar un perfil de privado a público: aceptan las solicitudes pendientes.

**`audience_groups`**: `id uuid PK, owner_id FK → users ON DELETE CASCADE, name text, is_close_friends boolean, created_at`
- UNIQUE `(owner_id, name)` e índice único parcial `(owner_id) WHERE is_close_friends`.
- "Amigos cercanos" se crea con un trigger al crear el usuario y no se puede borrar.

**`audience_group_members`**: `PK (group_id, member_id), added_at`. Un trigger exige que el miembro sea un seguidor `accepted` del dueño.

### 4.5 Interacciones

**`likes`**, **`saves`**: `PK (user_id, post_id), created_at`

**`reposts`** (v3.12): `PK (user_id, post_id), created_at`. Índices `(user_id, created_at DESC, post_id DESC)` para la pestaña del perfil y `(post_id)` para las cascadas. Trigger `reposts_rules`: solo posts `is_discoverable` y de otra persona; `assert_active_actor`; contador `post_stats.repost_count`; aviso `repost` (único por persona y post, `notifications_once_repost`).

**`discoveries`** (migración 0017): "Nuevos descubrimientos", las canciones que me gustaron en posts de otras personas.
`PK (user_id, song_id), from_post_id FK → posts ON DELETE SET NULL, from_user_id FK → users ON DELETE SET NULL, discovered_at`
- La llena el trigger `likes_record_discovery` (AFTER INSERT en `likes`) si el autor no es quien da me gusta; `ON CONFLICT DO NOTHING` deja una fila por canción con el primer origen.
- No depende del post: quitar el me gusta o borrar el post no la borra. Borrar la cuenta sí (CASCADE).
- Índices: `discoveries_user_recent (user_id, discovered_at DESC, song_id DESC)` para la lista con cursor, y `from_post_id` / `from_user_id` (parciales) para que los `SET NULL` al purgar posts o cuentas no recorran la tabla.
- `assert_active_actor`: una cuenta suspendida no acumula descubrimientos.

**`plays`**: particionada por mes según `played_on`.
`user_id, post_id, played_on date, first_played_at timestamptz, listened_ms int`. PK `(user_id, post_id, played_on)`
- `played_on` = fecha **UTC** de `first_played_at` *(hallazgo 14)*.
- Se inserta con `ON CONFLICT DO NOTHING`; si la fila se inserta, se suma 1 a `post_stats.play_count`.
- Las particiones de más de 90 días se eliminan.

**`post_impressions`** *(hallazgo 9)*: qué posts se le mostraron a cada usuario en Para ti.
`PK (user_id, post_id), last_seen_at`. Retención de 30 días; sirve para no repetir posts.

### 4.6 Sesiones de feed "Para ti" *(hallazgo 9)*

**`feed_sessions`**: `id uuid PK, user_id FK → users ON DELETE CASCADE, created_at, expires_at`
**`feed_session_items`**: `PK (session_id, position), post_id`

- Al abrir "Para ti" se calcula un ranking de hasta 500 posts y se guarda. El scroll pagina por `position`, así que no hay posts repetidos ni saltados.
- La sesión caduca a los 30 minutos o al refrescar el feed.
- Al servir cada página se vuelve a comprobar `can_view_post`, por si algo cambió durante la sesión.
- Una tarea borra las sesiones vencidas.

### 4.7 Moderación *(hallazgo 1)*

**`reports`**
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | |
| `reporter_id` | uuid FK → users ON DELETE SET NULL | |
| `target_post_id` | uuid FK → posts ON DELETE SET NULL | |
| `target_user_id` | uuid FK → users ON DELETE SET NULL | CHECK: al crearse, exactamente uno de los dos |
| `reason` | report_reason | |
| `status` | report_status DEFAULT 'pending' | |
| `resolved_by` | uuid FK → users ON DELETE SET NULL | |
| `resolved_at`, `created_at` | timestamptz | |

**`moderation_log`**: auditoría que solo admite inserciones.
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | bigint PK | |
| `actor_id` | uuid FK → users ON DELETE SET NULL | |
| `actor_username` | text NOT NULL | Copia: se conserva aunque se purgue la cuenta |
| `action` | moderation_action | |
| `target_post_id`, `target_user_id`, `report_id` | uuid, FKs ON DELETE SET NULL | |
| `target_username` | text | Copia |
| `note` | text | |
| `created_at` | timestamptz | |

El trigger que protege la auditoría rechaza todo `DELETE` y todo `UPDATE`, **salvo** el que hace la propia BD al poner en `NULL` una clave foránea (`ON DELETE SET NULL`). Sin esa excepción, purgar una cuenta fallaría.

### 4.8 Recomendaciones (precalculadas)

| Tabla | Qué guarda |
|-------|------------|
| `user_genre_affinity` `(user_id, genre_id, score)` | Gusto por género, a partir de favoritos, likes, guardados y reproducciones, con menos peso para lo antiguo |
| `user_artist_affinity` `(user_id, artist_id, score)` | Igual, por artista |
| `user_similarity` `(user_id, similar_user_id, score)` | Los 50 usuarios con gustos más parecidos |
| `pymk_suggestions` `(user_id, suggested_user_id, score, mutual_count, shared_genre_ids, computed_at)` | Sugerencias de personas |
| `pymk_dismissed` `(user_id, suggested_user_id)` | Sugerencias descartadas |
| `reco_queue` `(user_id PK, queued_at)` | Usuarios pendientes de recalcular |

**Privacidad de las sugerencias** *(hallazgo 3, corregido)*:
- Las personas en común salen de *mis seguidos aceptados*, cuyas listas ya puedo ver, así que nombrarlas no revela nada nuevo.
- Lo que sí podía filtrar información era el motivo **"gustos parecidos"**, porque se calcula con likes y reproducciones de contenido que quizá no puedo ver. Por eso `shared_genre_ids` usa **solo los géneros favoritos que el otro usuario muestra en su perfil**. La similitud calculada influye en el orden, pero nunca se muestra.

## 5. Reglas de acceso

### 5.1 `can_view_profile(viewer, owner)`
Devuelve verdadero si el perfil está `active` **y** se cumple alguna de estas condiciones: es el propio perfil, el perfil es público o el que mira es un seguidor `accepted`. El staff lo ve completo solo si el perfil fue reportado (misma regla que en §5.2). Si devuelve falso, solo se muestran la foto, el nombre, el @usuario y la bio.

### 5.2 `can_view_post(viewer, post)`

```sql
CREATE FUNCTION can_view_post(p_viewer uuid, p_post uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    CASE
      -- 1. Borrado: solo el autor (papelera de 30 días)
      WHEN p.deleted_at IS NOT NULL THEN p.author_id = p_viewer
      -- 2. El autor siempre
      WHEN p.author_id = p_viewer THEN true
      -- 3. Staff: lo público y descubrible, o lo que fue reportado
      WHEN v.role IN ('admin','dev') AND (p.is_discoverable OR EXISTS (
             SELECT 1 FROM reports r WHERE r.target_post_id = p.id
                                        OR r.target_user_id = p.author_id)) THEN true
      -- 4. Autor no activo u oculto por moderación
      WHEN a.status <> 'active' OR p.hidden_at IS NOT NULL THEN false
      -- 5. Perfil privado: solo seguidores aceptados
      WHEN a.is_private AND NOT is_follower(p_viewer, a.id) THEN false
      -- 6. Según la visibilidad
      WHEN p.visibility = 'public'    THEN true
      WHEN p.visibility = 'followers' THEN is_follower(p_viewer, a.id)
      WHEN p.visibility = 'group'     THEN p.audience_group_id IS NOT NULL AND EXISTS (
             SELECT 1 FROM audience_group_members m
             WHERE m.group_id = p.audience_group_id AND m.member_id = p_viewer)
      WHEN p.audience_mode = 'include' THEN EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
      WHEN p.audience_mode = 'exclude' THEN NOT EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
             -- público: cualquiera excepto la lista; privado: el paso 5 ya exigió ser seguidor
      ELSE false
    END
  FROM posts p
  JOIN users a ON a.id = p.author_id
  LEFT JOIN users v ON v.id = p_viewer AND v.status = 'active'
  WHERE p.id = p_post;
$$;
```

*(hallazgos 17 y 18)* La regla "Todos excepto…" sale sola: en perfil público, el paso 5 no aplica, así que el post lo ve cualquiera que no esté en la lista; en perfil privado, el paso 5 ya exige ser seguidor.

En los feeds no se llama a la función fila por fila: se usa como condición `WHERE` sobre el conjunto, y `is_discoverable` resuelve el caso más común sin joins.

### 5.3 Jerarquía de moderación *(hallazgo 18)*

`can_moderate_user(actor, target)`:

| Actor ↓ / Objetivo → | Usuario | Admin | Dev | Sí mismo |
|----------------------|---------|-------|-----|----------|
| **Admin** | ✅ | ❌ | ❌ | ❌ |
| **Dev** | ✅ | ✅ | ✅ | ❌ |

- Solo un **Dev** puede cambiar roles (`change_role`).
- Moderar posts (ocultar o borrar): Admin y Dev, sobre posts de usuarios a los que pueden moderar.
- Todas las acciones pasan por funciones de la BD que comprueban la jerarquía y escriben en `moderation_log` en la misma transacción.

## 6. Patrones de acceso e índices

| # | Pantalla o acción | Consulta | Índice |
|---|-------------------|----------|--------|
| A1 | **Explorar** | Posts `is_discoverable` por `(created_at, id)` con cursor; filtro por género | `posts (created_at DESC, id) WHERE is_discoverable` + `song_genres (genre_id, song_id)` + `posts (song_id)` |
| A2 | **Siguiendo** | Posts de mis seguidos `accepted` que puedo ver | `follows (follower_id, status, followee_id)` + `posts (author_id, created_at DESC) WHERE deleted_at IS NULL` |
| A3 | **Para ti** | 1) Si hay sesión válida: `feed_session_items` por `position`. 2) Si no: candidatos visibles de los últimos 30 días, sin impresiones recientes, puntuados y guardados como sesión. Si salen pocos (app con poco contenido), se completa con lo popular de los últimos 90 días; si no queda nada, lo más reciente visible aunque ya me gustara | `feed_session_items` PK, `post_impressions` PK, afinidades por `user_id` |
| A4 | Perfil: posts | Posts del autor que puedo ver | `posts (author_id, created_at DESC)` |
| A5 | Detalle de post | Post + canción + artistas + stats + menciones + `can_view_post` | PKs |
| A6 | Quién dio me gusta | `likes` del post, si puedo ver el post | `likes (post_id, created_at DESC)` |
| A7 | Seguidores y seguidos | `follows` aceptados, si `can_view_profile` | `follows (followee_id, status, created_at)` y `(follower_id, status, created_at)` |
| A8 | Solicitudes pendientes | `follows` pendientes hacia mí | El mismo índice que A7 |
| A9 | Mis guardados / mis me gusta | Excluye los posts **borrados**; los que ya no puedo ver se muestran como "no disponible" | `saves (user_id, created_at DESC)`, `likes (user_id, created_at DESC)` |
| A17 | Nuevos descubrimientos | `discoveries` del usuario por fecha, con cursor; el post de origen solo si `can_view_post` | `discoveries (user_id, discovered_at DESC, song_id DESC)` |
| A10 | Página de canción | Posts visibles de la canción canónica | `posts (song_id, created_at DESC)` |
| A11 | Página de artista | `song_artists` → posts visibles | `song_artists (artist_id)` + A10 |
| A12 | Búsqueda | Trigram en `songs.title`, `artists.name`, `users.username`, `users.display_name` y `hashtags.tag`; texto completo en posts | Índices GIN |
| A13 | Personas que quizá conozcas | Por puntuación, sin descartados ni ya seguidos | `pymk_suggestions (user_id, score DESC)` |
| A14 | Panel de moderación | Reportes pendientes | `reports (status, created_at)` |
| A15 | Grupos al publicar | Mis grupos y sus miembros | `audience_groups (owner_id)`, `audience_group_members (member_id)` |
| A16 | Acceso del staff | ¿Este post o su autor fueron reportados? | `reports (target_post_id)`, `reports (target_user_id)` |

La paginación siempre es por cursor, nunca con `OFFSET`.

## 7. Tareas en segundo plano

| Tarea | Frecuencia | Qué hace |
|-------|------------|----------|
| Recomendaciones | Cada 5 min | Procesa `reco_queue` |
| Purga | Diaria | Cuentas `deactivated` y posts borrados hace más de 30 días; reservas de @usuario vencidas; `pending_signups` vencidos; sesiones de feed caducadas; impresiones de más de 30 días |
| Archivos huérfanos *(hallazgo 15)* | Cada hora | Procesa `storage_deletions (path, queued_at)`. La llenan triggers al purgar posts o usuarios y al cambiar la foto, la portada del perfil o la imagen del post |
| Particiones de `plays` | Mensual | Crea la del mes siguiente y elimina las de hace más de 90 días |
| Disponibilidad de canciones | Diaria | Revisa `provider_tracks` con `checked_at` antiguo y marca `availability` |

## 8. Integridad en la base de datos

- Claves foráneas: `CASCADE` en interacciones y membresías; `SET NULL` en auditoría, reportes y referencias del staff.
- CHECKs: formatos, longitudes, coherencia de `status` con sus fechas y de `visibility` con `audience_*`.
- Triggers:
  - `post_stats` y `user_stats`;
  - `is_discoverable`;
  - contadores públicos de canción, artista y hashtag (solo posts descubribles);
  - campos que no se pueden cambiar de un post;
  - limpieza de grupos y listas al dejar de seguir o al volverse privado;
  - el grupo "Amigos cercanos";
  - protección de `moderation_log`;
  - `reco_queue` y `storage_deletions`.
- Las reglas de acceso viven en funciones SQL (`can_view_post`, `can_view_profile`, `can_moderate_user`). Con el stack decidiremos si además se activa Row Level Security.

## 9. Pendiente

- Tablas de sesiones de la librería de login (cuando elijamos el stack).
- Migraciones y datos de prueba: unos 200 usuarios y 2 000 posts.

## 10. Registro de la prueba de estrés lógica (v0.1 → v0.2)

| # | Hallazgo | Corrección | Dónde |
|---|----------|------------|-------|
| 1 | La auditoría bloqueaba la purga de cuentas o se borraba con ellas | FKs `SET NULL` + copia de @usuarios + excepción en el trigger | §4.7 |
| 2 | Secuestro de cuenta antes de que exista (pre-hijacking) | `pending_signups` + `user_identities` | §4.1 |
| 3 | Fuga de información en las sugerencias | Revisado: las personas en común no filtran nada; el motivo "gustos" sí filtraba, así que ahora solo usa géneros favoritos públicos | §4.8 |
| 4 | Lista "incluir" con no seguidores en perfiles privados | Trigger de validación + limpieza al volverse privado | §4.3 |
| 5 | Menciones rotas al cambiar el @usuario | Menciones por ID y posición | §4.3 |
| 6 | Estado de cuenta duplicado | `status` como única fuente + CHECKs | §4.1 |
| 7 | Canciones duplicadas entre proveedores | `songs` canónica + `provider_tracks` | §4.2 |
| 8 | Artistas duplicados | Artista canónico + `artist_aliases` + unión manual | §4.2 |
| 9 | Para ti repetía o saltaba posts | `feed_sessions` + `post_impressions` | §4.5, §4.6 |
| 10 | Contador de reproducciones incoherente | El total histórico solo suma | §4.3 |
| 11 | Canción retirada por el proveedor | `availability` + otra versión de la misma canción | §4.2 |
| 12 | Contadores que revelaban posts privados | `public_post_count` solo de posts descubribles | §4.2, §4.3 |
| 13 | Concurrencia en contadores | `post_stats` y `user_stats` en tablas aparte | §4.1, §4.3 |
| 14 | Día de la reproducción ambiguo | UTC | §4.5 |
| 15 | Archivos huérfanos | `storage_deletions` + tarea | §7 |
| 16 | Posts borrados en "Mis me gusta" | Los borrados desaparecen; los restringidos muestran "no disponible" | Decisión 18, A9 |
| 17 | Significado de "Todos excepto…" | Público: cualquiera excepto la lista; privado: seguidores excepto la lista | §5.2 |
| 18 | Alcance y jerarquía del staff | Dev > Admin > Usuario; el staff ve lo no público solo si fue reportado | §5.2, §5.3 |

## 11. Privacidad (migraciones 0019 y 0020, LFPDPPP)

Dueño: módulo `privacy`. Detalle y justificación en [CUMPLIMIENTO.md](CUMPLIMIENTO.md).

| Tabla | Columnas clave | Reglas |
|-------|----------------|--------|
| `consent_records` | `user_id`, `purpose` (`terms_privacy`, `age`, `secondary_email`, `personalization`), `granted`, `document_version`, `ip_encrypted` (AES-256-GCM), `user_agent`, `created_at` (`clock_timestamp()`) | Solo inserciones (trigger que impide UPDATE); se borra con la cuenta; índice `(user_id, created_at DESC)` |
| `privacy_preferences` | `user_id` PK, `secondary_email` (por defecto false), `personalization` (por defecto true) | Se crea con un trigger al crear el usuario. Al pasar `personalization` a false, un trigger borra afinidades, similitud, sugerencias y sesiones de feed |
| `arco_requests` | `right_type`, `details_encrypted`, `status`, `due_at` (20 días hábiles), `response`, `resolved_by`, `resolved_at` | CHECK de coherencia estado/fecha; índices: abiertas por vencimiento (parcial) y del usuario por fecha |

`discoveries` (migración 0017) sin el trigger `assert_active_actor` desde la 0020: solo la llena el trigger de `likes`, que ya lo comprueba.

## 12. Comentarios, notificaciones e inicio de la vista previa (migraciones 0021 y 0022)

| Tabla / columna | Reglas | Índices |
|-----------------|--------|---------|
| `comments` (`post_id`, `author_id`, `body` 1–500) | Trigger: solo quien puede ver el post y no en posts borrados u ocultos; `assert_active_actor` (ahora reconoce `author_id` de comments); contador en `post_stats.comment_count` | `(post_id, created_at, id)`, `(author_id, created_at DESC)` |
| `notifications` (`user_id`, `actor_id`, `kind`, `post_id`, `comment_id`, `read_at`) | Las crean triggers de follows, likes, saves, reposts, comments y post_mentions; CHECKs de coherencia por tipo; nunca a uno mismo | Bandeja `(user_id, created_at DESC, id DESC)`, no leídas (parcial), únicos parciales anti-duplicados, FKs |
| `posts.preview_start_ms` | 0–25 000 ms | — |

## 13. Vídeos y GIF (migración 0023)

| Tabla | Columnas nuevas | Reglas |
|-------|-----------------|--------|
| `posts` | `video_path`, `gif_id`, `gif_url`, `gif_width`, `gif_height` | Como mucho uno de foto, vídeo o GIF (`num_nonnulls`); `gif_url` solo `https://media*.giphy.com/`; no se cambian al editar (trigger `posts_media_immutable`); el vídeo se encola para borrarse con el post (`posts_video_cleanup`) |
| `comments` | `gif_id`, `gif_url`, `gif_width`, `gif_height` | Texto de 0–500 caracteres, pero no vacío si no hay GIF |
| `profile_tiles` | `gif_id`, `gif_url`, `gif_width`, `gif_height` | Una ficha `photo` tiene un archivo subido **o** un GIF; `video`, solo archivo |

## 14. Respuestas e insignias (migraciones 0024 y 0025)

| Tabla / columna | Reglas | Índices |
|-----------------|--------|---------|
| `comments.parent_id` | Un solo nivel y del mismo post (`comments_reply_check`); `ON DELETE CASCADE` | `comments_parent` (parcial) |
| `user_badges` (`user_id`, `badge`, `source`, `granted_by`, `granted_at`, `seen_at`) | `source` granted: `badge` ∈ socio, fundador, artista, colaborador y quien la da es dev activo con MFA; `source` earned: una de las 10 ganadas, sin `granted_by` y con la cuenta activa (`user_badges_check`). Al insertar avisa (`user_badges_notify`); al borrar, quita el aviso | PK `(user_id, badge)` |
| `user_badge_art` (`user_id`, `badge`, `art`) (0026) | La chapa elegida; `art` con formato de id (el catálogo lo valida la API); `assert_active_actor` | PK `(user_id, badge)` |
| `notifications` (0026) | `kind = 'badge'` con `badge` y sin `actor_id` (`notifications_badge_check`, `notifications_actor_check`); una por insignia (`notifications_once_badge`) | |
| Índices para el worker de insignias (0026) | | `likes_recent`, `follows_recent_accepted`, `discoveries_recent` |

## 15. Letras (migración 0027)

| Tabla / columna | Reglas | Índices |
|-----------------|--------|---------|
| `song_lyrics` (`song_id`, `lines`, `source`, `fetched_at`) | Caché por canción. `lines` es un arreglo JSON de `{ t, text }` (como mucho 400) o NULL si LRCLIB no la tiene; `source` = `lrclib` cuando hay letra | PK `song_id` (borrado en cascada con la canción) |
| `posts.lyrics_offset_ms` | Milisegundo de la canción completa que suena al inicio de la vista previa (entre −10 min y 1 h). NULL = sin letra | |

## 16. Menciones solo entre personas que se siguen (migración 0028)

| Tabla / función | Reglas | Índices |
|-----------------|--------|---------|
| `are_mutuals(a, b)` | `true` si las dos se siguen con el seguimiento aceptado en ambos sentidos (una solicitud pendiente no cuenta) | |
| `post_mentions` | Trigger `post_mentions_mutuals`: solo a alguien que se sigue mutuamente con el autor del post; nunca a uno mismo | |
| `comment_mentions` (`comment_id`, `start_offset`, `length`, `mentioned_user_id`) | Igual que en los posts (`comment_mentions_mutuals`). Al insertar, aviso `mention` con `comment_id` si la persona puede ver el post | PK `(comment_id, start_offset)`, `comment_mentions_user` |
| `notifications` | `comment_id` se admite en `comment` y `mention`. Únicos: me gusta y guardado, uno por post; mención en el post, una por autor; mención en comentario, una por comentario | `notifications_once_post_mention`, `notifications_once_comment_mention` |

## 17. Equipo de moderación (migración 0029)

| Tabla / función | Reglas |
|-----------------|--------|
| `staff_invitations` (`user_id`, `invited_by`, `status`, `created_at`, `responded_at`) | `status` ∈ pending, accepted, declined, revoked. Al invitar, `staff_invitations_check` exige que quien invita sea dev con MFA y que la persona sea una cuenta activa con rol user. `staff_invitations_notify` crea el aviso `staff_invite` y lo quita al responder o retirar |
| `accept_staff_invitation(p_user)` | Solo con una invitación pendiente: la marca aceptada y pasa el rol de user a admin (nunca a dev) |

Las insignias no dan permisos: revisar reportes y solicitudes ARCO es del rol `admin` (Moderación), que además exige verificación en dos pasos (`is_staff`).

## Migración 0030: estilo y reacciones (Sonora v3)

| Tabla o columna | Reglas | Índices |
|---|---|---|
| `posts.text_font`, `profile_tiles.font`, `users.name_font` | `is_font()`: solo ids del catálogo; por defecto `sonora` | — |
| `posts.short_id` | 10 caracteres base62 de `gen_short_id()` (azar de `gen_random_uuid`, ~59 bits): no se adivina ni se recorre en orden | `posts_short_id` (único) |
| `posts.sticker_badge`, `sticker_badge_art` | Insignia lucida como sticker (la API comprueba que sea tuya). No se combina con el emoji (`posts_one_sticker`) | — |
| `comment_likes` (`comment_id`, `user_id`, `created_at`) | `assert_active_actor`; `comment_likes_check` exige poder ver el post. `comment_likes_after` mantiene `comments.like_count` y crea o borra el aviso `comment_like` | PK `(comment_id, user_id)`, `comment_likes_user` |
| `profile_backdrop` (`user_id`, `kind`, `colors`, `angle`, `media_id`, `gif_id`, `gif_url`, `blur`, `dim`) | `kind` ∈ gradient, media, gif. `are_hex_colors()` y 2–3 colores; `profile_backdrop_check` exige que el archivo sea de la misma persona. `purgeOrphanMedia` no borra un archivo usado como fondo | PK `user_id`, `profile_backdrop_media` |

### Migración 0031: endurecimiento v3

- `posts_short_id_guard` (BEFORE INSERT OR UPDATE OF short_id): regenera el código si ya existe y prohíbe cambiarlo.
- `comment_likes_check`: además exige `posts.deleted_at IS NULL`.
- `profile_backdrop_check`: vacía los campos que no son del tipo elegido y deja que `ON DELETE SET NULL` del archivo no bloquee su borrado.

## Color de las portadas (`post_colors`, v3.14)

Una fila por publicación con el color dominante de la imagen con que se ve en Explorar: `hex` y `hue`/`sat`/`lum` (HSL; los cuatro nulos si no se pudo calcular, y entonces se reintenta pasado un día por `checked_at`, índice parcial `post_colors_retry`). Dueño: `posts`; la escribe solo el worker. Va aparte de `posts` para no reescribir su fila ni disparar sus triggers. Se borra en cascada con la publicación.

## Carrusel de publicaciones (`post_media`, v3.3)

Hasta 10 fotos, vídeos o GIF por publicación, en orden (`position` 0–9): como máximo 8 fotos o GIF y 2 vídeos, para no cargar de más el servidor. Dueño: `posts`.

- Una fila sin `post_id` es una subida aún no publicada de `user_id`; al publicar recibe `post_id` y `position` (`CHECK`: ambas o ninguna). Índice único `(post_id, position)`.
- `kind = 'gif'` guarda `gif_id`/`gif_url` sin archivo; foto y vídeo guardan `path` (`posts/<dueño>/<id>.webp` o `space/<dueño>/<id>.mp4|webm|mov`).
- `post_media_check` (BEFORE INSERT/UPDATE): el archivo es de quien publica y respeta los límites; los mensajes llegan en español.
- `post_media_storage_cleanup` (AFTER DELETE): manda el archivo a `storage_deletions`. Borrar el post (purga de la papelera) o la cuenta borra sus filas en cascada.
- `assert_active_actor` en INSERT.

## Visibilidad «Solo yo» (`post_visibility = 'private'`, v3.4)

Solo el autor ve la publicación. `can_view_post` no necesita cambios: el autor entra por su rama y cualquier otra persona cae en `ELSE false`; `is_discoverable` exige `'public'`, y `post_mentions_notify` no avisa porque comprueba `can_view_post`. Postgres no puede quitar un valor de un enum: la bajada de la migración pasa esas publicaciones a `followers`.

## Tope de subidas pendientes (v3.6)

`post_media_pending_cap` (BEFORE INSERT en `post_media`): como mucho 30 archivos sin publicar por persona. Toma `pg_advisory_xact_lock` sobre la persona antes de contar, así que dos subidas simultáneas no pueden colarse a la vez (la comprobación en TypeScript tenía esa carrera). Ver [RENDIMIENTO_Y_ESTRES.md](RENDIMIENTO_Y_ESTRES.md).

