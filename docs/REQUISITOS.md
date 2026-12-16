# Sonora — Requerimientos del MVP

> Versión 0.3 · 16/12/2026 · Requerimientos del MVP (12/12) y lo que se construyó después (§2.1).
> Nombre del producto: Sonora. Dirección: https://sonora.kikisait0.me

## 1. Visión

Sonora es una red social web, solo de música, con un feed tipo Pinterest. Cada publicación es una canción (con su preview de audio) acompañada de una foto y una descripción o dato. El objetivo es **descubrir música a través de lo que comparte otra gente**.

## 2. Alcance

**Objetivo del MVP:** una demo funcional y bien hecha. Lo que entra tiene que estar pulido; es preferible tener pocas funciones completas que muchas a medias.

### Entra en el MVP
| # | Módulo | Detalle | Prueba (`apps/api/tests/modules/…`) |
|---|--------|---------|---------|
| M1 | Cuentas | Registro con email y contraseña (con correo de verificación) o con Google. Inicio y cierre de sesión, recuperar contraseña |
| M2 | Perfil | Editar foto, portada, nombre, usuario, bio, géneros favoritos y color de acento. Perfil público o privado |
| M3 | Seguidores y grupos | Seguir y dejar de seguir. Solicitudes de seguimiento para perfiles privados (aceptar o rechazar). Grupos de audiencia guardados, como "Amigos cercanos" |
| M4 | Publicar | Buscar una canción en el proveedor, elegirla y añadir foto, descripción, género y visibilidad |
| M5 | Feed | Feed masivo tipo masonry con scroll infinito, filtro por género y búsqueda |
| M6 | Reproductor | Reproductor continuo con la preview del proveedor (play/pausa, siguiente, progreso) |
| M7 | Interacción | Me gusta en publicaciones |
| M8 | Admin | Panel básico de moderación: ver reportes, ocultar o borrar publicaciones, suspender usuarios |
| M9 | Reportes | Reportar una publicación o un usuario |
| M10 | Para ti | Feed personalizado según géneros favoritos, likes, gustos de usuarios parecidos y a quién sigo |
| M11 | Personas que quizá conozcas | Sugerencias de usuarios para seguir (seguidos de mis seguidos, seguidores en común, gustos musicales parecidos) |

### 2.1 Añadido después del MVP (ya construido)
| # | Módulo | Detalle |
|---|--------|---------|
| P1 | Comentarios | Comentar con texto o GIF, responder a un comentario (un nivel) y @mencionar a quien te sigue y sigues | `comments-notifications`, `mentions` |
| P2 | Avisos | Bandeja de notificaciones: seguir, solicitudes, me gusta, guardados, comentarios, respuestas, menciones, insignias e invitaciones a moderar | `comments-notifications`, `staff-team` |
| P3 | Medios | Foto, vídeo de hasta 60 s o GIF de GIPHY en publicaciones, comentarios y Space | `media`, `space-media`, `gifs` |
| P4 | Space del perfil | Mosaico de fichas (canciones, discos, artistas, fotos, GIF, vídeos, notas, encabezados) que se arrastran y se estiran; estado de 24 h | `space`, `space-media`, `sonora-v3` |
| P5 | Letra | Letra sincronizada del fragmento (LRCLIB), opcional, que quien publica alinea eligiendo la línea de inicio | `lyrics` |
| P6 | Insignias | 10 que se ganan aportando, otorgadas por la cuenta dueña y de rol; cada una con una chapa del catálogo | `owner-badges-replies`, `hardening-nuevo` |
| P7 | Panel de la cuenta dueña | Métricas sin datos personales, insignias y equipo de moderación (con invitación que la persona acepta o rechaza) | `owner-badges-replies`, `staff-team` |
| P8 | Búsqueda | Menú de coincidencias mientras escribes y búsquedas recientes en el dispositivo | `search-moderation`; web `recent-searches` |
| P9 | Privacidad | Consentimientos, preferencias, exportación de datos y solicitudes ARCO (LFPDPPP) | `privacy`, `hardening-v3` |

