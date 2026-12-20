# Sonora: documentación técnica

> 16/12/2026. Base de datos, arquitectura del backend, qué hace cada módulo y cómo está organizado el frontend, en un solo documento. Los diagramas usan Mermaid: GitHub y la mayoría de editores los dibujan.

## Índice

1. [Visión general](#1-visión-general)
2. [Base de datos](#2-base-de-datos)
3. [Arquitectura del backend](#3-arquitectura-del-backend)
4. [Módulos del backend](#4-módulos-del-backend)
5. [Frontend](#5-frontend)
6. [Despliegue](#6-despliegue)

---

## 1. Visión general

Sonora es una red social para descubrir música. Cada publicación es una canción (con su preview de 30 s y, si quien publica quiere, su letra al ritmo), una foto, un vídeo corto o un GIF y un dato. Se explora en un lienzo infinito, se comenta y se responde, se menciona a quien te sigue y sigues, se ganan insignias y cada persona arma su propio Space en el perfil.

El código es un **monorepo con tres paquetes**:

| Paquete | Qué es | Tecnología |
|---------|--------|------------|
| `apps/api` | API HTTP y worker. **Único dueño de los datos** | Next.js (solo rutas `/api`), TypeScript, Kysely, Better Auth, pg-boss |
| `apps/web` | Interfaz. Solo pantallas; los datos llegan por HTTP | Next.js, React, TanStack Query, Zustand, Tailwind, shadcn/ui |
| `packages/contracts` | Contrato HTTP: solo tipos | TypeScript |

```mermaid
flowchart LR
  U([Navegador]) -->|HTTPS| W[Web<br/>apps/web]
  W -->|/api/* por HTTP| A[API<br/>apps/api]
  A --> PG[(PostgreSQL 17)]
  A --> S3[(Almacenamiento S3<br/>imágenes)]
  A --> M[SMTP<br/>correos]
  A --> DZ[Deezer / iTunes<br/>catálogo y previews]
  K[Worker<br/>pg-boss] --> PG
  K --> S3
  U -.->|audio de la preview| CDN[CDN del proveedor]
  C{{"@sonora/contracts<br/>(tipos)"}} -.-> W
  C -.-> A
```

**Regla de dependencias:** la web y la API dependen del contrato; la web **nunca** importa nada de la API (lo impide ESLint) y la API comprueba en compilación que sus respuestas encajan con el contrato.

---

## 2. Base de datos

PostgreSQL 17. **50 tablas** en 20 migraciones SQL (`apps/api/db/migrations`). Identificadores `uuid_v7` (ordenados en el tiempo). La **privacidad se decide en la base de datos**, con funciones SQL, no en el código de la aplicación.

### 2.1 Mapa por dominios

```mermaid
flowchart TB
  subgraph Catálogo
    songs; artists; provider_tracks; genres
  end
  subgraph Personas
    users; user_stats; sessions; user_identities
  end
  subgraph Social
    follows; audience_groups
  end
  subgraph Publicaciones
    posts; post_stats; hashtags
  end
  subgraph Interacciones
    likes; saves; plays
  end
  subgraph Recomendaciones
    user_genre_affinity; user_similarity; pymk_suggestions
  end
  subgraph Moderación
    reports; moderation_log
  end
  subgraph Perfil
    profile_tiles; profile_status
  end
  Personas --> Social --> Publicaciones
  Catálogo --> Publicaciones --> Interacciones --> Recomendaciones
  Personas --> Perfil
  Catálogo --> Perfil
  Publicaciones --> Moderación
```

### 2.2 Catálogo de música

Una **canción canónica** (`songs`) puede venir de varios proveedores (`provider_tracks`): así la misma canción de Deezer y de iTunes es una sola. Se unen por ISRC y por nombre normalizado; si se detecta un duplicado tarde, `merged_into_id` apunta a la canción que sobrevive.

```mermaid
erDiagram
  songs ||--o{ provider_tracks : "se escucha en"
  songs ||--o{ song_artists : "la interpretan"
  artists ||--o{ song_artists : "interpreta"
  songs ||--o{ song_genres : "pertenece a"
  genres ||--o{ song_genres : "agrupa"
  genres ||--o{ genre_aliases : "nombres del proveedor"
  artists ||--o{ artist_aliases : "ids del proveedor"
  songs |o--o| songs : "merged_into_id"
  artists |o--o| artists : "merged_into_id"

  songs {
    uuid id PK
    text isrc
    text title
    text album_title
    text cover_url
    int duration_ms
    int public_post_count
    uuid merged_into_id FK
  }
  provider_tracks {
    uuid id PK
    uuid song_id FK
    enum provider "deezer | itunes"
    text provider_track_id
    text preview_url
    timestamptz preview_expires_at
    enum availability
  }
  artists {
    uuid id PK
    text name
    text normalized_name
    text image_url
    int public_post_count
  }
  song_artists {
    uuid song_id FK
    uuid artist_id FK
    smallint position
    boolean is_main
  }
  genres {
    smallint id PK
    text name
    text slug
  }
```

### 2.3 Personas, sesiones y seguridad de acceso

```mermaid
erDiagram
  users ||--|| user_stats : "contadores"
  users ||--o{ user_identities : "email/contraseña o Google"
  users ||--o{ sessions : "sesiones"
  users ||--o| two_factors : "MFA (TOTP)"
  users ||--o{ passkeys : "passkeys"
  users ||--o{ user_favorite_genres : "géneros favoritos"
  genres ||--o{ user_favorite_genres : ""
  users ||--o{ username_reservations : "@usuario reservado 30 días"
  songs |o--o{ users : "anthem_song_id"

  users {
    uuid id PK
    citext email
    boolean email_verified
    citext username
    text display_name
    text bio
    text avatar_path
    text banner_path
    char accent_color
    boolean is_private
    enum role "user | admin | dev"
    enum status "active | deactivated | suspended"
    boolean two_factor_enabled
    timestamptz onboarding_completed_at
  }
  user_identities {
    uuid id PK
    uuid user_id FK
    text provider_id
    text password_hash
  }
  sessions {
    uuid id PK
    uuid user_id FK
    text token
    timestamptz expires_at
  }
  two_factors {
    uuid id PK
    uuid user_id FK
    text secret "cifrado"
    text backup_codes "cifrados"
    int failed_verification_count
    timestamptz locked_until
  }
  passkeys {
    uuid id PK
    uuid user_id FK
    text public_key
    text credential_id
    bigint counter
  }
```

Tablas de apoyo: `verifications` (enlaces de correo), `auth_rate_limits` (límites del login) y `rate_limits` (límites por acción).

### 2.4 Social y publicaciones

Una publicación tiene **visibilidad**: pública, solo seguidores, un grupo (por ejemplo «Amigos cercanos»), personalizada (incluir o excluir a personas concretas) o «Solo yo» (privada: solo la ve quien la publicó).

```mermaid
erDiagram
  users ||--o{ follows : "sigue (follower)"
  users ||--o{ follows : "es seguido (followee)"
  users ||--o{ audience_groups : "crea"
  audience_groups ||--o{ audience_group_members : "contiene"
  users ||--o{ audience_group_members : "es miembro"
  users ||--o{ posts : "publica"
  songs ||--o{ posts : "canción"
  provider_tracks ||--o{ posts : "versión elegida"
  audience_groups |o--o{ posts : "audiencia"
  posts ||--|| post_stats : "contadores"
  posts ||--o{ post_audience : "personas incluidas/excluidas"
  posts ||--o{ post_hashtags : ""
  hashtags ||--o{ post_hashtags : ""
  posts ||--o{ post_mentions : "@menciones"

  follows {
    uuid follower_id FK
    uuid followee_id FK
    enum status "pending | accepted"
  }
  posts {
    uuid id PK
    uuid author_id FK
    uuid song_id FK
    uuid track_id FK
    text image_path
    text description
    tsvector description_tsv
    enum visibility "public | followers | group | custom"
    uuid audience_group_id FK
    enum audience_mode "include | exclude"
    boolean is_discoverable
    enum card_theme "glass | light | dark | color"
    text card_color "#rrggbb"
    enum card_layout "stack | overlay | quote"
    enum text_style "normal | headline | quiet"
    text sticker "un emoji"
    timestamptz hidden_at "moderación"
    timestamptz deleted_at "papelera 30 días"
  }
  post_stats {
    uuid post_id PK
    int like_count
    int save_count
    int play_count
  }
```

### 2.5 Interacciones, feed y recomendaciones

`plays` está **particionada por mes** (una reproducción cuenta una vez por persona, post y día). «Para ti» guarda el ranking de cada sesión de scroll para que no cambie mientras bajas.

```mermaid
erDiagram
  users ||--o{ likes : ""
  posts ||--o{ likes : ""
  users ||--o{ saves : ""
  posts ||--o{ saves : ""
  users ||--o{ plays : ""
  users ||--o{ discoveries : "nuevos descubrimientos"
  songs ||--o{ discoveries : ""
  posts ||--o{ plays : ""
  users ||--o{ post_impressions : "ya visto"
  users ||--o{ feed_sessions : "sesión de Para ti"
  feed_sessions ||--o{ feed_session_items : "ranking fijo"
  users ||--o{ user_genre_affinity : ""
  users ||--o{ user_artist_affinity : ""
  users ||--o{ user_similarity : "gustos parecidos"
  users ||--o{ pymk_suggestions : "personas que quizá conozcas"
  users ||--o{ pymk_dismissed : "descartadas"
  users ||--o| reco_queue : "pendiente de recalcular"

  plays {
    uuid user_id FK
    uuid post_id FK
    date played_on "partición mensual"
    int listened_ms
  }
  discoveries {
    uuid user_id FK
    uuid song_id FK "una vez por canción"
    uuid from_post_id FK "SET NULL"
    uuid from_user_id FK "SET NULL"
    timestamptz discovered_at
  }
  pymk_suggestions {
    uuid user_id FK
    uuid suggested_user_id FK
    real score
    int mutual_count
    smallint_array shared_genre_ids
  }
```

### 2.6 Moderación y Space del perfil

```mermaid
erDiagram
  users ||--o{ reports : "reporta"
  posts |o--o{ reports : "post reportado"
  users |o--o{ reports : "persona reportada"
  reports |o--o{ moderation_log : ""
  users ||--o{ moderation_log : "actor (staff)"
  users ||--o{ profile_tiles : "su Space"
  songs |o--o{ profile_tiles : "canción o álbum"
  artists |o--o{ profile_tiles : "artista"
  users ||--o{ space_media : "sus fotos, GIFs y vídeos"
  space_media |o--o{ profile_tiles : "foto o vídeo"
  users ||--o| profile_status : "estado 24 h"

  reports {
    uuid id PK
    uuid reporter_id FK
    uuid target_post_id FK
    uuid target_user_id FK
    enum reason "spam | offensive | impersonation"
    enum status "pending | resolved | dismissed"
  }
  moderation_log {
    bigint id PK
    uuid actor_id FK
    enum action
    text note
    timestamptz created_at "inmutable"
  }
  profile_tiles {
    uuid id PK
    uuid user_id FK
    smallint position "0..23"
    enum kind "song | album | artist | header | note | photo | video"
    uuid song_id FK
    uuid artist_id FK
    uuid media_id FK
    text text "nota, encabezado o pie"
    smallint cols "1..4"
    smallint rows "1..4"
    enum theme "cover | glass | light | dark"
    text color "#rrggbb"
  }
  space_media {
    uuid id PK
    uuid user_id FK
    enum kind "image | animated | video"
    text path "bucket privado"
    text mime
    integer bytes "hasta 25 MB"
    timestamptz created_at
  }
  profile_status {
    uuid user_id PK
    text text "o null si hay canción"
    uuid song_id FK
    timestamptz set_at
  }
```

### 2.7 Conversación, avisos, insignias, letras y equipo

```mermaid
erDiagram
  posts ||--o{ comments : "comentarios"
  comments ||--o{ comments : "respuestas (un nivel)"
  comments ||--o{ comment_mentions : "@menciones"
  users ||--o{ notifications : "recibe avisos"
  users ||--o{ user_badges : "insignias (otorgadas y ganadas)"
  users ||--o{ user_badge_art : "chapa elegida"
  songs ||--o| song_lyrics : "letra en caché (LRCLIB)"
  users ||--o| staff_invitations : "invitación a moderar"
```

| Tabla | Qué guarda |
|-------|------------|
| `comments` | Comentarios con texto, GIF o los dos; `parent_id` para responder a un comentario (un solo nivel, del mismo post) |
| `comment_mentions` | @menciones de un comentario, enlazadas por id; solo a quien se sigue mutuamente con el autor |
| `notifications` | Avisos: seguir, solicitudes, me gusta, guardados, comentarios, respuestas, menciones (en posts y comentarios), insignias e invitaciones a moderar. Los crea la BD con triggers; se borran a los 90 días |
| `user_badges` / `user_badge_art` | Insignias otorgadas por la cuenta dueña o ganadas usando Sonora (se guardan para siempre) y la chapa del catálogo que cada persona eligió |
| `song_lyrics` | Letra sincronizada de cada canción, en caché; un post solo muestra la de su fragmento (`posts.lyrics_offset_ms`) |
| `staff_invitations` | Invitaciones a moderar: pendiente, aceptada, rechazada o retirada. Solo al aceptar cambia el rol |

### 2.8 Reglas que viven en la base de datos

| Regla | Qué hace |
|-------|----------|
| `can_view_post(viewer, post)` | Decide si alguien puede ver un post: visibilidad, seguidores, grupos, inclusiones y exclusiones, papelera, ocultos por moderación. El staff ve lo no público **solo si está reportado** y solo con MFA |
| `can_view_profile(viewer, owner)` | Perfil privado: solo seguidores aceptados |
| `can_moderate_user(actor, target)` | Jerarquía dev > admin > user; exige MFA |
| `is_staff(user)` | Admin o dev **con MFA** activo |
| `assert_active_actor` (trigger) | Una cuenta suspendida o desactivada no puede escribir: posts, likes, follows, Space… |
| Triggers de contadores | `post_stats`, `user_stats`, `public_post_count` siempre al día |
| `is_discoverable` | Si un post puede salir en Explorar |
| `moderation_log` | Sin UPDATE ni DELETE para la app: registro inmutable |
| `are_mutuals` + `mentions_require_mutuals` | Solo se menciona (en posts y comentarios) a quien se sigue mutuamente con el autor |
| `comments_reply_check` | Respuestas de un solo nivel y del mismo post |
| `user_badges_check` | Las insignias otorgadas solo las da la cuenta dueña con MFA; las ganadas no las da nadie |
| `staff_invitations_check` + `accept_staff_invitation` | Solo la cuenta dueña invita a moderar; el rol pasa a admin únicamente al aceptar una invitación pendiente |
| Rol `sonora_app` | La API solo tiene DML (sin DROP, ALTER ni CREATE). Las migraciones usan el dueño |

---

## 3. Arquitectura del backend

### 3.1 Capas

Cada capa solo conoce a la de abajo.

```mermaid
flowchart TB
  subgraph Entrada HTTP
    P["proxy.ts<br/>CORS · tamaño del cuerpo · límite por IP · 404 fuera de /api"]
    R["app/api/**/route.ts (76 rutas)<br/>una línea por ruta: route(acceso, caso de uso)"]
  end
  subgraph Transversal HTTP
    RT["http/route.ts<br/>sesión → Viewer · CSRF (Origin) · errores seguros · no-store"]
    CT["http/contract.ts<br/>verificación del contrato en compilación"]
  end
  subgraph Casos de uso y dominio
    MOD["modules/&lt;módulo&gt;/index.ts<br/>auth · users · social · catalog · media · posts · interactions<br/>playback · feed · reco · search · moderation · space · mail"]
  end
  subgraph Infraestructura
    CORE["core/<br/>env · db (Kysely + descarte de carga) · errores<br/>límites · logs · validación · salud"]
    AD["adaptadores<br/>Deezer · iTunes · S3 · SMTP"]
  end
  DB[(PostgreSQL<br/>reglas de acceso, triggers)]
  W["worker/<br/>tareas programadas (pg-boss)"]
  P --> R --> RT --> MOD --> CORE --> DB
  MOD --> AD
  W --> MOD
```

### 3.2 Recorrido de una petición

Ejemplo: abrir el feed «Para ti».

```mermaid
sequenceDiagram
  participant N as Navegador
  participant WEB as Web
  participant PX as API: proxy.ts
  participant RT as route()
  participant AU as módulo auth
  participant FD as módulo feed
  participant DB as PostgreSQL
  N->>WEB: GET /api/feed/for-you (cookie de sesión)
  WEB->>PX: reenvía la petición
  PX->>PX: ¿cuerpo grande? ¿demasiadas peticiones de esta IP?
  PX->>RT: continúa
  RT->>AU: getViewer(cabeceras)
  AU->>DB: sesión + estado de la cuenta
  AU-->>RT: Viewer (id, rol, MFA)
  RT->>FD: forYou(viewer, cursor)
  FD->>DB: ranking + can_view_post(viewer, post)
  DB-->>FD: ids visibles
  FD->>DB: hydratePosts (número fijo de consultas)
  FD-->>RT: Page<PostView>
  RT-->>N: 200 JSON (no-store)
```

### 3.3 Seguridad en el backend

| Capa | Defensa |
|------|---------|
| Proxy | CORS solo para la web; límite de cuerpo por ruta exacta (1 MB; 10 MB imágenes; 20 MB vídeos del Space y 21 MB al publicar con vídeo) con 413, y 411 si no hay longitud; 429/503 por IP y global (anti-DoS) |
| `route()` | Sesión obligatoria según el acceso; CSRF por `Origin`; errores sin detalles internos |
| Módulos | Zod en toda entrada; texto limpio de controles e invisibles; límites por acción; ids validados |
| Base de datos | Privacidad en SQL; triggers de cuenta activa; rol de mínimo privilegio; SQL siempre parametrizado (auditado en pruebas) |
| Auth | Email verificado; Google sin secuestro de cuentas; MFA obligatorio para staff; passkeys; bloqueo por cuenta; contraseñas filtradas (k-anonimato) |
| Archivos | Tipo real por sus primeros bytes; imágenes recodificadas a WebP sin metadatos (GIF → WebP animado, máx. 300 fotogramas); vídeos MP4/MOV/WebM de hasta 60 s y 20 MB, con la ubicación GPS y el modelo del teléfono borrados; bucket privado y URLs firmadas |
| Terceros | Tiempo límite, tamaño máximo y cortacircuitos (Deezer, iTunes) |

Detalle completo en [SEGURIDAD.md](SEGURIDAD.md).

### 3.4 Worker (tareas programadas)

| Tarea | Cuándo | Qué hace |
|-------|--------|----------|
| `reco-recompute` | Cada pocos minutos | Recalcula afinidades, similitud y sugerencias de quien tuvo actividad |
| `daily-purge` | 04:00 | Borra cuentas y posts en papelera de más de 30 días, registros sin verificar, reservas de @usuario, sesiones e impresiones vencidas, límites viejos y estados caducados |
| `storage-cleanup` | Cada hora | Borra del almacenamiento las imágenes huérfanas |
| `plays-partitions` | Mensual | Crea las particiones de `plays` y borra las de más de 90 días |
| `catalog-availability` | Periódica | Comprueba qué previews siguen disponibles en el proveedor |
| `post-colors` | Cada 5 min | Calcula el color de las portadas nuevas para filtrar Explorar por color |
| `badges-award` | Cada 10 min | Da las insignias que dependen de otras personas (me gusta, seguidores, descubrimientos) |

---

## 4. Módulos del backend

Cada módulo vive en `apps/api/src/server/modules/<módulo>/`, expone su API pública en `index.ts` y es **el único que escribe en sus tablas**.

```mermaid
flowchart LR
  auth --> users
  users --> media
  posts --> catalog
  posts --> media
  posts --> social
  interactions --> posts
  playback --> catalog
  playback --> posts
  feed --> posts
  feed --> reco
  reco --> catalog
  search --> posts
  search --> users
  moderation --> posts
  moderation --> users
  space --> catalog
  space --> media
  space --> badges
  auth --> mail
  comments --> posts
  comments --> social
  comments --> gifs
  posts --> gifs
  posts --> badges
  notifications --> badges
  lyrics --> catalog
  metrics --> users
  moderation --> social
```

| Módulo | Para qué sirve | Cómo funciona | Dueño de | Rutas HTTP |
|--------|----------------|---------------|----------|------------|
| **auth** | Cuentas y sesiones | Better Auth sobre tablas propias. Registro con email verificado, Google, sesiones de 30 días, MFA (TOTP con códigos de respaldo), passkeys, bloqueo por cuenta, contraseñas filtradas. `getViewer()` convierte la cookie en un `Viewer` | users (alta), user_identities, sessions, verifications, two_factors, passkeys | `/api/auth/*`, `/api/account/reactivate` |
| **users** | Perfil y cuenta | Onboarding (@usuario, géneros, términos), editar perfil, privacidad, foto y portada, cambiar @usuario (reserva 30 días), desactivar y recuperar la cuenta | users (perfil), user_favorite_genres, username_reservations | `/api/me`, `/api/me/*`, `/api/users/:u` |
| **social** | Relaciones | Seguir (con solicitud si el perfil es privado), aceptar o rechazar, quitar seguidores, grupos de audiencia («Amigos cercanos»), quién se sigue mutuamente (para las menciones) | follows, audience_groups, audience_group_members | `/api/users/:u/follow`, `/followers`, `/following`, `/api/me/groups`, `/api/me/requests`, `/api/me/mentionable` |
| **catalog** | Música | Busca en Deezer (o iTunes si falla), resuelve una pista a una canción canónica sin duplicados, guarda artistas y géneros, renueva previews caducadas, une duplicados. Construye la URL del reproductor oficial (modo embed) | genres, artists, songs, provider_tracks, song_artists, song_genres, aliases | `/api/catalog/search`, `/api/songs/:id`, `/api/artists/:id`, `/api/genres` |
| **media** | Imágenes y vídeos | Comprueba el tipo real del archivo; las imágenes se recortan y comprimen con sharp (los GIF quedan como WebP animado); los vídeos se validan (contenedor, peso, duración) y se les borran los metadatos; sube a S3 privado y sirve con URLs firmadas de 2 h | storage_deletions | (usado por users, posts y space) |
| **posts** | Publicaciones | Publicar (canción + carrusel de hasta 10 fotos, vídeos de hasta 60 s o GIF, como máximo 8 fotos o GIF y 2 vídeos + dato + visibilidad + segundo de inicio + línea de la letra opcional + estilo de tarjeta: tema, color, composición, texto y emoji), editar texto, estilo, visibilidad y letra, papelera de 30 días, hashtags y @menciones (solo a quien se sigue mutuamente), `hydratePosts` (convierte ids en tarjetas con un número fijo de consultas), listados por autor, canción, artista y hashtag | posts, post_media, post_colors, post_stats, post_audience, hashtags, post_hashtags, post_mentions | `/api/posts`, `/api/posts/media`, `/api/posts/:id`, `/api/hashtags/:tag`, `/api/me/trash` |
| **interactions** | Me gusta, guardados y descubrimientos | Alternar me gusta y guardado; listas de lo que te gustó y guardaste; «Nuevos descubrimientos»: cada canción que te gustó en un post ajeno, guardada una vez por la BD (trigger) y conservada aunque el post desaparezca | likes, saves, discoveries | `/api/posts/:id/like`, `/save`, `/likers`, `/api/me/likes`, `/api/me/saves`, `/api/me/discoveries` |
| **playback** | Escuchar | Entrega la URL de la preview (renovada si caducó) y cuenta la reproducción tras 5 s, una por persona, post y día | plays | `/api/posts/:id/play` |
| **feed** | Los muros | Explorar (todo lo descubrible, por género y por color de portada), Siguiendo (cronológico) y Para ti (ranking por afinidad, similitud, frescura y popularidad, con sesiones de scroll estables) | feed_sessions, feed_session_items, post_impressions | `/api/feed/explore`, `/following`, `/for-you` |
| **reco** | Recomendaciones | Afinidad por género y artista, similitud entre personas, «Personas que quizá conozcas» (en común y gustos). Se recalcula en el worker | user_*_affinity, user_similarity, pymk_*, reco_queue | `/api/suggestions` |
| **search** | Búsqueda global | Canciones, artistas, personas, hashtags y publicaciones (texto completo en español y trigramas) | — | `/api/search` |
| **moderation** | Reportes y staff | Reportar posts o personas; el staff (con MFA) ocultar, borrar, suspender, reactivar, cambiar roles y unir duplicados; registro inmutable. Equipo: la cuenta dueña invita a moderar y la persona acepta o rechaza desde un aviso | reports, moderation_log, staff_invitations | `/api/reports`, `/api/staff/*`, `/api/staff/team`, `/api/me/staff-invitation` |
| **space** | Space del perfil | Mosaico de fichas (canción, álbum, artista, foto o GIF, vídeo, nota, encabezado) con ancho y alto de 1 a 4 celdas, tema y color propios; máximo 24 fichas y 48 archivos; guardar reemplaza todo; los archivos que ninguna ficha usa se borran a las 24 h. Estado de 24 h con canción opcional | profile_tiles, profile_status, space_media, profile_backdrop | `/api/users/:u/space`, `/api/me/space`, `/api/me/space/media`, `/api/me/status`, `/api/users/:u/status-song`, `/api/me/backdrop` |
| **mail** | Correos | Verificación, bienvenida con términos y privacidad, recuperar contraseña. En producción por la API HTTP de Resend (Railway bloquea el SMTP); en local, SMTP a Mailpit | — | — |
| **comments** | Conversación | Comentar con texto, GIF o los dos; responder a un comentario (un nivel); @menciones a quien se sigue mutuamente; borrar (quien lo escribió, el autor del post o el staff) | comments, comment_mentions, comment_likes | `/api/posts/:id/comments`, `/api/comments/:id`, `/api/comments/:id/like` |
| **notifications** | Avisos | Bandeja con scroll, no leídas y marcar como leídas. Los avisos los crea la BD; aquí se leen (respuestas, menciones en comentarios e insignias se presentan con su propio tipo) | notifications | `/api/me/notifications`, `/api/me/notifications/read` |
| **gifs** | GIF de GIPHY | Busca con caché de 10 min y una sola llamada por búsqueda repetida; resuelve el GIF elegido por su id (nunca acepta una URL del cliente); topes por persona | — | `/api/gifs` |
| **metrics** | Panel de la cuenta dueña | Conteos, altas y publicaciones por día, canciones más publicadas y quién se une (solo datos públicos), solo rol dev con MFA | — | `/api/staff/metrics`, `/api/staff/members` |
| **badges** | Insignias | De rol, otorgadas por la cuenta dueña y 10 que se ganan aportando (se guardan, avisan y se muestran con una chapa del catálogo que elige la persona) | user_badges, user_badge_art | `/api/me/badges`, `/api/me/badges/seen`, `/api/me/badges/art`, `/api/staff/badges` |
| **lyrics** | Letras | Busca la letra sincronizada en LRCLIB, la guarda por canción y da solo las líneas del fragmento de cada post | song_lyrics | `/api/lyrics`, `/api/posts/:id/lyrics` |

Más: `core` (configuración, conexión a la BD con descarte de carga, errores, límites, logs, paginación por cursor, validación, salud), `http` (`route()` y verificación del contrato) y `worker` (sección 3.4). Detalle de cada función en [BACKEND.md](BACKEND.md).

---

## 5. Frontend

### 5.1 Estructura

```
apps/web/src/
├── app/                    Rutas (Next.js App Router)
│   ├── (auth)/             Acceso: login, register, check-email, mfa, forgot-password, reset-password
│   ├── (app)/              La red social (con sesión): inicio, explorar, perfil, publicar…
│   ├── (legal)/            Términos y privacidad (públicas)
│   ├── layout.tsx          Layout raíz: fuente, tema oscuro, proveedores
│   ├── fonts.ts            Bricolage Grotesque (autoalojada)
│   ├── globals.css         Tokens de color, vidrio, aurora
│   └── icon.svg            Icono
├── components/
│   ├── ui/                 Primitivas de shadcn/ui (botón, diálogo, menú…) en vidrio
│   ├── app/                Estructura: cabecera, reproductor, sugerencias, avatar
│   ├── brand/              Logotipo
│   ├── explore/            Lienzo infinito y detalle en vidrio
│   ├── post/               Tarjeta, muro con scroll infinito, editar, reportar, reproductor oficial
│   └── space/              Space del perfil: ficha, editor, buscador de canciones, estado
├── lib/                    api() y cliente de Better Auth (únicos que hablan con la API), hooks, tipos, CSP
├── stores/                 Reproductor (Zustand)
└── proxy.ts                CSP con nonce por petición
```

### 5.2 Pantallas

| Ruta | Pantalla | Qué hace |
|------|----------|----------|
| `/` | Inicio | Con sesión: pestañas «Para ti» (con personas sugeridas) y «Siguiendo», muro de tarjetas con scroll infinito y «hace cuánto» en cada post. Sin sesión: la presentación de Sonora con vídeo de fondo |
| `/explorar` | Explorar | **Lienzo infinito** de portadas: arrastrar con inercia (igual a 60 o 120 fps), zoom, géneros en píldoras, buscador flotante que sube cuando aparece el reproductor y **modo sonido** (suena la publicación más cercana al centro, con una onda en su ficha). Sin la misma portada pegada a sí misma (las columnas se deciden de izquierda a derecha y de arriba abajo en franjas, de forma estable). Con menos de 60 publicaciones y sin filtro se rellena con **éxitos de Deezer** (`GET /api/catalog/discover`), con su atribución y «Publicar esta canción». Título y artista al pasar el cursor o al mantener pulsado; sin sombras mientras se mueve; portadas del tamaño justo según el zoom; carga anticipada hacia donde te mueves; posición, zoom y reparto guardados en la sesión al volver. Teclado (flechas, Enter abre la ficha del centro, + y −, Inicio) y **vista de lista** accesible con tarjetas normales |
| `/u/:usuario` | Perfil | Collage de stickers, aura, estado, cifras, seguir; pestañas **Space** (editable por su dueño) y Publicaciones |
| `/p/:id` | Publicación | Tarjeta completa, ficha de la canción con su propio reproductor, letra al ritmo (plegable), comentarios con respuestas, GIF y @menciones, y quién le dio me gusta |
| `/publish` | Publicar | Buscar canción, elegir el segundo de inicio (suena al mover la línea), letra opcional, carrusel de fotos, vídeos y GIF (se suben al elegirlos y se ordenan), dato con @menciones, estilo (letra en un menú desplegable) y visibilidad, incluida «Solo yo» |
| `/search` | Búsqueda | Personas, canciones, artistas, hashtags y publicaciones, con resultados mientras escribes y búsquedas recientes |
| `/notificaciones` | Avisos | Toda la actividad; las invitaciones a moderar se aceptan o rechazan ahí mismo |
| `/song/:id`, `/artist/:id`, `/tag/:tag` | Fichas | Publicaciones de esa canción, artista o hashtag |
| `/library` | Biblioteca | Nuevos descubrimientos, me gusta, guardados y papelera |
| `/settings` | Ajustes | Perfil, cuenta, solicitudes, grupos, seguridad (MFA, passkeys, contraseña), borrar cuenta |
| `/onboarding` | Bienvenida | @usuario, 3 géneros y términos |
| `/staff` | Panel de Sonora | Reportes, solicitudes ARCO y auditoría (staff con MFA); la cuenta dueña ve además Métricas, Insignias y Equipo |
| `/login`, `/register`, `/mfa`… | Acceso | Entrar, crear cuenta, segundo factor, recuperar contraseña |
| `/terminos`, `/privacidad` | Legales | Públicas |

### 5.3 Cómo fluyen los datos

```mermaid
flowchart LR
  P[Pantalla] --> H["hooks / useQuery<br/>(TanStack Query: caché)"]
  H --> API["lib/api.ts<br/>fetch con cookie"]
  P --> AC["lib/auth-client.ts<br/>Better Auth (login, MFA, passkeys)"]
  API -->|"/api/*"| SRV[(API)]
  AC -->|"/api/auth/*"| SRV
  P --> ST["stores/player.ts<br/>(Zustand: canción actual, cola)"]
  ST --> AU[["&lt;audio&gt; o reproductor oficial"]]
  T{{"@sonora/contracts"}} -.->|tipos| H
```

- **Única puerta a los datos:** `lib/api.ts` (y el cliente de Better Auth). Ningún componente hace SQL ni importa código del servidor.
- **Caché y paginación:** TanStack Query (`useInfiniteQuery` para los muros).
- **Estado global mínimo:** solo el reproductor (Zustand). Sigue sonando al cambiar de pantalla.
- **Sesión:** cookie `httpOnly` de Better Auth. `AuthGate` redirige a `/login` o `/onboarding` cuando hace falta.

### 5.4 Componentes clave

| Componente | Responsabilidad |
|------------|-----------------|
| `AppShell` | Cabecera de vidrio (Inicio, Explorar, buscar, publicar, menú), protección de pantallas, reproductor y aviso «¡Nueva insignia!» |
| `SearchSuggest` / `UserPicker` | Buscadores con menú de coincidencias mientras escribes y búsquedas recientes (guardadas solo en el dispositivo) |
| `MentionTextarea` | Caja de texto que al escribir «@» sugiere a quien te sigue y sigues |
| `SongPanel` / `PostLyrics` / `LyricsPicker` | Ficha de la canción en el detalle con su reproductor, la letra al ritmo y el selector de la línea de inicio al publicar o editar |
| `Comments` / `GifPicker` | Conversación con respuestas, GIF y menciones; buscador de GIPHY |
| `BadgeRow` / `MyBadges` / `NewBadgeNotice` | Insignias del perfil con su chapa, progreso y elección de chapa, y el aviso al ganar una |
| `PasswordInput` | Campo de contraseña con botón para verla u ocultarla |
| `PlayerBar` | Reproductor flotante: portada girando, onda de 30 s, siguiente/anterior, volumen; cuenta la reproducción |
| `ExploreCanvas` | Lienzo infinito virtualizado: columnas de alturas distintas que se repiten sin fin, inercia, zoom, teclado, detección de la ficha central |
| `PostSheet` | Detalle de un post en vidrio con la portada desenfocada de fondo |
| `PostCard` / `PostFeed` | Tarjeta del muro con el estilo de quien publica (foto arriba, texto encima o cita; vidrio, claro, tinta o color; emoji) y muro con scroll infinito. Con `preview` sirve de vista previa en vivo al publicar |
| `PostStylePicker` | Selector del estilo de una publicación (al publicar y al editar) |
| `SpaceEditor` / `SpaceTileView` / `SpaceGrid` | Space del perfil como mosaico de 4 columnas (2 en el móvil) con celdas cuadradas: ver, agregar (tipo → contenido o archivo → ancho, alto, tema y color) y editar (arrastrar para mover, estirar la esquina para cambiar el tamaño, ajustar color, quitar; con teclado: flechas y Mayús + flechas). Al pasar el cursor, cada ficha se eleva y se ilumina con su color. Los vídeos van en bucle y sin sonido, y no arrancan solos con «reducir movimiento» |
| `StatusDialog` / `TrackPicker` | Estado de 24 h y buscador de canciones del proveedor |
| `EmbedPlayer` | Reproductor oficial de Deezer o Apple Music (modo embed) |

### 5.5 Diseño

Identidad v2 «Vidrio»: blanco y negro, superficies de vidrio (`.glass`, `.glass-strong`), luces blancas de fondo y portadas desenfocadas detrás de los paneles; tipografía Bricolage Grotesque. Movimiento: los botones crecen y brillan al pasar el cursor y se desvanecen al salir; las tarjetas de canción y las fichas del Space se elevan. Solo se anima escala, color, sombra y desplazamiento, y nada con «reducir movimiento». Detalle en [identidad/README.md](identidad/README.md).

### 5.6 Seguridad en el frontend

- **CSP con nonce** por petición: ningún script sin nonce; `connect-src` solo la web y la API; imágenes y vídeos solo del bucket y de los proveedores; iframes solo de los reproductores oficiales.
- **Redirecciones seguras**: `?next=` solo acepta rutas del propio sitio (`safeNext`); `//otro.com` o `https://…` vuelven al inicio.
- **Colores de las personas** solo como `#rrggbb` validado (nunca texto libre dentro de CSS).
- Cabeceras: HSTS, `nosniff`, `X-Frame-Options: DENY`, COOP y CORP `same-origin`, `Permissions-Policy` restrictiva.
- Sin datos propios: todo pasa por la API, que es quien decide qué puede ver cada persona.

---

## 6. Despliegue

```mermaid
flowchart LR
  U(["Navegador<br/>sonora.kikisait0.me"]) --> V["Vercel<br/>web (Next.js)"]
  V -->|"/api/* reenviado"| RA["Railway: sonora-api"]
  RW["Railway: sonora-worker<br/>migraciones + tareas"] --> PG
  RA --> PG[("Railway: Postgres")]
  RA --> B[("Railway: bucket sonora-media")]
  RA --> EX["Resend · Deezer · iTunes<br/>GIPHY · Google"]
  RW --> B
```

- **Dominio propio:** `https://sonora.kikisait0.me` (CNAME a Vercel). Las direcciones `*.vercel.app` redirigen ahí (308).
- **Modo mismo origen:** la web reenvía `/api/*` a la API. El navegador solo ve un dominio, así que la cookie de sesión es de primera parte aunque Vercel y Railway sean sitios distintos. La IP real del visitante llega en `x-vercel-forwarded-for`.
- **Worker:** antes de arrancar aplica las migraciones, ajusta el rol de mínimo privilegio de la API y asigna el staff; después ejecuta las tareas programadas (recomendaciones, insignias, limpiezas). Se despliega antes que la API.
- **Correo:** API de Resend con el dominio verificado.
- Dónde está todo y cómo configurarlo: [CONFIGURACION.md](CONFIGURACION.md) y [ARQUITECTURA.md](ARQUITECTURA.md).

## Sonora v3 (diciembre 2026)

| Función | Cómo funciona |
|---|---|
| Tipografías | 8 letras (Sonora, Revista, Póster, Clásica, Manuscrita, Máquina, Redonda, Artística) para el texto de cada publicación, las notas y encabezados del Space y el nombre del perfil. Se sirven desde la propia web (next/font, sin llamar a Google) y solo se descargan si se usan |
| Presentación | Títulos en Bebas Neue (condensada, de póster) con la palabra de acento en contorno; la fuente solo se carga en la presentación |
| Enlaces | Publicaciones en `/p/<código de 10 caracteres>` (aleatorio, no enumerable) y perfiles en `/@usuario`. Los enlaces antiguos `/p/<uuid>` y `/u/usuario` siguen funcionando. Todo bajo HTTPS con HSTS precargable |
| Nota en comentarios | «Me gusta» con una nota musical pequeña y un sonido corto sintetizado (Web Audio, sin archivos). Cuenta y avisa al autor; al quitarla, el aviso desaparece |
| Canción del estado | Tocar el estado abre un modal con la portada y la línea de reproducción (la onda); en modo embed, el reproductor del proveedor |
| Compartir perfil | Hoja con una tarjeta (4 fondos), copiar enlace, WhatsApp, Historias (comparte la imagen 1080 × 1920 en el móvil o la descarga), Telegram, X y «Más» (menú del sistema) |
| Letra sincronizada | Deezer e iTunes solo dan un fragmento fijo de 30 s; lo que se ajusta es dónde cae dentro de la canción. Con el fragmento sonando, se toca cada línea cuando empieza (descontando ~0,22 s de reacción) y se afina con la barra o ±0,25 s mientras la letra avanza en vivo |
| Sticker de insignia | En lugar de un emoji, una de tus insignias, con su chapa |
| Fondo del perfil | Toda la página alrededor del perfil (la tarjeta queda igual): degradado de 2–3 colores, o foto, vídeo (sin sonido) o GIF difuminados y oscurecidos a elección |
| Rama `main` protegida | No admite force push ni borrado |

### Sonora 3.1 (experiencia en el móvil)

| Función | Cómo funciona |
|---|---|
| Barra inferior | `components/app/mobile-nav.tsx`: solo en pantallas pequeñas (`md:hidden`). Lo activo en blanco con icono negro. Respeta `env(safe-area-inset-bottom)` (el layout declara `viewportFit: "cover"`). El reproductor sube por encima en el móvil |
| Bienvenida | `components/app/welcome-steps.tsx`: usa las consultas del perfil y del Space ya existentes; se oculta con «Ahora no» (se recuerda en el dispositivo) o al completar los tres pasos |
| Recorrido guiado (tutorial) | `components/app/tour.tsx` (se descarga solo al abrirse) y `lib/tour.ts` (estado). Se abre solo en el inicio justo después del registro y se repite desde «Ver el tutorial» en el menú de la cuenta. Ilumina el botón de cada sección con una máscara SVG (en el escritorio la cabecera, en el móvil la barra de abajo; los elementos llevan `data-tour`) y explica Inicio, Explorar, Buscar, Publicar, Avisos, perfil y Space, cuenta y cómo se escucha. Teclado: ← →, Esc para saltar, foco atrapado en la tarjeta. Visto o pendiente se guarda en la cuenta (`users.tour_seen_at`, `MyAccount.tourPending`, `POST /api/me/tour` con límite `tour`), así que sale una sola vez tras el registro en cualquier dispositivo |

### Sonora 3.2 (fotos y Space)

| Función | Cómo funciona |
|---|---|
| Recortar foto y portada | `components/profile/image-cropper.tsx`: la imagen se carga con `createImageBitmap` (respeta la orientación de la cámara), se mueve con puntero o teclado y se acerca hasta ×4; se exporta solo el recorte (800×800 o 1600×600, WebP o PNG) y el servidor lo vuelve a procesar como siempre. Sin dependencias nuevas |
| Editar texto de una ficha | Lápiz en modo edición para nota, encabezado y pie de foto o vídeo; respeta los límites del servidor (40, 140 y 80 caracteres) |
| Mantener presionado | 450 ms quieto sobre una ficha propia: entra al modo edición con esa ficha en la mano. Con ratón se arrastra en el mismo gesto. En pantallas táctiles el navegador no deja convertir en arrastre un toque que empezó con desplazamiento permitido (`touch-action`), así que la ficha queda levantada (resaltada) y se arrastra con el siguiente toque. Se bloquean el menú y el arrastre nativos del navegador sobre las fichas propias; deslizar sin esperar sigue desplazando la página |

### Sonora 3.3 a 3.5 (carrusel, privacidad y edición)

| Función | Cómo funciona |
|---|---|
| Carrusel | Tabla `post_media` (dueño `posts`). Cada foto o vídeo se sube al elegirlo con `POST /api/posts/media` (límite `post.media`, 30 subidas sin publicar como mucho) y queda sin `post_id`; `createPost` recibe `media` en orden y las asigna en la transacción. El trigger `post_media_check` exige 10 en total, 8 fotos o GIF y 2 vídeos. Lo que no se publica en 24 h lo borra la tarea diaria y su archivo pasa a la cola de borrado. En la web, `components/post/media-picker.tsx` (miniaturas, orden y contadores) y el carrusel de `post-media.tsx` (deslizamiento con imán, arrastre con el ratón que no abre la publicación al soltar, rueda, flechas siempre visibles con ratón, teclado, puntos y contador). Las publicaciones de antes siguen con su foto, vídeo o GIF único |
| «Solo yo» | Valor `private` de `post_visibility`. `can_view_post` no cambia: el autor la ve y para cualquier otra persona cae en `ELSE false`; no es descubrible y las menciones no avisan. La tarjeta muestra a quien publicó un candado «Solo tú» |
| Edición más amplia | El diálogo de editar ocupa hasta 56 rem de ancho y el 92 % del alto, en dos columnas, con el pie fijo |
| Letra en menú | `FontPicker` es un `Select` de Radix con la lista bajo el botón (`position="popper"`); cada opción se ve con su letra |