### Queda para después
- Mensajes directos
- Notificaciones en tiempo real (hoy se actualizan al entrar o volver a la pestaña)
- Bloquear usuarios
- Playlists o colecciones ("tableros" al estilo Pinterest)
- App nativa móvil
- Integración para escuchar la canción completa en Spotify, Apple Music, etc. (deep links)

## 3. Usuarios y roles

| Rol | Puede |
|-----|-------|
| **Usuario** | Todo lo de M1–M7 y M9 sobre su propia cuenta y su propio contenido |
| **Admin** | Lo mismo que un usuario, más moderación (M8): ocultar o borrar publicaciones de usuarios, suspender o reactivar usuarios (no a otros admins ni a devs), gestionar el catálogo de géneros |
| **Dev** | Todo lo que puede un Admin, más: moderar a admins y a otros devs, cambiar roles y acceso técnico: ver logs y errores, cargar datos de prueba, activar funciones experimentales |

- Un usuario nuevo siempre se registra con el rol **Usuario**.
- **No se puede usar la app sin cuenta**: sin sesión solo se ven las páginas de inicio de sesión y registro.
- Los roles Admin y Dev solo se asignan desde la base de datos o desde el panel de admin, nunca desde la app.

## 4. Historias de usuario

**HU-01 · Publicar una canción**
*Como usuario quiero subir una canción con una foto y una descripción para compartir música que me gusta.*
- Busco la canción por nombre o artista; la búsqueda la resuelve el proveedor de música.
- Elijo un resultado. Se guardan el título, el artista, la portada del álbum y el ID de la pista.
- Puedo subir una foto propia; si no subo ninguna, se usa la portada del álbum.
- Escribo una descripción (máximo 280 caracteres), elijo un género y, de forma opcional, etiquetas.
- Elijo la visibilidad: pública, solo seguidores, un grupo guardado (por ejemplo, "Amigos cercanos") o personalizada (ver §5.2).
- Antes de publicar puedo escuchar la preview.

**HU-02 · Descubrir música en el feed**
*Como usuario quiero ver un feed con publicaciones de música de gente que no conozco para descubrir música nueva.*
- El feed muestra publicaciones visibles para mí, de cualquier usuario, de las más recientes a las más antiguas.
- Se carga por páginas al hacer scroll (scroll infinito).
- Puedo filtrar por género y buscar por canción, artista o etiqueta.
- Al pulsar play escucho la preview, que sigue sonando aunque haga scroll o cambie de página.

**HU-03 · Editar mi perfil**
*Como usuario quiero personalizar mi perfil para que refleje mi gusto musical.*
- Puedo cambiar la foto, la portada, el nombre, el usuario (único), la bio, los géneros favoritos y el color de acento.

**HU-04 · Perfil privado**
*Como usuario quiero hacer mi perfil privado para que solo las personas que yo apruebe vean mi contenido.*
- Si mi perfil es privado, quien quiera seguirme envía una solicitud que yo acepto o rechazo.
- Mientras no me sigan con una solicitud aceptada, solo ven mi foto, mi nombre, mi usuario y mi bio.

**HU-05 · Registrarme e iniciar sesión**
*Como visitante quiero crear una cuenta con mi email o con Google para usar la app.*
- **Con email y contraseña:** al registrarme recibo un correo de verificación. Hasta que no confirmo, no puedo publicar ni ver el feed.
- **Con Google:** inicio sesión con un clic y entro directo, sin correo de verificación (Google ya verifica el email).
- **Correo de bienvenida:** al terminar el registro (con Google en ese momento; con email, después de verificar) recibo **un solo correo** con la bienvenida y los enlaces a los **Términos de uso** y a la **Política de privacidad**.
- Para registrarme tengo que aceptar los Términos y la Política de privacidad (casilla en el registro). Se guarda la fecha y la versión aceptada.
- En el primer inicio de sesión elijo mi nombre de usuario antes de entrar al feed.

**HU-06 · Amigos cercanos y grupos**
*Como usuario quiero guardar grupos de personas para compartir algunas publicaciones solo con ellas.*
- Todo usuario tiene un grupo **"Amigos cercanos"** creado por defecto, y puede crear más grupos con el nombre que quiera.
- Solo puedo añadir a un grupo a personas que me siguen.
- Los miembros de un grupo no saben que están en él ni ven sus otros miembros.
- Si saco a alguien de un grupo, deja de ver de inmediato las publicaciones compartidas con ese grupo.

**HU-07 · Moderar (Admin y Dev)**
*Como admin quiero revisar los reportes para mantener la plataforma limpia.*
- Veo la lista de reportes pendientes, puedo ocultar o borrar la publicación y puedo suspender al usuario.

## 5. Reglas de negocio

### 5.1 Audio
- **No se suben archivos de audio.** Todas las canciones vienen de un proveedor autorizado, que entrega la preview oficial.
- La duración y el formato son los que da el proveedor (normalmente unos **30 segundos en MP3**).
- Guardamos el **ID de la pista del proveedor**, no el audio. Si el enlace de la preview caduca, pedimos uno nuevo al reproducir.
- Cada publicación muestra la atribución al proveedor que exijan sus términos (por ejemplo, el logo y un enlace a la pista).

### 5.2 Visibilidad y privacidad
Cada publicación tiene uno de estos niveles de visibilidad:

| Visibilidad | Quién la ve |
|-------------|-------------|
| `publica` | Cualquier usuario con sesión iniciada (si el perfil del autor es público) |
| `seguidores` | Solo los seguidores aceptados |
| `grupo` | Solo los miembros de un grupo guardado del autor (por ejemplo, "Amigos cercanos") |
| `personalizada` | Solo una lista de usuarios elegidos (*incluir*) **o** "todos excepto" una lista (*excluir*): cualquiera si el perfil es público, o los seguidores si es privado |

Reglas:
1. **Perfil privado** → sus publicaciones **nunca** aparecen en el feed general ni en búsquedas de quien no lo sigue. Son, como mucho, para seguidores aceptados, aunque estén marcadas como públicas.
2. El autor siempre ve la publicación. Los admins y devs ven el contenido no público solo si fue reportado (ver [DISENO_BD.md](DISENO_BD.md) §5).
3. Si un perfil pasa de público a privado, las publicaciones dejan de verse en el feed de los no seguidores **de inmediato**.
4. Si alguien deja de seguir al autor (o el autor lo elimina como seguidor), sale también de sus grupos.
5. Las reglas se aplican **en la base de datos** (Row Level Security), no solo en la interfaz.

### 5.3 Otras reglas
- El nombre de usuario es único, de 3 a 30 caracteres (`a-z`, `0-9`, `_`, `.`).
- Las imágenes se comprimen en el navegador antes de subirlas: máximo unos 1600 px y unos 300 KB.
- Una publicación oculta por moderación solo la ven su autor, los admins y los devs.
- Un usuario suspendido no puede iniciar sesión y sus publicaciones dejan de verse.

## 6. Proveedor de música (preview)

**Restricción:** tiene que ser gratis, sin tarjeta, y con previews legales.

| Opción | Preview | Costo | Notas | Veredicto |
|--------|---------|-------|-------|-----------|
| **Deezer API** | 30 s MP3 | Gratis, sin clave para búsqueda | Sin CORS → hay que llamarla desde el servidor. Las URLs de preview caducan | ✅ **Principal** |
| **iTunes Search API** | 30 s AAC | Gratis, sin clave | Límite de unas 20 peticiones por minuto. Buen respaldo | ✅ Respaldo |
| Spotify Web API | Ya no da previews a las apps nuevas | Gratis | Retiró `preview_url` en 2024 | ❌ |
| YouTube | Video completo | Gratis con cuota | Hay que usar el reproductor embebido; no encaja con un reproductor propio | ❌ para el MVP |

**Diseño:** una capa propia `MusicProvider` con `search(q)` y `getPreview(id)`, para poder cambiar de proveedor sin tocar el resto de la app. La publicación guarda `provider` + `provider_track_id`.

> ⚠️ **Tarea previa (spike, 1 día):** confirmar los términos de uso actuales de Deezer e iTunes (uso permitido, atribución, caché de metadatos) antes de construir el módulo M4.

## 7. Requerimientos no funcionales

Actualizados el 16/12/2026 para reflejar la implementación real. Cada uno con su método de verificación.

| ID | Área | Requerimiento | Cómo se verifica |
|----|------|---------------|------------------|
| RNF-01 | Plataforma | Web responsive, *mobile-first*, usable desde 360 px de ancho | Revisión visual en 390 px y 1440 px antes de cada entrega |
| RNF-02 | Escala | Menos de 10 000 usuarios registrados | Estrés con 1 000 usuarios y 10 000 posts (`load.stress.ts`, `v3.stress.ts`) |
| RNF-03 | Rendimiento (servidor) | Consultas principales (feed, post, perfil, comentarios, búsqueda) por debajo de su límite en el estrés (300–400 ms con volumen del MVP) | `npm run test:stress -w @sonora/api` |
| RNF-04 | Rendimiento (web) | LCP < 2,5 s en móvil (4G) en la portada y el feed | Lighthouse en modo móvil sobre producción (pendiente de registrar la medida) |
| RNF-05 | Presupuesto | Capas gratuitas o de bajo coste (Vercel, Railway, dominio propio) | Revisión de la factura mensual |
| RNF-06 | Seguridad | Autenticación con Better Auth (contraseña con comprobación de filtraciones, Google, passkeys, MFA); privacidad decidida en la BD con reglas SQL (`can_view_post`, `can_view_profile`); rol de BD de mínimo privilegio; ningún secreto en el cliente | `tests/security/*`, `db/tests/rules_smoke.sql`, CodeQL |
| RNF-07 | Disponibilidad y datos | Copia diaria de la BD con 14 días de retención; restauración ensayada | `tests/core/backup.test.ts`, `CONFIGURACION.md §7.3` |
| RNF-08 | Accesibilidad | Contraste AA, navegación con teclado y controles con etiqueta (WCAG 2.2 AA) | Revisión manual; prueba automática pendiente (ver `AUDITORIA_NORMAS.md`) |
| RNF-09 | Idioma | Español | Revisión de textos |
| RNF-10 | Privacidad | LFPDPPP: aviso, consentimiento, ARCO en 20 días hábiles, exportación completa | `privacy.test.ts`, `hardening-v3.test.ts` |
| RNF-11 | Atribución | Todo lo que suena muestra su proveedor y enlaza a la canción completa | Revisión visual; `PROVEEDORES.md` |

## 8. Stack propuesto

> **Stack elegido:** ver **[STACK.md](STACK.md)** (Next.js + TypeScript, PostgreSQL con migraciones SQL + Kysely, Tailwind + shadcn/ui).
>
> **Decisión:** primero se desarrolló en local. **Alojamiento elegido:** la web en Vercel y la API, el worker, Postgres y el almacenamiento en Railway; correo con Resend. Ver [ARQUITECTURA.md](ARQUITECTURA.md) y [CONFIGURACION.md](CONFIGURACION.md). La tabla de abajo era la opción de referencia inicial (con Supabase) y se descartó.


| Pieza | Servicio | Límite gratuito relevante |
|-------|----------|---------------------------|
| Frontend + API | **Next.js** en **Vercel Hobby** | Solo uso no comercial; suficiente para una demo |
| Base de datos y auth | **Supabase Free** (Postgres) | 500 MB de BD y 50 000 usuarios activos al mes. **El proyecto se pausa tras 7 días sin uso** |
| Imágenes | **Supabase Storage** | 1 GB → unas 3 000–5 000 fotos comprimidas |
| Música | Deezer API (+ iTunes como respaldo) | Gratis |
| Login con Google | Google OAuth vía Supabase Auth | Gratis. Hay que crear un proyecto en Google Cloud Console |
| Correos (verificación, bienvenida, recuperar contraseña) | SMTP propio con **Resend Free** o **Brevo Free** conectado a Supabase | El correo integrado de Supabase solo envía unos pocos correos por hora y no sirve para usuarios reales. Resend ≈ 100 al día; Brevo ≈ 300 al día |

### Dominio
Se usa el dominio que ya existe, **`kikisait0.me`** (Namecheap, DNS de Namecheap):

| Uso | Registro | Estado |
|-----|----------|--------|
| App web | `sonora.kikisait0.me` → Vercel (CNAME) | ✅ En uso. (`musica.kikisait0.me` es de otro proyecto y no se toca) |
| Envío de correos | `notificaciones@kikisait0.me`, enviado vía Resend desde el subdominio `send.kikisait0.me` | ✅ Configurado (SPF, DKIM y DMARC) |

- Los registros de Resend (MX y SPF en `send`, DKIM y DMARC) ya están puestos. Los otros subdominios (`see`, `apisee`, `auth`, `reports`, `benchmarking`) son de otros proyectos y no se tocan.
- ⚠️ **El dominio vence el 04/03/2027 y tiene la renovación automática desactivada.** Hay que renovarlo antes de esa fecha o la app y los correos dejarán de funcionar. Renovar un `.me` cuesta dinero, así que es el único gasto previsto del proyecto.

Riesgos de los planes gratuitos:
- Railway da un crédito mensual: si se agota, la API se detiene hasta el mes siguiente o hasta pasar a un plan de pago.
- Si algún día hay monetización, Vercel Hobby deja de ser válido (uso no comercial).
- La clave de GIPHY empieza en modo Beta (unas 100 búsquedas por hora); con más uso hay que pedir la de producción.

## 9. Modelo de datos preliminar

> El diseño detallado y vigente está en **[DISENO_BD.md](DISENO_BD.md)**. El esquema de abajo es el borrador inicial.

**Base de datos:** ✅ **solo PostgreSQL**. Para el MVP, las recomendaciones usan tablas de afinidad; `pgvector` queda para más adelante.
- Toda la app usa una sola base de datos, que es la fuente de verdad de los datos y de la privacidad.
- "Personas que quizá conozcas" se resuelve con consultas SQL de 2 saltos sobre `follows`: seguidos de mis seguidos y seguidores en común, más gustos parecidos.
- "Para ti" combina similitud de gustos (afinidad por género y artista), likes de usuarios parecidos, autores que sigo y cuánto tiempo tiene cada post. Siempre se filtra con `can_view_post`.
- La lógica de recomendaciones vive en un **servicio de recomendaciones** propio. Si algún día hace falta, se le puede conectar una BD de grafos (por ejemplo, Neo4j) sin tocar el resto de la app.

```
profiles        (id = auth.users.id, username UNIQUE, display_name, bio, avatar_url,
                 banner_url, accent_color, favorite_genres[], is_private, role
                 ['user'|'admin'|'dev'], status ['active'|'suspended'],
                 terms_version, terms_accepted_at, welcome_email_sent_at, created_at)
genres          (id, name UNIQUE, slug)
posts           (id, author_id → profiles, provider ['deezer'|'itunes'], provider_track_id,
                 track_title, track_artist, album_cover_url, image_url, description,
                 genre_id → genres, visibility ['publica'|'seguidores'|'grupo'|'personalizada'],
                 audience_group_id → audience_groups NULL,      -- para 'grupo'
                 audience_mode ['incluir'|'excluir'] NULL, is_hidden, created_at)
post_audience   (post_id → posts, user_id → profiles)          -- lista para 'personalizada'
audience_groups (id, owner_id → profiles, name, is_close_friends, created_at)
                                                                -- "Amigos cercanos" se crea al registrarse
audience_group_members (group_id → audience_groups, member_id → profiles, added_at)
tags            (id, name UNIQUE)
post_tags       (post_id, tag_id)
follows         (follower_id, following_id, status ['pendiente'|'aceptado'], created_at)
likes           (user_id, post_id, created_at)
reports         (id, reporter_id, post_id NULL, user_id NULL, reason, status
                 ['pendiente'|'resuelto'|'descartado'], resolved_by, created_at)
```

La visibilidad se resuelve con una función SQL `can_view_post(viewer, post)` que usan las políticas RLS y la consulta del feed.

## 10. Decisiones tomadas y pendientes

| # | Tema | Decisión |
|---|------|----------|
| 1 | Rol Dev | ✅ Puede moderar, igual que un Admin, y además tiene acceso técnico |
| 2 | Visibilidad personalizada | ✅ Grupos guardados ("Amigos cercanos" por defecto, más los que cree el usuario) y también listas sueltas para incluir o excluir |
| 3 | Perfil privado | ✅ Sus publicaciones nunca aparecen en el feed general |
| 4 | Acceso sin cuenta | ✅ No. Hay que registrarse para ver el feed. Sin sesión se ve la presentación de Sonora |
| 5 | Registro | ✅ Google y email + contraseña con correo de verificación |
| 6 | Bloquear usuarios | ✅ Fuera del MVP |
| 7 | Correo con Google | ✅ Sin verificación. Llega un correo de bienvenida con los Términos de uso y la Política de privacidad |
| 8 | Dominio | ✅ `kikisait0.me` (ver §8). La app en `sonora.kikisait0.me` |
| 9 | Subdominio `musica` | ✅ Es de otro proyecto («soa-frontend-music»); Sonora usa `sonora` |
| 10 | Menciones | ✅ Solo entre personas que se siguen mutuamente, en publicaciones y comentarios |
| 11 | Insignias y permisos | ✅ Las insignias son decorativas; moderar es un rol que se da con una invitación que la persona acepta |

## 11. Siguientes pasos

Lo planeado al inicio (términos y privacidad, proveedor de música, BD con `can_view_post`, módulos M1–M11) está hecho. Pendiente:
1. **Renovar el dominio antes del 04/03/2027** (la renovación automática está desactivada).
2. Crear los buzones `privacidad@` y `soporte@` y poner el domicilio completo en el aviso de privacidad.
3. Pedir la clave de producción de GIPHY si el uso crece.
4. Valorar una licencia de letras (Musixmatch) si Sonora crece (ver [PROVEEDORES.md](PROVEEDORES.md)).

### Funciones añadidas en Sonora v3

Pruebas: `apps/api/tests/modules/sonora-v3.test.ts` y `hardening-v3.test.ts`, estrés en `tests/stress/v3.stress.ts`.

- RF-v3.1 Elegir la tipografía del texto de una publicación, de las notas y encabezados del Space y del nombre del perfil (catálogo de 8).
- RF-v3.2 Enlaces cortos y aleatorios para publicaciones (`/p/<código>`) y limpios para perfiles (`/@usuario`).
- RF-v3.3 Dar una «nota» (me gusta) a un comentario, con sonido breve y aviso al autor.
- RF-v3.4 Escuchar la canción del estado de otra persona en un modal con portada y línea de reproducción.
- RF-v3.5 Compartir el perfil propio o ajeno: tarjeta con fondos, enlace y redes.
- RF-v3.6 Sincronizar la letra con el fragmento de 30 s escuchándolo y ajustando su posición dentro de la canción.
- RF-v3.7 Lucir una insignia propia como sticker de una publicación.
- RF-v3.8 Personalizar el fondo del perfil con degradado, foto, vídeo o GIF difuminados.
