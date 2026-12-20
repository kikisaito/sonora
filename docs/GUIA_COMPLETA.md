# Sonora: guía completa del proyecto

> Versión 3.14.1, 20 de diciembre de 2026.
>
> Este documento reúne en un solo lugar todo lo que hace falta para entender, ejecutar, mantener y defender Sonora: qué es, con qué lenguajes está hecho, cómo está organizado, cómo está desplegado, qué hace cada parte del código (backend, frontend y base de datos), qué pasa si algo falla, cómo podría atacarse y qué lo protege, cómo correrlo en tu máquina, cómo se usan Docker y las migraciones, y qué endurecimientos y optimizaciones se aplicaron.
>
> Los diagramas están escritos en Mermaid: GitHub, VS Code y el PDF que acompaña a este documento los dibujan.

## Índice

1. [Cómo leer este documento](#1-cómo-leer-este-documento)
2. [Introducción a Sonora](#2-introducción-a-sonora)
3. [Los lenguajes del proyecto](#3-los-lenguajes-del-proyecto)
4. [Arquitectura y cómo se razonó](#4-arquitectura-y-cómo-se-razonó)
5. [Infraestructura y servicios desplegados](#5-infraestructura-y-servicios-desplegados)
6. [Backend: la API](#6-backend-la-api)
7. [Backend: los módulos, función por función](#7-backend-los-módulos-función-por-función)
8. [Backend: el worker y las tareas programadas](#8-backend-el-worker-y-las-tareas-programadas)
9. [La base de datos](#9-la-base-de-datos)
10. [Migraciones: qué son y cómo se hacen](#10-migraciones-qué-son-y-cómo-se-hacen)
11. [Frontend: la web](#11-frontend-la-web)
12. [Docker: para qué se usa y cómo](#12-docker-para-qué-se-usa-y-cómo)
13. [Guía: correr Sonora en tu propia máquina](#13-guía-correr-sonora-en-tu-propia-máquina)
14. [Dependencias](#14-dependencias)
15. [Seguridad: cómo podría vulnerarse y qué lo impide](#15-seguridad-cómo-podría-vulnerarse-y-qué-lo-impide)
16. [Endurecimiento aplicado (hardening)](#16-endurecimiento-aplicado-hardening)
17. [Optimizaciones](#17-optimizaciones)
18. [Pruebas y calidad](#18-pruebas-y-calidad)
19. [Riesgos pendientes y mejoras posibles](#19-riesgos-pendientes-y-mejoras-posibles)
20. [Glosario](#20-glosario)

---

## 1. Cómo leer este documento

| Si quieres… | Lee |
|---|---|
| Entender qué es Sonora sin entrar en el código | 2 y 4 |
| Saber con qué está hecho y por qué | 3, 4 y 14 |
| Saber dónde vive en internet y qué cuesta que funcione | 5 |
| Modificar o revisar el código del servidor | 6, 7, 8 y 9 |
| Modificar la interfaz | 11 |
| Ejecutarlo en tu equipo | 12 y 13 |
| Cambiar la base de datos | 9 y 10 |
| Auditar la seguridad | 15, 16 y 19 |
| Entender el rendimiento | 17 |

**Convenciones.** Las rutas de archivo como `src/server/...` o `db/...` son de `apps/api` salvo que se diga otra cosa. Las de la web empiezan por `apps/web/`. «Si falla» describe qué ve la persona usuaria y qué ocurre por dentro cuando esa pieza no funciona.

Otros documentos más específicos siguen existiendo y se enlazan donde corresponde: [ARQUITECTURA.md](ARQUITECTURA.md), [BACKEND.md](BACKEND.md), [DISENO_BD.md](DISENO_BD.md), [SEGURIDAD.md](SEGURIDAD.md), [RENDIMIENTO_Y_ESTRES.md](RENDIMIENTO_Y_ESTRES.md), [CONFIGURACION.md](CONFIGURACION.md), [MIGRACION.md](MIGRACION.md) y [PROVEEDORES.md](PROVEEDORES.md).

---

## 2. Introducción a Sonora

### 2.1 Qué es

Sonora es una **red social para descubrir música a través de lo que comparte la gente**. En lugar de seguir a artistas o listas automáticas, sigues a personas, y cada publicación es una canción acompañada de algo propio: una foto, un vídeo corto o un GIF, y un dato o comentario.

Está en producción en **https://sonora.kikisait0.me**. Es un proyecto académico de la Universidad Politécnica de Chiapas, construido como un producto real: con cuentas verificadas, privacidad, moderación, cumplimiento de la ley mexicana de datos personales (LFPDPPP) y pruebas de seguridad.

### 2.2 Qué puede hacer una persona

```mermaid
flowchart LR
  R["Registrarse<br/>correo o Google"] --> O["Onboarding<br/>@usuario, 3 géneros, términos"]
  O --> I["Inicio<br/>Para ti y Siguiendo"]
  I --> E["Explorar<br/>lienzo infinito de portadas"]
  I --> P["Publicar<br/>canción + foto, vídeo o GIF + dato"]
  I --> PE["Perfil y Space<br/>mosaico personal"]
  P --> C["Conversar<br/>comentarios, respuestas, menciones"]
  I --> B["Biblioteca<br/>me gusta, guardados, descubrimientos"]
  I --> N["Avisos"]
```

| Función | Qué hace |
|---|---|
| Publicar | Busca una canción (Deezer o iTunes), elige desde qué segundo suena su fragmento de 30 s, añade hasta 10 fotos, vídeos o GIF, un texto con #hashtags y @menciones, la línea de la letra donde empieza, el estilo de la tarjeta y quién la puede ver |
| Escuchar | Fragmentos de 30 s con un reproductor que no se corta al cambiar de pantalla. Alternativa: el reproductor oficial del proveedor (modo `embed`) |
| Inicio | «Para ti» (recomendado según tus gustos y los de gente parecida) y «Siguiendo» (orden cronológico) |
| Explorar | Un lienzo infinito de portadas que se arrastra y se acerca. Filtra por género y por color de portada; tiene un modo en el que suena lo que queda en el centro |
| Conversar | Comentarios con texto o GIF, respuestas de un nivel, @menciones, «nota» (un me gusta con sonido) |
| Perfil y Space | Foto, portada, nombre con tipografía propia, fondo, insignias y un mosaico de canciones, álbumes, artistas, fotos, vídeos y notas que se ordena arrastrando |
| Biblioteca | Me gusta, guardados, papelera de 30 días y «nuevos descubrimientos» (canciones que te gustaron de otras personas) |
| Privacidad | Perfil privado, visibilidad por publicación (todos, seguidores, un grupo, una lista de personas o solo tú), descarga de tus datos, derechos ARCO y oposición a las recomendaciones |
| Moderación | Reportes, panel del equipo con verificación en dos pasos obligatoria y registro de auditoría que no se puede borrar |

### 2.3 Las tres piezas, en una frase cada una

- **La web** (`apps/web`) dibuja las pantallas. No guarda ni decide nada: todo lo pide a la API.
- **La API** (`apps/api`) es la única que toca los datos. Recibe peticiones HTTP, aplica las reglas y responde JSON. Junto a ella corre el **worker**, que hace tareas en segundo plano.
- **La base de datos** (PostgreSQL) guarda todo y, además, **decide la privacidad**: aunque el código de la API tuviera un error, una consulta nunca devolvería una publicación que no puedes ver.

---

## 3. Los lenguajes del proyecto

Sonora usa pocos lenguajes y cada uno tiene una razón clara.

| Lenguaje | Dónde | Para qué | Por qué este y no otro |
|---|---|---|---|
| **TypeScript** | Todo `apps/` y `packages/` | Lógica del servidor, interfaz, pruebas, scripts | Un solo lenguaje en web y API, tipos compartidos entre las dos (el contrato) y errores detectados al compilar |
| **TSX (React)** | `apps/web/src/**/*.tsx` | Componentes de la interfaz | Es TypeScript con etiquetas tipo HTML; Next.js y React lo usan de forma nativa |
| **SQL y PL/pgSQL** | `apps/api/db/migrations/*.sql` | Tablas, índices, reglas de privacidad, triggers | Las reglas importantes viven en la BD; Postgres las aplica siempre, venga de donde venga la consulta |
| **CSS (Tailwind v4)** | `apps/web/src/app/globals.css` y clases en los componentes | Estilo visual «Vidrio», animaciones | Clases utilitarias junto al marcado, tokens de diseño en variables CSS |
| **Bash** | `scripts/*.sh`, `deploy/*.sh` | Migraciones dentro de Docker, copias de seguridad | Funciona igual en Linux, macOS y Git Bash de Windows |
| **YAML** | `docker-compose.yml`, `.github/workflows/*.yml`, `.github/dependabot.yml` | Infraestructura local y CI | Es el formato que esperan Docker Compose y GitHub Actions |
| **Dockerfile** | `apps/api/Dockerfile`, `apps/web/Dockerfile` | Imágenes de producción | Receta reproducible de cómo se construye y arranca cada servicio |
| **JSON** | `package.json`, `tsconfig.json` | Dependencias y configuración | Estándar de Node.js |
| **Markdown + Mermaid** | `docs/`, `README.md`, `AGENTS.md` | Documentación y diagramas | Se lee en GitHub y se convierte a PDF |

### 3.1 TypeScript en dos minutos

TypeScript es JavaScript con **tipos**: le dices qué forma tienen los datos y el compilador te avisa si los usas mal. El ejemplo real de `src/server/core/viewer.ts`:

```ts
export type Role = "user" | "admin" | "dev";

/** Quién hace la petición. */
export interface Viewer {
  id: string;
  role: Role;
  onboarded: boolean; // ya eligió @usuario y géneros
  mfa?: boolean;      // tiene la verificación en dos pasos
}

export function isStaff(v: Viewer): boolean {
  return v.role === "admin" || v.role === "dev";
}
```

Si alguien escribiera `isStaff({ id: "x", role: "moderador" })`, el proyecto **no compilaría**: `"moderador"` no es un `Role`. Así, muchos errores se cortan antes de ejecutar nada.

Tres ideas que aparecen en todo el código:

- **`async` / `await`**: casi todo habla con la red o la BD, que tardan. `await` espera el resultado sin bloquear el servidor.
- **Zod**: los tipos de TypeScript desaparecen al ejecutar, así que lo que llega de fuera (formularios, JSON) se valida con esquemas Zod, que comprueban de verdad.
- **Módulos**: cada archivo exporta lo que ofrece (`export function ...`) y los demás lo importan.

### 3.2 SQL y PL/pgSQL en dos minutos

SQL es el lenguaje para consultar y modificar la base de datos. PL/pgSQL es el lenguaje de programación de Postgres para funciones y **triggers** (código que se ejecuta solo cuando ocurre algo en una tabla).

```sql
-- Una tabla (de la migración 41): el color dominante de cada portada
CREATE TABLE post_colors (
  post_id    uuid PRIMARY KEY REFERENCES posts (id) ON DELETE CASCADE,
  hex        text CHECK (hex ~ '^#[0-9a-f]{6}$'),
  hue        smallint CHECK (hue BETWEEN 0 AND 359),
  checked_at timestamptz NOT NULL DEFAULT now()
);
```

- `REFERENCES posts (id) ON DELETE CASCADE`: si se borra la publicación, su color se borra solo.
- `CHECK (...)`: la BD rechaza un color mal escrito aunque el código tuviera un error.

En la API las consultas se escriben con **Kysely**, que genera SQL con tipos:

```ts
const recent = await db()
  .selectFrom("feed_sessions")
  .select("id")
  .where("user_id", "=", viewer.id)   // viaja como parámetro, nunca pegado al texto
  .executeTakeFirst();
```

### 3.3 React y TSX en dos minutos

Una pantalla es una función que devuelve lo que se dibuja. Cuando cambia su estado, React vuelve a dibujar solo lo necesario.

```tsx
function BotonMeGusta({ liked, onToggle }: { liked: boolean; onToggle: () => void }) {
  return (
    <button aria-pressed={liked} onClick={onToggle} className="rounded-full bg-white/10 px-4">
      {liked ? "Te gusta" : "Me gusta"}
    </button>
  );
}
```

Las clases (`rounded-full bg-white/10 px-4`) son de **Tailwind CSS**: cada una aplica una regla de estilo concreta.

---

## 4. Arquitectura y cómo se razonó

### 4.1 Visión general

```mermaid
flowchart LR
  U([Navegador]) -->|HTTPS| W["Web<br/>apps/web · Next.js"]
  W -->|"/api/* reenviado"| A["API<br/>apps/api · Next.js solo /api"]
  A --> PG[("PostgreSQL<br/>datos + reglas")]
  A --> S3[("Almacenamiento S3<br/>fotos y vídeos")]
  A --> EXT["Deezer · iTunes · GIPHY<br/>LRCLIB · Resend · Google"]
  K["Worker<br/>pg-boss"] --> PG
  K --> S3
  U -.->|audio de la vista previa| CDN[CDN del proveedor]
  C{{"@sonora/contracts<br/>solo tipos"}} -.-> W
  C -.-> A
```

El código es un **monorepo**: un solo repositorio con tres paquetes que se instalan juntos (`npm install` en la raíz) pero se despliegan por separado.

| Paquete | Qué es | Tecnología |
|---|---|---|
| `apps/api` | API HTTP (91 rutas) y worker. **Único dueño de los datos** | Next.js (solo rutas `/api`), Kysely, Better Auth, Zod, sharp, pg-boss |
| `apps/web` | Interfaz. Solo pantallas | Next.js 16, React 19, TanStack Query, Zustand, Tailwind v4, Radix/shadcn |
| `packages/contracts` | El contrato HTTP: solo tipos TypeScript | TypeScript |

### 4.2 La regla de dependencias

```mermaid
flowchart LR
  WEB["@sonora/web"] --> CON["@sonora/contracts"]
  API["@sonora/api"] --> CON
  WEB -. prohibido .-x API
```

- **La web nunca importa nada de la API**: ni SQL, ni Kysely, ni código de `src/server`. ESLint lo impide (`apps/web/eslint.config.mjs`) y el CI falla si alguien lo intenta.
- **La API comprueba en compilación que cumple el contrato** (`src/server/http/contract.ts`): si un módulo cambia la forma de lo que devuelve y deja de encajar con `@sonora/contracts`, `npm run typecheck` falla.

**Por qué.** Si la web pudiera importar código del servidor, tarde o temprano una consulta a la BD o un secreto acabaría en el navegador. Con la frontera, lo peor que puede pasar en la web es mostrar mal algo que la API ya decidió que podías ver.

### 4.3 Capas de la API

```mermaid
flowchart TB
  P["proxy.ts<br/>CORS · tamaño del cuerpo · límite por IP · 404 fuera de /api"]
  R["app/api/**/route.ts<br/>una línea: route(acceso, caso de uso)"]
  RT["http/route.ts<br/>sesión → Viewer · CSRF · errores seguros · no-store"]
  M["modules/&lt;módulo&gt;/index.ts<br/>reglas de negocio + Zod + Kysely"]
  CO["core/<br/>env · db · errores · límites · logs · texto · paginación"]
  DB[("PostgreSQL<br/>can_view_post · triggers")]
  W["worker/<br/>tareas programadas"]
  P --> R --> RT --> M --> CO --> DB
  W --> M
```

Cada capa solo conoce a la de abajo. Una ruta HTTP es literalmente una línea:

```ts
// apps/api/src/app/api/posts/[id]/like/route.ts
export const POST = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await like(viewer!, params.id);
  return { ok: true };
});
```

### 4.4 Recorrido de una petición

Ejemplo: dar me gusta a una publicación desde el móvil.

```mermaid
sequenceDiagram
  participant N as Navegador
  participant V as Web (Vercel)
  participant PX as API: proxy.ts
  participant RT as route()
  participant AU as auth.getViewer
  participant IN as interactions.like
  participant DB as PostgreSQL
  N->>V: POST /api/posts/abc/like (cookie, Origin)
  V->>PX: reenvía a Railway
  PX->>PX: ¿cuerpo < 1 MB? ¿IP bajo su límite?
  PX->>RT: continúa
  RT->>RT: ¿Origin = la web? (CSRF)
  RT->>AU: cookie → sesión
  AU->>DB: usuario activo, verificado, onboarding
  AU-->>RT: Viewer
  RT->>IN: like(viewer, "abc")
  IN->>DB: rateLimit("interaction")
  IN->>DB: INSERT INTO likes ... (si can_view_post)
  DB->>DB: triggers: cuenta activa, contador, aviso, descubrimiento
  DB-->>IN: ok
  IN-->>RT: ok
  RT-->>N: 201 {"ok":true} (no-store)
```

### 4.5 Decisiones de diseño y por qué

| Decisión | Alternativas | Por qué se eligió |
|---|---|---|
| TypeScript en todo el proyecto | Rust, Java, Python en el backend | El trabajo depende de la BD y de la red, no de la CPU. Un solo lenguaje permite compartir tipos y avanzar rápido; Rust no habría hecho la app más rápida |
| Web y API separadas | Una sola app Next.js | Al principio era una sola. Se separó para que ningún dato ni secreto pueda llegar al navegador por un import descuidado y para desplegar cada parte donde mejor encaja |
| Privacidad en SQL (`can_view_post`) | Comprobar en TypeScript | Una regla en un solo sitio que se aplica a toda consulta. Reimplementarla en cada pantalla garantiza que alguna se olvide |
| Migraciones en SQL puro con dbmate | Prisma, Drizzle | El diseño usa triggers, funciones y particiones que esas herramientas manejan mal. Con SQL puro hay una sola fuente de verdad |
| Kysely para consultas | ORM completo | Escribe SQL con tipos sin esconderlo; los tipos se generan de la BD real |
| pg-boss para tareas | Redis + BullMQ | La cola vive en la misma Postgres: una pieza menos que mantener y pagar |
| Better Auth | Auth.js, Clerk, hecho a mano | Guarda todo en nuestra Postgres, trae MFA y passkeys y no depende de un servicio de pago |
| Paginación por cursor | `OFFSET` | `OFFSET` se vuelve lento con muchas filas y repite o salta elementos si llega contenido nuevo mientras bajas |
| Proveedores detrás de interfaces (`MusicProvider`, `mail`, `media`) | Llamar al proveedor directamente | Cambiar Deezer por otro, o Resend por SMTP, no toca los casos de uso |
| Un módulo dueño por tabla | Capa de repositorios genérica | Con 21 módulos, la regla «nadie escribe en mis tablas» ya da el aislamiento sin duplicar cada consulta |

---

## 5. Infraestructura y servicios desplegados

### 5.1 Mapa de producción

```mermaid
flowchart TB
  subgraph Internet
    U(["Navegador<br/>sonora.kikisait0.me"])
  end
  subgraph Namecheap
    DNS["DNS kikisait0.me<br/>CNAME sonora → Vercel<br/>registros de Resend"]
  end
  subgraph Vercel
    WEB["Proyecto sonora-musica<br/>web Next.js + proxy /api/*"]
  end
  subgraph Railway["Railway (proyecto ethicode)"]
    API["sonora-api<br/>Next.js, puerto 4000"]
    WK["sonora-worker<br/>pg-boss + migraciones"]
    PG[("Postgres")]
    BK[("Bucket S3<br/>fotos, vídeos, copias")]
  end
  subgraph Terceros
    RS[Resend<br/>correo]
    GO[Google<br/>inicio de sesión]
    DZ[Deezer / iTunes<br/>catálogo y previews]
    GI[GIPHY]
    LR[LRCLIB<br/>letras]
    HI[Have I Been Pwned<br/>contraseñas filtradas]
  end
  subgraph GitHub
    GH["Repositorio + Actions<br/>CI, CodeQL, Dependabot"]
  end
  U --> DNS --> WEB
  WEB -->|"/api/*"| API
  API --> PG
  API --> BK
  WK --> PG
  WK --> BK
  API --> RS & GO & DZ & GI & LR & HI
  GH -->|push a main| WEB
  GH -.->|despliegue| API & WK
```

### 5.2 Cada servicio: para qué, cómo se usa y qué pasa si falla

| Servicio | Para qué | Cómo lo usa Sonora | Si falla |
|---|---|---|---|
| **Vercel** (proyecto `sonora-musica`) | Servir la web | Compila `apps/web` en cada push a `main`. Sirve las pantallas con CSP por petición y reenvía `/api/*` a Railway (`API_PROXY_URL`). Las direcciones `*.vercel.app` redirigen con 308 al dominio | La web no carga. Los datos siguen a salvo en Railway |
| **Railway: `sonora-api`** | La API | Imagen Docker de `apps/api/Dockerfile` (última etapa). Puerto 4000, comprobación de salud en `/api/health` | Las pantallas cargan pero muestran «No se pudo conectar» y botón de reintentar |
| **Railway: `sonora-worker`** | Tareas en segundo plano | Misma imagen, etapa `worker`. Antes de arrancar aplica las migraciones (`dbmate`), ajusta el rol de mínimo privilegio y asigna el staff | La app sigue funcionando; dejan de actualizarse recomendaciones, insignias, colores y limpiezas. Al volver, pg-boss retoma lo pendiente |
| **Railway: Postgres** | Todos los datos y las reglas | Solo accesible desde la red privada de Railway | Todo se detiene: la API responde 503. Hay copias cifradas diarias en el bucket |
| **Railway: bucket S3** | Fotos, vídeos y copias de la BD | Privado. La API firma URLs de 2 h para mostrar cada archivo | Las imágenes no se ven; el resto funciona |
| **Namecheap** | Dominio `kikisait0.me` y su DNS | `sonora` es un CNAME a Vercel; registros `send`, `resend._domainkey` y `_dmarc` para el correo. El mismo dominio aloja otros proyectos | Si el dominio caduca (vence el 04/03/2027, renovación automática desactivada) la web deja de resolverse y las passkeys dejan de servir |
| **Resend** | Enviar correos | API HTTP (Railway bloquea el puerto SMTP). Verificación, bienvenida y recuperación de contraseña | No llegan los correos: nadie nuevo puede verificar su cuenta. Un cortacircuitos evita que el fallo arrastre a la API |
| **Google Cloud (OAuth)** | «Continuar con Google» | Better Auth con `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` | El botón falla; el registro por correo sigue funcionando |
| **Deezer** (principal) e **iTunes** (respaldo) | Catálogo, portadas y fragmentos de 30 s | Búsqueda con caché de 5 min; si Deezer falla se prueba iTunes. El audio lo descarga el navegador directamente de su CDN | No se pueden publicar canciones nuevas; lo ya publicado suena mientras la URL de la preview no caduque |
| **GIPHY** | Buscar GIF | Solo con la clave en `GIPHY_API_KEY`; se guarda el id, nunca una URL que mande el cliente | Los botones de GIF desaparecen |
| **LRCLIB** | Letras sincronizadas | Se guarda la letra por canción; cada post solo muestra su fragmento. Se apaga con `LYRICS_ENABLED=false` | No se muestran letras |
| **Have I Been Pwned** | Rechazar contraseñas filtradas | Consulta por rangos (k-anonimato): solo sale un prefijo de 5 caracteres del hash | **Falla abierto**: se permite la contraseña; un tercero caído no impide registrarse |
| **GitHub** | Código, CI, análisis | Actions: tipos, lint, pruebas, reglas SQL y builds en cada push; CodeQL; Dependabot semanal. La rama `main` está protegida contra force push | Sin CI no hay red de seguridad, pero la app sigue funcionando |

### 5.3 El «mismo origen» y por qué importa

La web (Vercel) y la API (Railway) son dos servidores distintos, pero el navegador **solo ve uno**: `sonora.kikisait0.me`. Vercel reenvía todo lo que empieza por `/api/` a Railway.

```mermaid
sequenceDiagram
  participant N as Navegador
  participant V as sonora.kikisait0.me (Vercel)
  participant R as Railway (API)
  N->>V: GET /explorar
  V-->>N: HTML con CSP y nonce
  N->>V: GET /api/feed/explore (cookie)
  V->>R: reenvío con x-vercel-forwarded-for
  R-->>V: JSON
  V-->>N: JSON
```

**Por qué.** Si el navegador hablara directamente con `*.up.railway.app`, la cookie de sesión sería «de terceros» y muchos navegadores la bloquean. Con el reenvío, la cookie es de primera parte, `SameSite=Lax` funciona y CORS ni siquiera hace falta en producción.

**La IP real.** Detrás de dos saltos, la IP del visitante llega en `x-vercel-forwarded-for` (la pone Vercel y no deja que el cliente la invente) o en `x-real-ip`. Con ella funcionan los límites por IP. Ver `CLIENT_IP_HEADER` y `core/ip-guard.ts`.

### 5.4 Variables de entorno principales

| Variable | Dónde | Para qué | Si falta o es incorrecta |
|---|---|---|---|
| `DATABASE_URL` | API, worker | Conexión a Postgres | No arranca |
| `API_URL`, `WEB_URL` | API | Retornos de correos y Google, CORS, CSRF, passkeys | Correos con enlaces rotos; 403 «Origen no permitido» |
| `BETTER_AUTH_SECRET` | API | Firma de sesiones; base de las claves derivadas | En producción no arranca con uno corto o de ejemplo. **Si cambia, se cierran todas las sesiones y deja de funcionar el MFA** |
| `DATA_ENCRYPTION_KEY` (+ `_PREVIOUS`) | API | Cifrado AES-256 de IP y solicitudes ARCO | Sin ella se deriva de `BETTER_AUTH_SECRET`. Si se pierde, lo cifrado no se puede leer |
| `BACKUP_ENCRYPTION_KEY` | Worker | Cifrado de las copias de la BD | Sin ella, las copias no se pueden abrir |
| `S3_*` | API, worker | Almacenamiento | No se pueden subir ni ver imágenes |
| `RESEND_API_KEY` o `SMTP_*`, `MAIL_FROM` | API | Correo | No llegan los correos |
| `GOOGLE_CLIENT_ID/SECRET` | API | Google | El botón de Google no aparece |
| `GIPHY_API_KEY` | API | GIF | Los GIF no aparecen |
| `PLAYER_MODE` | API | `preview` o `embed` | — |
| `LYRICS_ENABLED` | API | Interruptor de letras | — |
| `CLIENT_IP_HEADER` | API | De qué cabeceras sale la IP real | Todos comparten el mismo límite por IP |
| `EDGE_SECRET` | API y web | Secreto compartido para que la API solo acepte peticiones que pasan por la web | Sin él (situación actual) se puede llamar a Railway directamente; ver §19 |
| `NEXT_PUBLIC_API_URL` | Web, **al compilar** | Dónde está la API (`/` = mismo origen) | Las pantallas no encuentran la API |
| `API_PROXY_URL` | Web | A dónde reenviar `/api/*` | Sin ella, la web llama a la API directamente (modo local) |
| `CANONICAL_URL` | Web | Dirección única | `*.vercel.app` no redirige |
| `MEDIA_ORIGIN` | Web | Origen del bucket para la CSP | Las imágenes se bloquean por la CSP |

La lista completa, con ejemplos, está en `apps/api/.env.example`, `apps/web/.env.example` y [CONFIGURACION.md](CONFIGURACION.md). Cómo mover todo esto a otras cuentas: [MIGRACION.md](MIGRACION.md).

### 5.5 Cómo se despliega una versión

```mermaid
flowchart LR
  D[Commit en main] --> CI[GitHub Actions<br/>tipos, lint, pruebas, builds]
  D --> V[Vercel compila la web<br/>y la publica]
  D --> W[Railway: worker primero<br/>migraciones pendientes]
  W --> A[Railway: API]
  A --> H[Comprobar /api/health]
```

1. Se sube a `main` y se crea la etiqueta `vX.Y.Z`.
2. Si hay migraciones, se despliega **primero el worker**: al arrancar las aplica. Después, la API (que ya espera el esquema nuevo).
3. Vercel compila la web por su cuenta. Si su conexión con GitHub no se entera del push, se lanza el despliegue de producción desde el panel o la API de Vercel con el mismo commit.
4. Se comprueba `https://sonora.kikisait0.me/api/health`.

---

## 6. Backend: la API

### 6.1 Estructura de carpetas

```
apps/api/
├─ db/
│  ├─ migrations/        41 migraciones SQL (fuente de verdad del esquema)
│  └─ tests/rules_smoke.sql   pruebas de las reglas SQL directamente en psql
├─ src/
│  ├─ proxy.ts           primera barrera: CORS, tamaño, límites por IP
│  ├─ app/api/**/route.ts    91 rutas HTTP de una línea
│  ├─ server/
│  │  ├─ core/           piezas comunes (BD, errores, límites, texto, cifrado…)
│  │  ├─ http/           route() y la comprobación del contrato
│  │  ├─ modules/        21 módulos de negocio
│  │  └─ db/types.generated.ts   tipos generados desde la BD real
│  └─ worker/            tareas programadas (pg-boss) y copias de seguridad
├─ scripts/              semilla de demostración, descifrar copias
└─ tests/                pruebas: modules, api, security, stress
```

### 6.2 `src/proxy.ts`: la primera barrera

Next.js ejecuta `proxy()` **antes** de cualquier ruta. Todo lo que hace aquí es barato (memoria, sin BD).

| Paso | Qué comprueba | Respuesta si no pasa | Por qué |
|---|---|---|---|
| 1 | La ruta empieza por `/api/` | 404 | La API no sirve pantallas: menos superficie de ataque |
| 2 | `OPTIONS` (preflight de CORS) | 204 con cabeceras CORS solo si el origen es la web | Otro sitio no recibe permiso y el navegador bloquea su petición |
| 3 | `edgeAllowed`: si hay `EDGE_SECRET`, que traiga `x-sonora-edge` | 403 | Que solo se entre por la web (y no directamente a Railway) |
| 4 | Sin `Transfer-Encoding` | 411 | Un cuerpo troceado no se puede medir antes de leerlo; además evita el contrabando de peticiones |
| 5 | `Content-Length` válido y bajo el límite de esa ruta exacta (1 MB; 11 MB fotos de perfil; 21 MB publicaciones y Space) | 413 | Rechazar un cuerpo enorme sin leerlo |
| 6 | `ipGuard.check(ip, ruta)` | 429 (esa IP) o 503 (todo el proceso saturado), con `Retry-After` | Freno anti-DoS por IP y global |

**Si falla el proxy** (por ejemplo, una excepción): Next devuelve 500 y la petición no llega a la ruta. Las comprobaciones están escritas para no lanzar (por ejemplo, `webOrigin()` devuelve `null` si `WEB_URL` está mal).

### 6.3 `src/server/http/route.ts`: el envoltorio de todas las rutas

`route(acceso, fn)` garantiza que **ninguna ruta pueda olvidarse** de la sesión, del CSRF, del formato de errores ni de la caché.

```ts
export function route(access, fn) {
  return async (req, segment) => {
    try {
      assertSameOrigin(req);                       // CSRF
      const session = access === "public" ? null : await getViewer(req.headers);
      if (access === "session" && !session) throw new AppError("UNAUTHENTICATED", "Inicia sesión para continuar");
      if (access === "user")  viewer = requireViewer(session);   // sesión + onboarding
      if (access === "staff") viewer = requireStaff(session);    // admin/dev + MFA
      const result = await fn(req, { viewer, params, url });
      return json(result, req.method === "POST" ? 201 : 200);    // cache-control: no-store
    } catch (err) {
      const { status, body } = toHttpError(err);                 // nunca detalles internos
      return json(body, status, status === 429 || status === 503 ? { "retry-after": "30" } : {});
    }
  };
}
```

| Nivel de acceso | Quién pasa | Ejemplo |
|---|---|---|
| `public` | Cualquiera | `/api/health`, `/api/genres` |
| `session-optional` | Con o sin sesión | `/api/session` |
| `session` | Con sesión, aunque falte el onboarding | `/api/me/onboarding` |
| `user` | Sesión + onboarding completo | Casi todas |
| `staff` | Admin o dev **con MFA** | `/api/staff/*` |

| Función | Para qué | Si falla |
|---|---|---|
| `assertSameOrigin(req)` | En POST, PUT, PATCH y DELETE exige `Origin` igual a `WEB_URL` | 403 «Origen no permitido». Así otra web no puede hacer acciones con tu cookie (CSRF) |
| `json(data, status)` | Respuesta JSON con `cache-control: no-store` | — |
| `readJson(req, schema)` | Lee el cuerpo y lo valida con Zod | 422 «El cuerpo de la petición no es JSON válido» o el mensaje del esquema |
| `readForm(req)` | Lee un multipart | 422 en vez de un 500 si llega mal formado (lo encontró un barrido de 8 721 peticiones) |
| `readFile` / `readImage` | Saca un archivo y comprueba su tamaño antes de cargarlo en memoria | 422 «Falta el archivo» o «debe pesar menos de…» |
| `requestMeta(req)` | IP y navegador para el registro del consentimiento | Si no hay IP, guarda `null` |
| `query(url)` | Lee `cursor`, `limit` y otros parámetros | Un `limit` raro se ignora |

### 6.4 `src/server/core`: las piezas comunes

#### `env.ts`: configuración validada

| Función | Para qué | Si falla |
|---|---|---|
| `env()` | Lee las variables con un esquema Zod (tipos, URLs válidas, valores por defecto) y lo guarda en caché | La API no arranca y dice qué variable falta. Mejor fallar al arrancar que a mitad de una petición |
| `checkProductionEnv()` | En producción exige secreto de 32+ caracteres que no sea el de ejemplo, URLs https, SSL en la BD | No arranca. Evita desplegar con la configuración de desarrollo |
| `productionWarnings()` | Avisa al arrancar si faltan `EDGE_SECRET`, `DATA_ENCRYPTION_KEY` o `BACKUP_ENCRYPTION_KEY` | Solo avisa (exigirlas tumbaría la API hasta configurarlas) |
| `resetEnvCache()` | Para pruebas con otra configuración | — |

#### `db.ts`: la conexión a la base de datos

| Función | Para qué | Si falla |
|---|---|---|
| `db()` | Cliente Kysely compartido (un pool de 10 conexiones guardado en `globalThis` para que la recarga en caliente no abra pools nuevos) | — |
| `withTx(fn)` | Ejecuta `fn` en una transacción: o se guarda todo o nada | Si algo lanza dentro, se deshace todo |
| `closeDb()` | Cierra el pool (pruebas, apagado del worker) | — |
| `poolStats()` | Conexiones totales, libres, en espera y duración media | — |

Tres protecciones que se aplican a **todas** las consultas sin que los módulos tengan que acordarse:

1. **Errores traducidos.** Cada conexión está envuelta en un `Proxy` que convierte cualquier error de Postgres en `AppError` con `fromDbError`. Un id que no es UUID da 404, no un 500 con el nombre de la tabla.
2. **Tiempos máximos.** `statement_timeout` de 5 s por consulta, 15 s para una transacción inactiva y 3 s para conseguir conexión. Una consulta patológica no puede quedarse colgada.
3. **Descarte de carga.** Antes de dar una conexión se estima la espera: `en_cola × duración_media / 10`. Si pasa de 2 s (con al menos 20 en cola) o hay 5 000 esperando, responde **503** al instante en vez de dejar colgado a todo el mundo.

```mermaid
flowchart LR
  Q[Consulta nueva] --> E{"¿espera estimada<br/>> 2 s?"}
  E -- sí --> S[503 al instante<br/>securityLog load_shed]
  E -- no --> C[Conexión del pool] --> X[executeQuery]
  X -- error de Postgres --> F[fromDbError → AppError]
  X -- ok --> R[Resultado + media móvil de duración]
```

**Por qué por espera y no por tamaño de cola.** El primer diseño cortaba con 40 peticiones en cola y bloqueaba ráfagas legítimas (50 me gusta a la vez). 200 consultas de 5 ms no deben descartarse; 35 de 300 ms sí.

#### `errors.ts`: errores de la app

| Código | HTTP | Cuándo |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No hay sesión |
| `FORBIDDEN` | 403 | Hay sesión pero no permiso |
| `NOT_FOUND` | 404 | No existe **o no lo puedes ver** (no se distingue a propósito) |
| `VALIDATION` | 422 | Datos inválidos o una regla lo impide |
| `CONFLICT` | 409 | Ya existe (@usuario ocupado) o conflicto entre transacciones |
| `RATE_LIMITED` | 429 | Demasiadas peticiones |
| `UPSTREAM` | 502 | Falló un tercero (Deezer, GIPHY…) |
| `UNAVAILABLE` | 503 | Sobrecarga momentánea |
| `INTERNAL` | 500 | Error no previsto |

| Función | Para qué | Si falla |
|---|---|---|
| `AppError` | Error con código y mensaje en español pensado para el usuario | — |
| `fromDbError(err)` | Traduce los códigos de Postgres (23505 único, 23514 check, 22P02 formato, 23503 FK, 42501 permiso, 40001/40P01 conflicto). Los mensajes de nuestros triggers (ya en español) pasan tal cual; los de restricciones, que llevan nombres de tablas, se sustituyen por uno genérico | Lo desconocido acaba en `INTERNAL` |
| `toHttpError(err)` | Convierte cualquier error en `{ error, message }`. Lo no controlado se registra con un `errorId` y el cliente solo recibe ese id | Nunca devuelve trazas, rutas ni SQL |

#### `text.ts`: texto seguro

| Función | Para qué |
|---|---|
| `cleanText(s, { multiline })` | Quita caracteres de control (incluido `\0`), controles de dirección bidi («Trojan Source»), caracteres de ancho cero y sustitutos UTF-16 sueltos; normaliza a NFC y recorta espacios |
| `truncate(s, max)` | Corta sin partir un emoji |
| `safeText(max, opts)` | Esquema Zod que limpia y valida longitud. **Todo texto de usuario pasa por aquí** |

**Ejemplo de ataque que frena.** Un nombre `"ana\u202Eetnemlaer"` se vería en pantalla como «anarealmente» invertido para suplantar a otra persona. `cleanText` quita el `\u202E` y queda `"anaetnemlaer"`. Un nombre hecho solo de caracteres invisibles queda vacío y se rechaza.

#### `rate-limit.ts`: límites por persona y acción

`rateLimit("<acción>", viewer.id)` cuenta en una ventana fija guardada en Postgres (tabla `rate_limits`), así que funciona igual con varios servidores.

| Acción | Máximo | | Acción | Máximo |
|---|---|---|---|---|
| `post.create` | 15/hora | | `search`, `catalog.search` | 60/min |
| `post.edit` | 60/hora | | `catalog.chart`, `catalog.preview` | 30/min |
| `interaction` (me gusta, guardar, repost) | 300/hora | | `gif.search` | 30/min y 150/hora |
| `play` | 600/hora | | `upload` | 30/hora |
| `follow` | 100/hora | | `post.media` | 80/hora |
| `comment` | 60/hora | | `feed` | 240/min |
| `comment.like` | 150/hora | | `feed.rank` (calcular «Para ti») | 6/min |
| `report` | 20/hora | | `privacy.export` | 5/hora |
| `account` | 10/hora | | `privacy.arco` | 5/día |
| `staff.metrics` | 20/min | | `staff.team` | 30/hora |

**Detalle importante.** Una vez superado el límite, los rechazos siguientes salen **de memoria** sin escribir en Postgres. Si no, una inundación convertiría la defensa en un ataque contra la propia BD.

| Función | Si falla |
|---|---|
| `rateLimit(acción, id)` | Lanza `RATE_LIMITED` (429) y registra `rate_limited` en el log de seguridad |
| `purgeRateLimits()` | Limpia ventanas viejas (lo llama la purga diaria) |

#### `pagination.ts`: paginación por cursor

```ts
// El cursor es la última fila vista (fecha, id), en base64url
encodeCursor({ createdAt, id }) // → "MjAyNi0xMi0yMFQxMDowMDowMC4wMDBafDAxOT..."
```

| Función | Para qué | Si falla |
|---|---|---|
| `decodeCursor(raw)` | Valida longitud (≤ 200), alfabeto, fecha y UUID antes de usarlo | 422 «Cursor inválido». Un cursor manipulado nunca llega a la BD |
| `pageSize(n)` | Entre 1 y 50 (20 por defecto) | Valores raros vuelven a 20 |
| `toPage(rows, size)` | Pide `size + 1` filas: si llega la extra, hay página siguiente | — |
| `UUID_RE` | Expresión para validar ids antes de usarlos en un `where` opcional | Un id vacío **nunca** debe quitar un filtro (fallo real encontrado y corregido: `getProfileById("")` devolvía el perfil de otra persona) |

#### `http-client.ts`: llamadas a terceros

Ninguna parte del código llama a un tercero con `fetch` directamente; todo pasa por aquí.

| Función | Protecciones |
|---|---|
| `fetchJson(url, proveedor)` | Tiempo límite de 4 s, respuesta máxima de 2 MB, cortacircuitos por proveedor (5 fallos seguidos → 30 s sin llamar, fallando al instante) |
| `fetchImage(url, proveedor)` | Lo mismo con 3 MB, **sin seguir redirecciones** y exigiendo `content-type: image/*`. Solo para URLs ya validadas con lista blanca |
| `resetBreakers()` | Para pruebas |

**Si Deezer se cae:** las primeras 5 búsquedas esperan 4 s y fallan; las siguientes fallan al instante durante 30 s y la búsqueda prueba iTunes. Sin cortacircuitos, cada petición esperaría el tiempo límite de los dos proveedores.

#### `ip-guard.ts`, `edge-guard.ts`: límites por IP y entrada única

| Función | Para qué |
|---|---|
| `clientIp(headers)` | La IP real: `x-vercel-forwarded-for` (solo si la petición trae el secreto de la web cuando hay `EDGE_SECRET`) y, si no, `x-real-ip` |
| `ipKey(ip)` | Agrupa IPv6 por /64 (una persona tiene millones de direcciones en su /64) |
| `createIpGuard` / `ipGuard` | Cubo de fichas por IP (API: 120 de ráfaga, 10/s; login: 10 y 1 cada 5 s) y global (5 000 de ráfaga, 1 500/s). Tabla acotada de 100 000 IPs |
| `edgeAllowed` / `edgeVerified` | Con `EDGE_SECRET`, rechaza lo que no trae `x-sonora-edge`, comparando en tiempo constante (`sameSecret`). Excepciones: `/api/health`, preflight y las 4 rutas de subida (`UPLOAD_PATHS`) |

#### `crypto.ts`: cifrado

| Función | Para qué | Si falla |
|---|---|---|
| `encryptText` / `decryptText` | AES-256-GCM con IV aleatorio para IPs del consentimiento y textos ARCO. Detecta alteraciones | Si el texto fue alterado o la clave no coincide, no se descifra. Rotación: prueba la clave actual, `DATA_ENCRYPTION_KEY_PREVIOUS` y la derivada de `BETTER_AUTH_SECRET` |
| `encryptFile` / `decryptFile` / `backupKey` | Cifrado de las copias de la BD | Sin `BACKUP_ENCRYPTION_KEY` la copia no se puede abrir |

#### Otras piezas de `core`

| Archivo | Función | Para qué |
|---|---|---|
| `viewer.ts` | `requireViewer`, `requireStaff`, `isStaff` | Exigir sesión y onboarding; exigir staff con MFA. La BD lo vuelve a comprobar, así que un `Viewer` falsificado no basta |
| `validate.ts` | `validate(schema, data)` | Ejecuta un esquema Zod y convierte el fallo en 422 con un mensaje legible |
| `log.ts` | `securityLog(nivel, evento, datos)` | Una línea JSON por evento de seguridad (`rate_limited`, `load_shed`, `moderation_denied`, `unhandled_error`…). Nunca contraseñas, tokens ni contenido |
| `batch.ts` | `inBatches(...)` | Borrados masivos por tandas cortas, con reintento ante conflictos y `SKIP LOCKED` (dos purgas se reparten el trabajo) |
| `health.ts` | `checkHealth()` | `SELECT 1` con latencia y conexiones en espera, para `/api/health` |
| `fonts.ts` | `FONT_IDS`, `fontSchema` | Catálogo cerrado de tipografías (también existe en la BD con `is_font()` y en la web) |

### 6.5 Autenticación (módulo `auth`) en detalle

```mermaid
sequenceDiagram
  participant N as Navegador
  participant BA as Better Auth (/api/auth/*)
  participant H as hooks before/after
  participant DB as PostgreSQL
  participant M as Resend
  N->>BA: sign-up/email (correo, contraseña ≥ 12)
  BA->>H: before: ¿contraseña filtrada? (HIBP)
  BA->>DB: users + user_identities (hash scrypt)
  BA->>M: correo de verificación
  BA-->>N: { token: null, user: null } (igual exista o no el correo)
  N->>BA: clic en el enlace
  BA->>DB: email_verified = true
  N->>BA: sign-in/email
  BA->>H: before: ¿cuenta bloqueada (10 fallos)?
  BA->>DB: compara el hash
  alt con MFA
    BA-->>N: twoFactorRedirect → /mfa
    N->>BA: código TOTP
  end
  BA-->>N: cookie httpOnly, Secure, SameSite=Lax (30 días)
```

| Medida | Dónde | Por qué |
|---|---|---|
| Contraseña de 12 a 128 caracteres | Better Auth | ASVS 2.1.1 |
| Hash scrypt con sal por usuario | Better Auth | Una filtración de la BD no revela contraseñas |
| Correo verificado obligatorio | `getViewer` devuelve `null` si no está verificado | Nadie usa la app con un correo ajeno |
| Respuesta idéntica al registrarse con un correo existente | `signup-privacy.ts` | No se puede averiguar quién tiene cuenta |
| Bloqueo por cuenta (10 fallos en 15 min → 15 min) | `lockout.ts` | Fuerza bruta repartida entre muchas IPs |
| Contraseñas filtradas | `breach.ts` | Evita contraseñas que ya están en listas de ataques |
| MFA (TOTP + 10 códigos de respaldo cifrados) | Plugin `twoFactor` | Obligatorio para el staff, también en SQL |
| Sesión reciente para tocar el MFA en cuentas sin contraseña | `two-factor-fresh.ts` | Una cookie robada no basta para quitar el segundo factor |
| Passkeys | `@better-auth/passkey` | Entrar con huella o cara, resistente al phishing |
| Google sin secuestro de cuentas | `mapProfileToUser` borra la cuenta sin verificar con ese correo | Alguien no puede registrar tu correo antes que tú y esperar a que entres con Google |

**Funciones del módulo:** `auth()` (instancia), `getViewer(headers)` (cookie → `Viewer`; `null` si la cuenta no está activa o verificada), `purgeUnverifiedUser`, `purgeStaleUnverifiedUsers` (registros sin verificar de más de 24 h), `purgeExpiredAuthData`, `sendWelcomeIfNeeded` (una sola vez), `revokeUserSessions` (al suspender o desactivar), `lockoutBefore`/`lockoutAfter`, `isPasswordBreached`/`rejectBreachedPassword`, `requireFreshSessionFor2fa`, `signUpResponse`.

**Si falla:** si Better Auth no puede leer la sesión, `getViewer` devuelve `null` y la ruta responde 401: la persona ve la pantalla de entrar. Si la BD no responde, 503.

**Lección aprendida.** La instancia de Better Auth vive en `globalThis` y sobrevive a la recarga en caliente: tras cambiar `auth/auth.ts` hay que reiniciar `npm run dev:api`.

---

## 7. Backend: los módulos, función por función

Cada módulo vive en `src/server/modules/<módulo>/`, expone lo que ofrece en `index.ts` y es **el único que escribe en sus tablas**. Todas las funciones reciben el `Viewer` explícitamente: ningún módulo lee cookies ni cabeceras.

```mermaid
flowchart LR
  auth --> users & mail
  users --> media & privacy
  posts --> catalog & media & social & gifs & badges & lyrics
  interactions --> posts
  playback --> catalog & posts
  feed --> posts & reco & media
  search --> posts & users
  moderation --> posts & users & social
  space --> catalog & media & badges & gifs
  comments --> posts & social & gifs
  notifications --> badges
  metrics --> users
```

**Patrón común de un caso de uso** (con los pasos que exigen las reglas del proyecto):

```ts
export async function addComment(viewer: Viewer, postId: string, input: unknown) {
  const data = validate(schema, input);          // 1. Zod + safeText
  await rateLimit("comment", viewer.id);          // 2. límite por acción
  const post = await getVisiblePostRef(viewer, postId); // 3. ¿puede verlo? (SQL)
  return withTx(async (tx) => { /* 4. escribir; los triggers hacen el resto */ });
}
```

Leyenda de las tablas: **Para qué** dice lo que resuelve; **Si falla** dice qué ve la persona o qué error devuelve.

### 7.1 `users`: perfil, onboarding y cuenta

**Dueño de:** `users` (perfil), `user_favorite_genres`, `username_reservations`.

| Función | Para qué | Si falla |
|---|---|---|
| `completeOnboarding` | Elegir @usuario, al menos 3 géneros y aceptar términos (registra el consentimiento) | 409 si el @usuario se lo quedó otra persona en ese instante; 422 si faltan géneros |
| `acceptTerms` | Volver a aceptar cuando cambia `TERMS_VERSION` | 429 tras 10 por hora |
| `getMyAccount` | Tu cuenta: rol, MFA, si debes aceptar términos o activar MFA, si el tutorial está pendiente | 401 sin sesión |
| `getProfileByUsername` / `getProfileById` | Perfil público. Si `can_view_profile` es falso (privado y no lo sigues), solo foto, nombre, @usuario, bio y contadores | 404 si no existe; nunca 500 con un id raro |
| `getUserCards` | Tarjetas pequeñas de varias personas (avatar, nombre) de una vez | — |
| `isUsernameAvailable` / `changeUsername` | Comprobar y cambiar el @usuario. La BD impone 30 días entre cambios y reserva el viejo 30 días | 409 ocupado; 422 si aún no pasaron 30 días (mensaje del trigger) |
| `updateProfile` | Nombre, bio, ubicación, color de acento, canción que te define, tipografía del nombre | 422 con un color que no sea `#rrggbb` |
| `setPrivacy` | Perfil público o privado. La BD recalcula `is_discoverable` de tus posts | — |
| `setAvatar` / `setBanner` / `removeAvatar` / `removeBanner` | Fotos de perfil (400×400) y portada (1600×600) vía `media` | 422 si el archivo no es una imagen real |
| `deactivateAccount` / `reactivateAccount` | Borrar la cuenta (30 días para arrepentirse) y recuperarla. Borrar exige haber entrado hace menos de 10 min | 403 si la sesión no es reciente |
| `markTourSeen` | El tutorial se vio (se guarda en la cuenta, sirve en cualquier dispositivo) | Idempotente |
| `purgeDeactivatedAccounts` / `purgeExpiredUsernameReservations` | Limpiezas del worker | Por tandas; si una falla, la siguiente noche continúa |

**Cómo podría atacarse:** robar un @usuario famoso justo cuando lo liberan (reserva de 30 días), cambiar el nombre a uno con caracteres invisibles para suplantar (`safeText`), pedir `getProfileById("")` para quitar el filtro (validación del id).

### 7.2 `social`: seguir y grupos

**Dueño de:** `follows`, `audience_groups`, `audience_group_members`.

| Función | Para qué | Si falla |
|---|---|---|
| `follow` / `unfollow` | Seguir y dejar de seguir. La BD decide si queda `accepted` o `pending` (perfil privado). Idempotente | 429 tras 100 por hora |
| `listFollowRequests` / `acceptFollowRequest` / `rejectFollowRequest` | Solicitudes de un perfil privado | 404 si la solicitud no es tuya |
| `removeFollower` | Quitar a alguien que te sigue | — |
| `listFollowers` / `listFollowing` | Listas paginadas por `(accepted_at, id)`, solo si `can_view_profile` | 404 si el perfil es privado y no lo sigues |
| `listMyGroups`, `createGroup`, `renameGroup`, `deleteGroup` | Grupos de audiencia (por ejemplo «Amigos cercanos», que no se puede borrar ni renombrar) | 422 si intentas borrar «Amigos cercanos» |
| `listGroupMembers`, `addGroupMember`, `removeGroupMember` | Miembros. La BD exige que sean tus seguidores | 422 si no te sigue |
| `mutualsAmong` / `listMentionable` | Quién te sigue y sigues a la vez: solo a esas personas se puede @mencionar | — |

**Cómo podría atacarse:** añadir a un grupo a alguien que no te sigue para que «vea» un post (lo impide la BD); mencionar a desconocidos para molestarles (solo mutuos, y la BD lo vuelve a exigir con `mentions_require_mutuals`).

### 7.3 `catalog`: la música

**Dueño de:** `genres`, `genre_aliases`, `artists`, `artist_aliases`, `songs`, `provider_tracks`, `song_artists`, `song_genres`.

```mermaid
flowchart LR
  B[Buscar «get lucky»] --> DZ{Deezer}
  DZ -- falla --> IT{iTunes}
  DZ -- resultados --> S[sanitizeTrack<br/>solo URLs https de dominios conocidos]
  IT --> S
  S --> R[Resultados<br/>no se guarda nada]
  R -- al publicar --> RT[resolveTrack]
  RT --> C[("songs + provider_tracks<br/>sin duplicados por ISRC")]
```

| Función | Para qué | Si falla |
|---|---|---|
| `searchTracks(q)` | Busca en Deezer y, si falla o no hay resultados, en iTunes. Caché de 5 min. **No guarda nada** | 502 si los dos fallan; 422 si `q` tiene menos de 2 o más de 100 caracteres |
| `resolveTrack(proveedor, id)` | Al publicar: convierte la pista en una canción canónica (une por ISRC), crea o empareja artistas y géneros por alias. Usa bloqueos `pg_advisory_xact_lock` por pista y por artista | Sin bloqueos, 10 publicaciones simultáneas de una canción nueva creaban 10 canciones (fallo real corregido) |
| `getPlayable(songId, preferido)` | URL de la preview; si caducó pide una nueva; si una versión ya no está disponible, usa otra de la misma canción | `null`: el reproductor dice «Audio no disponible» |
| `checkAvailability(lote)` | Tarea diaria: comprueba qué previews siguen existiendo | Las no disponibles se marcan y se usa otra versión |
| `discoverTracks(viewer)` | Éxitos de Deezer para rellenar Explorar cuando hay pocas publicaciones. Caché compartida de 1 h | Lista vacía: el lienzo no se rellena |
| `discoverPreview(viewer, id)` | La preview de un éxito al abrir su ficha. Solo para canciones de la lista actual, id numérico, caché de 10 min sin guardar fallos | 404 si ya no está entre los éxitos; `null` si no hay preview |
| `getSong` / `getArtist` / `listGenres` / `songIdsFor` | Fichas de canción y artista; `songIdsFor` sigue `merged_into_id` para incluir duplicados unidos | 404 |
| `mergeSongs` / `mergeArtists` | Unir duplicados (lo usa moderación) | Los posts no cambian de canción (la BD lo impide); se sigue `merged_into_id` |
| `sanitizeTrack` / `safeProviderUrl` / `safeProviderText` | Limpieza de todo lo que llega del proveedor: solo https de `dzcdn.net`, `deezer.com`, `apple.com`, `mzstatic.com`; textos recortados | Una pista sin preview segura cuenta como no disponible |
| `embedUrl` / `playerMode` | Construye la URL del reproductor oficial (modo `embed`) a partir de piezas validadas | `null` si no se puede construir de forma segura |

**Cómo podría atacarse:** que el proveedor devuelva una URL `javascript:` o de otro dominio (lista blanca); usar Sonora como amplificador para golpear a Deezer (límites por persona y caché); ids de pista inventados (solo dígitos).

### 7.4 `media`: imágenes y vídeos

**Dueño de:** `storage_deletions`.

```mermaid
flowchart LR
  F[Archivo subido] --> T{"¿qué es por sus<br/>primeros bytes?"}
  T -- JPEG/PNG/WebP/GIF/AVIF --> I[sharp: ≤ 25 Mpx,<br/>recorte, WebP sin EXIF]
  T -- MP4/MOV/WebM --> V[≤ 20 MB, ≤ 60 s,<br/>borrar GPS y modelo]
  T -- SVG, HTML, PDF, otro --> X[422]
  I --> S3[(Bucket privado)]
  V --> S3
  S3 --> U[URL firmada de 2 h]
```

| Función | Para qué | Si falla |
|---|---|---|
| `sniffImageType` / `sniffVideoType` | Decide el tipo por los primeros bytes (*magic bytes*), nunca por la extensión ni el tipo que dice el navegador | 422: un HTML disfrazado de `.jpg` no llega a procesarse |
| `processImage` | Recorta y comprime con sharp: avatar 400×400, portada 1600×600, posts y Space hasta 1600 px. GIF → WebP animado (máx. 300 fotogramas). Límite de 25 Mpx contra bombas de descompresión | 422 «La imagen no es válida» |
| `uploadImage` / `uploadVideo` | Sube al bucket y devuelve la **ruta** (no la URL), que es lo que se guarda en la BD | 502 si el almacenamiento no responde |
| `mp4DurationSeconds` / `webmDurationSeconds` | Lee la duración real (la mayor entre la cabecera y las pistas; suma fragmentos en MP4 fragmentados) | Un vídeo de 10 min con la cabecera manipulada a 5 s se rechaza |
| `scrubMp4Metadata` | Vacía las cajas `udta`/`meta` (GPS, modelo del teléfono) sin mover bytes | Si no se pudiera, el vídeo no se acepta |
| `publicUrl` / `publicUrls` | Firma URLs de 2 h (agrupadas por hora para que el navegador las cachee). Solo rutas con la forma esperada | Una ruta rara no se firma y se registra `unexpected_storage_path` |
| `processStorageDeletions` | Borra del bucket los archivos huérfanos. Reclama su lote con `FOR UPDATE SKIP LOCKED` | Si el almacenamiento falla, vuelven a la cola |
| `dominantColor` / `rgbToHsl` / `readPostImage` | Color dominante de una portada para filtrar Explorar | Se apunta sin color y se reintenta en un día |
| `storeBackup` / `listBackups` / `deleteBackup` | Copias cifradas de la BD (`backups/`, nunca se sirven) | El worker registra el fallo y reintenta la próxima vez |
| `discardUpload` | Borra lo subido si la operación posterior falla | — |

**Cómo podría atacarse:** subir un SVG con JavaScript (se rechaza por sus bytes); una «bomba» de 12 000 × 12 000 píxeles (límite de 25 Mpx); vídeos con la ubicación de casa (metadatos borrados); adivinar la URL de una foto privada (bucket privado, URLs firmadas).

### 7.5 `posts`: publicaciones

**Dueño de:** `posts`, `post_media`, `post_colors`, `post_stats`, `post_audience`, `hashtags`, `post_hashtags`, `post_mentions`.

```mermaid
sequenceDiagram
  participant W as Web
  participant P as posts.createPost
  participant C as catalog
  participant M as media
  participant DB as PostgreSQL
  W->>P: POST /api/posts/media (cada foto al elegirla)
  P->>M: sniff + procesar + subir
  P->>DB: post_media sin post_id
  W->>P: POST /api/posts (canción, media[], texto, estilo, visibilidad)
  P->>P: Zod + rateLimit("post.create")
  P->>C: resolveTrack
  P->>DB: BEGIN
  P->>DB: INSERT posts (short_id aleatorio)
  P->>DB: asignar post_media propias y libres
  P->>DB: hashtags y menciones (solo mutuos)
  DB->>DB: triggers: cuenta activa, post_media_check, contadores, avisos
  P->>DB: COMMIT
  P-->>W: PostView
```

| Función | Para qué | Si falla |
|---|---|---|
| `uploadPostMedia` | Sube una foto o vídeo del carrusel antes de publicar (máx. 30 sin publicar) | 429 al pasar el tope |
| `createPost` | Publica: canción, hasta 10 medios (8 fotos o GIF y 2 vídeos), texto, visibilidad, segundo de inicio, línea de la letra y estilo | Todo o nada (transacción). 422 con el mensaje del trigger si se pasan los límites |
| `editPost` | Texto, estilo, visibilidad y letra. La BD impide cambiar la canción o la foto | 404 si no es tuya |
| `deletePost` / `restorePost` / `listTrash` | Papelera de 30 días | — |
| `purgeDeletedPosts` / `purgeOrphanPostMedia` | Limpieza diaria de la papelera y de subidas sin publicar de más de 24 h | Por tandas |
| `setPostHidden` / `moderationDeletePost` | Ocultar o borrar desde moderación | Solo el módulo moderation lo llama |
| `getPost` / `getVisiblePostRef` / `resolvePostId` | Leer una publicación por uuid o enlace corto | **404 igual si no existe que si no la puedes ver**: no se revela que existe |
| `hydratePosts(viewer, ids)` | Convierte ids ya filtrados en tarjetas completas con un **número fijo de consultas** (no una por post) | — |
| `pageOfVisiblePosts`, `listByAuthor`, `listBySong`, `listByArtist`, `listByHashtag`, `listRepostsByUser` | Listados paginados, siempre filtrados con `can_view_post` | — |
| `extractHashtags` / `extractMentions` | Saca #etiquetas y @menciones del texto (máx. 10 de cada) | Lo que no encaja queda como texto |
| `computePostColors` | Color de las portadas (tarea `post-colors`) | Ver `media` |

**Cómo podría atacarse:** publicar en ráfaga (15 por hora); adivinar enlaces cortos de posts privados (~59 bits de azar y aun así `can_view_post`); colar 50 fotos saltándose la web (trigger `post_media_check`); robar fotos subidas por otra persona para tu post (solo se asignan las propias y libres).

### 7.6 `interactions`: me gusta, guardados, reposts y descubrimientos

**Dueño de:** `likes`, `saves`, `reposts`, `discoveries`.

| Función | Para qué | Si falla |
|---|---|---|
| `like` / `unlike`, `save` / `unsave` | Alternar me gusta y guardado. Solo si `can_view_post`. Los contadores y el aviso los hacen triggers | 404 si no puedes ver el post; 429 tras 300 por hora |
| `repost` / `unrepost` | Compartir en tu perfil la publicación pública de otra persona (la BD exige que sea descubrible y ajena). Quitar siempre se puede | 422 si es tuya o no es pública |
| `listLikers` | Quién dio me gusta | — |
| `listMyLikes` / `listMySaves` | Tus listas. Lo borrado desaparece; lo que ya no puedes ver sale como «no disponible» | — |
| `listDiscoveries` / `forgetDiscovery` | «Nuevos descubrimientos»: cada canción que te gustó en un post ajeno, guardada por un trigger una vez y conservada aunque el post desaparezca | — |

**Concurrencia:** 50 me gusta simultáneos al mismo post dejan el contador exacto (claves primarias + `ON CONFLICT DO NOTHING`; el contador solo sube con inserciones reales).

### 7.7 `playback`: escuchar

**Dueño de:** `plays` (particionada por mes).

| Función | Para qué | Si falla |
|---|---|---|
| `getPlayable(viewer, postId)` | Comprueba `can_view_post` y devuelve la URL de la preview (vía `catalog`) | `{ playable: null }` y el reproductor dice «Audio no disponible» |
| `recordPlay(viewer, postId, ms)` | Cuenta una reproducción si se escucharon al menos 5 s (`MIN_LISTEN_MS`), una por persona, post y día | Silencioso: no cuenta |
| `maintainPlayPartitions` | Crea las particiones de los próximos meses y borra las de más de 90 días (con una función `SECURITY DEFINER`, porque la app no tiene permiso de crear tablas) | Al arrancar el worker se vuelve a asegurar |

### 7.8 `feed`: los muros

**Dueño de:** `feed_sessions`, `feed_session_items`, `post_impressions`.

| Función | Para qué | Si falla |
|---|---|---|
| `explore(viewer, { genre, color, cursor })` | Todo lo `is_discoverable`, por fecha, con filtro por género y por color de portada | 422 «Color no válido» con un color raro (nunca quita el filtro) |
| `following(viewer, { cursor })` | Lo que publican las personas que sigues y que puedes ver | — |
| `forYou(viewer, { sessionId, cursor })` | Abre una **sesión** con el ranking de `reco` (hasta 500 posts) y la pagina por posición. Vuelve a comprobar `can_view_post` en cada página | Sin `sessionId` o con una caducada (30 min) se calcula otra |
| `parseColor` | Valida y convierte el color de la URL a HSL | 422 |
| `purgeFeedData` | Borra sesiones e impresiones viejas | Por tandas |

**Por qué sesiones.** Si el ranking se recalculara en cada página, al bajar verías repetidas o te saltarías publicaciones. La sesión congela el orden mientras haces scroll.

**Defensa contra el abuso (calcular «Para ti» cuesta ~130 ms de BD):**

```ts
async function freshOrRecentSession(viewer) {
  const recent = /* sesión de menos de 1 minuto */;
  if (recent) return recent.id;                     // reutiliza
  let p = inflight.get(viewer.id);                  // aperturas simultáneas comparten cálculo
  if (!p) {
    p = (async () => {
      await rateLimit("feed.rank", viewer.id);      // como mucho 6 por minuto
      return createSession(viewer);
    })().finally(() => inflight.delete(viewer.id));
    inflight.set(viewer.id, p);
  }
  return p;
}
```

Antes, una sola cuenta podía pedir 240 rankings por minuto (unos 80 s de CPU de BD por minuto).

### 7.9 `reco`: recomendaciones

**Dueño de:** `user_genre_affinity`, `user_artist_affinity`, `user_similarity`, `pymk_suggestions`, `pymk_dismissed`, `reco_queue`.

| Función | Para qué | Si falla |
|---|---|---|
| `recomputeUser(userId)` | Recalcula afinidades por género y artista, personas parecidas y sugerencias | Lanza; útil para depurar |
| `processRecoQueue()` | Procesa quien tuvo actividad (cada 5 min). Un error de un usuario se registra con `console.error` y se reencola | Si una prueba devuelve vacío, llamar a `recomputeUser` directamente para ver el error |
| `rankForYou(viewer)` | Puntúa los candidatos visibles | Si la persona se opuso al perfilado, pesos personales a 0 |
| `listSuggestions` / `dismissSuggestion` | «Personas que quizá conozcas» | — |

**El algoritmo, todo en SQL:**

- **Señales** con decaimiento `e^(−días/30)`: género favorito 3, guardado 2,5, me gusta 2, reproducción 1.
- **Personas parecidas:** similitud coseno sobre las canciones con las que interactuó cada una (top 50).
- **Puntuación de un post:** `(1 + 2·género + 2·artista + 3·parecidos + 1,5·sigo + 0,3·popularidad) × (0,3 + 0,7·e^(−horas/72))`, sobre posts visibles de 30 días que no viste en 7 días; máximo 3 por autor; si salen menos de 50, relleno con lo popular de 90 días.
- **Sugerencias de personas:** `3·en común + 5·similitud + 0,5·géneros compartidos` (los géneros solo de perfiles públicos).

### 7.10 `search`: búsqueda global

| Función | Para qué | Si falla |
|---|---|---|
| `search(viewer, q, { types, limit })` | Canciones, artistas, personas y hashtags con `ILIKE` + similitud por trigramas sin tildes (índices GIN); publicaciones con búsqueda de texto completo en español (`websearch_to_tsquery`, admite comillas y `-palabra`). Personas y posts pasan por las reglas de acceso | 18 consultas hostiles (comodines, inyección, 5 000 caracteres, emoji, bidi, byte nulo) nunca rompen ni tardan más de 1,5 s |

Limitación conocida: el lematizador de español no une «atardeceres» con «atardecer».

### 7.11 `moderation`: reportes y equipo

**Dueño de:** `reports`, `moderation_log`, `staff_invitations` (y escribe suspensiones y roles en `users`, ocultaciones en `posts`).

| Función | Para qué | Si falla |
|---|---|---|
| `report` | Reportar un post o una persona (spam, ofensivo, suplantación, derechos de autor…). Uno por persona y objetivo | 429 tras 20 por hora |
| `listReports`, `resolveReport`, `dismissReport` | Panel del staff | 403 sin MFA |
| `hidePost`, `unhidePost`, `deletePostAsStaff` | Ocultar o borrar | 403 si `can_moderate_user` es falso |
| `suspendUser`, `reactivateUser` | Suspender cierra todas sus sesiones | Un admin no puede suspender a otro admin ni a un dev |
| `changeRole` | Solo dev | `role_change_denied` en el log |
| `mergeSongs`, `mergeArtists` | Unir duplicados del catálogo | — |
| `listModerationLog` | Auditoría. **La app no puede modificar ni borrar** `moderation_log` (el rol de la BD no tiene permiso) | — |
| `staffTeam`, `inviteModerator`, `removeFromTeam`, `respondStaffInvitation` | Equipo: la cuenta dueña invita, la persona acepta desde un aviso. Solo al aceptar cambia el rol (`accept_staff_invitation`) | — |

Cada acción comprueba `can_moderate_user` y escribe la auditoría **en la misma transacción**: no puede haber una acción sin registro.

### 7.12 `space`: el Space del perfil y el estado

**Dueño de:** `profile_tiles`, `profile_status`, `space_media`, `profile_backdrop`.

| Función | Para qué | Si falla |
|---|---|---|
| `getSpace(viewer, username)` | El mosaico, con las mismas reglas que el perfil (`can_view_profile`) | Un perfil privado no enseña su Space a quien no lo sigue |
| `saveSpace(viewer, { tiles })` | **Reemplaza** el Space entero en una transacción (máx. 24 fichas: canción, álbum, artista, encabezado, nota, foto o GIF, vídeo; de 1 a 4 celdas de ancho y alto) | 20 guardados simultáneos dejan uno completo, sin posiciones repetidas |
| `uploadSpaceMedia` | Fotos, GIF y vídeos (máx. 48 por persona). La BD comprueba que el archivo de una ficha es **tuyo** y del tipo correcto | 422 |
| `setStatus` / `clearStatus` / `statusPlayable` | Estado de 24 h con texto, canción o los dos | `status.play` limita las escuchas a 30 por minuto |
| `setBackdrop` | Fondo del perfil: degradado, foto, vídeo o GIF | Validación estricta; el trigger vacía lo que no toca al tipo |
| `purgeExpiredStatuses` / `purgeOrphanMedia` | Limpiezas (archivos sin ficha a las 24 h) | Nunca borra archivos en uso |

### 7.13 `comments`: conversación

**Dueño de:** `comments`, `comment_mentions`, `comment_likes`.

| Función | Para qué | Si falla |
|---|---|---|
| `listComments` | Comentarios y respuestas de un post que puedes ver | 404 si no puedes verlo |
| `addComment` | Texto (1–500), GIF o los dos; respuestas de un solo nivel y del mismo post (trigger `comments_reply_check`) | 422 si respondes a un comentario de otro post |
| `deleteComment` | Lo borran su autor, el autor del post o el staff con MFA | «Comentario no encontrado» si no tienes permiso (no revela nada) |
| `likeComment` | La «nota»: un me gusta con sonido. Un aviso por persona y comentario | 150 por hora |

### 7.14 `notifications`: avisos

**Dueño de:** `notifications`. Los avisos **los crea la BD con triggers** (seguir, solicitudes, me gusta, guardados, comentarios, respuestas, menciones, reposts, insignias, invitaciones). Nunca a uno mismo; deshacer la acción borra el aviso; repetirla no lo duplica (índices únicos parciales).

| Función | Para qué |
|---|---|
| `listNotifications` | Bandeja paginada; oculta avisos de cuentas suspendidas y menciones en posts que ya no puedes ver |
| `unreadCount` / `markAllRead` | Contador y marcar como leído |
| `purgeOldNotifications` | Borra los de más de 90 días |

### 7.15 `privacy`: consentimiento y derechos ARCO

**Dueño de:** `consent_records`, `privacy_preferences`, `arco_requests`.

| Función | Para qué | Si falla |
|---|---|---|
| `recordConsents` | Registro inmutable de qué aceptaste, versión, IP cifrada, navegador y hora exacta (`clock_timestamp()`) | Si falla, el onboarding no se completa (misma transacción) |
| `getPrivacySettings` / `updatePrivacyPreferences` / `allowsPersonalization` | Preferencias, oposición al perfilado | Bloqueo de fila contra cambios simultáneos |
| `exportMyData` | Todas tus tablas en un JSON (5 por hora) | 429 |
| `createArcoRequest`, `listMyArcoRequests`, `listArcoRequests`, `updateArcoRequest`, `arcoDueDate` | Acceso, rectificación, cancelación y oposición: textos cifrados, plazo de 20 días hábiles en hora de México, máximo 5 abiertas | Un bloqueo por persona impide pasar de 5 con peticiones simultáneas (fallo real corregido) |

### 7.16 `badges`: insignias

**Dueño de:** `user_badges`, `user_badge_art`.

| Función | Para qué |
|---|---|
| `badgesFor` / `myBadges` | De rol (Dev, Moderación), otorgadas (Socio, Fundador, Artista, Colaborador) y ganadas (Primera canción, Curador, Melómano, Ecléctico, Constante, Conversador, Buen oído, Descubridor, Comunidad…) |
| `awardBadges` | Tras publicar, comentar o editar el perfil. **Nunca lanza**: una insignia no puede romper una publicación |
| `awardRecentActivity` | Las que dependen de otras personas (tarea cada 10 min) |
| `setGrantedBadge` / `grantedBadgesOf` | Dar a mano. El trigger `user_badges_check` exige la cuenta dueña con MFA |
| `setBadgeArt` / `markBadgesSeen` / `badgeLabel` | Elegir la chapa (solo del catálogo y de insignias que tienes) y el aviso «¡Nueva insignia!» |

### 7.17 Los módulos pequeños

| Módulo | Funciones | Para qué | Si falla |
|---|---|---|---|
| `mail` | `sendVerificationEmail`, `sendWelcomeEmail`, `sendPasswordResetEmail`, `sendWithResend` | Correos con plantillas HTML propias, aviso anti-phishing. Resend en producción, SMTP a Mailpit en local | Cortacircuitos de Resend; la persona puede pedir el reenvío |
| `gifs` | `searchGifs`, `resolveGif`, `storedGifView`, `gifsEnabled` | GIPHY con caché de 10 min y búsquedas iguales compartidas. **Nunca acepta una URL del cliente**: solo el id, que se resuelve en el servidor | Sin clave, los botones de GIF no aparecen |
| `lyrics` | `lyricsForSong`, `lyricsForPicker`, `lyricsForPost`, `parseLrc`, `clipLines` | Letras de LRCLIB guardadas por canción; cada post solo muestra las líneas de su fragmento de 30 s | `LYRICS_ENABLED=false` las apaga sin desplegar |
| `metrics` | `getMetrics`, `listNewMembers` | Panel de la cuenta dueña: conteos, altas, canciones más publicadas (solo públicas). Nunca correos ni IPs | Solo rol dev con MFA; 20 por minuto |

---

## 8. Backend: el worker y las tareas programadas

El worker es un proceso aparte (`npm run worker -w @sonora/api`) que usa **pg-boss**: una cola de tareas guardada en la misma Postgres (esquema `pgboss`), sin Redis. Las tareas están en `src/worker/jobs.ts` como funciones normales que llaman a los mismos módulos que la API.

```mermaid
flowchart TB
  S[Arranque en Railway] --> M[dbmate up<br/>migraciones pendientes]
  M --> R[Rol de mínimo privilegio<br/>y staff]
  R --> B[pg-boss start]
  B --> Q[Programa cada tarea en UTC]
  B --> P[Particiones del mes]
  B --> C[Copia de la BD si la última tiene > 23 h]
```

| Tarea | Cuándo (UTC) | Qué hace | Si falla |
|---|---|---|---|
| `reco-recompute` | Cada 5 min | Recalcula recomendaciones de quien tuvo actividad | Se reencola; «Para ti» usa los datos anteriores |
| `post-colors` | Cada 5 min | Color dominante de hasta 200 portadas nuevas por pasada | Las fallidas se reintentan en un día |
| `badges-award` | Cada 10 min | Insignias que dependen de otras personas | Se da en la siguiente pasada |
| `storage-cleanup` | Cada hora (:15) | Borra archivos huérfanos del bucket | Vuelven a la cola |
| `db-backup` | Diaria 03:30 y al arrancar | `pg_dump`, comprueba con `pg_restore --list`, cifra con AES-256-GCM y guarda 14 días (siempre las 3 más nuevas) | Se registra; se reintenta al arrancar o al día siguiente |
| `daily-purge` | Diaria 04:00 | Papelera y cuentas de más de 30 días, registros sin verificar, reservas, sesiones, impresiones, límites, avisos de 90 días, estados y archivos caducados | Cada paso va por su cuenta: si uno falla, los demás siguen y la tarea termina en error para que pg-boss la reintente |
| `catalog-availability` | Diaria 04:30 | Comprueba qué previews siguen disponibles | Se intenta al día siguiente |
| `plays-partitions` | Día 1 de cada mes | Crea particiones de `plays` y borra las de más de 90 días | También se asegura al arrancar |

**Ejecutar una tarea a mano:** `npm run worker -w @sonora/api -- --once post-colors`.

**Lecciones aprendidas.** pg-boss 12 solo se distribuye como ESM y exporta `{ PgBoss }`; el worker no usa `await` de nivel superior. Las purgas nunca borran todo de golpe: con volumen chocarían con el límite de 5 s y fallarían todas las noches (fallo real corregido con `inBatches`).

---

## 9. La base de datos

### 9.1 Visión general

PostgreSQL (versión 17 en local y en el CI; la imagen del worker trae el cliente 18 para las copias). **41 migraciones**, 63 sentencias `CREATE TABLE` (algunas son particiones), 72 funciones SQL y 78 triggers. Identificadores `uuid_v7()` (ordenados en el tiempo, buenos para los índices). Extensiones: `citext` (texto sin distinguir mayúsculas, para correos y @usuarios), `pg_trgm` (búsqueda por parecido) y `unaccent` (sin tildes).

```mermaid
flowchart TB
  subgraph Personas
    users; user_stats; sessions; user_identities; two_factors; passkeys
  end
  subgraph Catálogo
    songs; artists; provider_tracks; genres
  end
  subgraph Social
    follows; audience_groups
  end
  subgraph Publicaciones
    posts; post_media; post_stats; post_colors; hashtags
  end
  subgraph Interacciones
    likes; saves; reposts; plays; comments; discoveries
  end
  subgraph Recomendaciones
    user_genre_affinity; user_similarity; pymk_suggestions; feed_sessions
  end
  subgraph Perfil
    profile_tiles; space_media; profile_status; user_badges
  end
  subgraph Gobierno
    reports; moderation_log; consent_records; arco_requests; notifications
  end
  Personas --> Social --> Publicaciones --> Interacciones --> Recomendaciones
  Catálogo --> Publicaciones
  Personas --> Perfil
  Publicaciones --> Gobierno
```

### 9.2 El núcleo: personas, publicaciones e interacciones

```mermaid
erDiagram
  users ||--|| user_stats : "contadores"
  users ||--o{ posts : "publica"
  users ||--o{ follows : "sigue"
  songs ||--o{ posts : "canción"
  provider_tracks }o--|| songs : "versión de"
  posts ||--|| post_stats : "contadores"
  posts ||--o{ post_media : "carrusel"
  posts ||--o| post_colors : "color de portada"
  posts ||--o{ likes : ""
  posts ||--o{ saves : ""
  posts ||--o{ reposts : ""
  posts ||--o{ comments : ""
  comments ||--o{ comments : "respuestas (1 nivel)"
  posts ||--o{ post_audience : "incluir/excluir"
  audience_groups |o--o{ posts : "grupo"
  users ||--o{ notifications : "recibe"

  users {
    uuid id PK
    citext email
    citext username
    boolean is_private
    enum role "user | admin | dev"
    enum status "active | deactivated | suspended"
    boolean two_factor_enabled
  }
  posts {
    uuid id PK
    text short_id "10 caracteres, no enumerable"
    uuid author_id FK
    uuid song_id FK
    enum visibility "public | followers | group | custom | private"
    boolean is_discoverable
    int preview_start_ms
    int lyrics_offset_ms
    timestamptz hidden_at "moderación"
    timestamptz deleted_at "papelera 30 días"
  }
  post_colors {
    uuid post_id PK
    text hex
    smallint hue
    smallint sat
    smallint lum
  }
```

Diagramas por dominio (catálogo, autenticación, Space, moderación): [DOCUMENTACION_TECNICA.md](DOCUMENTACION_TECNICA.md) §2 y [DISENO_BD.md](DISENO_BD.md).

### 9.3 Las reglas que viven en la BD (y por qué)

**Razonamiento.** Si la privacidad se comprobara en TypeScript, cada consulta nueva sería una oportunidad de olvidarla. En la BD hay **una** definición, y la API filtra siempre con ella. Incluso si alguien encontrara una inyección SQL, el rol de la app no puede saltársela ni modificar sus reglas.

#### `can_view_post(viewer, post)`

```sql
CASE
  WHEN v.id IS NULL THEN false                          -- quien mira no existe o no está activo
  WHEN p.deleted_at IS NOT NULL THEN p.author_id = p_viewer   -- papelera: solo su autor
  WHEN p.author_id = p_viewer THEN true                 -- lo tuyo siempre
  WHEN v.role IN ('admin','dev') AND v.two_factor_enabled
       AND (p.is_discoverable OR <está reportado>) THEN true  -- staff con MFA: solo lo público o reportado
  WHEN a.status <> 'active' OR p.hidden_at IS NOT NULL THEN false   -- autor suspendido u oculto
  WHEN a.is_private AND NOT is_follower(p_viewer, a.id) THEN false  -- perfil privado
  WHEN p.visibility = 'public'    THEN true
  WHEN p.visibility = 'followers' THEN is_follower(p_viewer, a.id)
  WHEN p.visibility = 'group'     THEN <es miembro del grupo>
  WHEN p.audience_mode = 'include' THEN <está en la lista>
  WHEN p.audience_mode = 'exclude' THEN <no está en la lista>
  ELSE false                                            -- 'private' («Solo yo») cae aquí
END
```

| Regla | Qué hace | Qué pasaría sin ella |
|---|---|---|
| `can_view_post` | La anterior | Cualquier error en un listado filtraría posts privados |
| `can_view_profile` | Perfil privado: solo seguidores aceptados | Se verían ubicación, portada y canciones de cuentas privadas |
| `is_discoverable` (columna calculada por triggers) | Público, de cuenta pública y activa, sin ocultar ni borrar | Explorar mostraría contenido privado |
| `is_staff` / `can_moderate_user` | Jerarquía dev > admin > user, **exige MFA** | Un `Viewer` falsificado con rol admin podría moderar |
| `assert_active_actor` (trigger en cada tabla con acciones) | Una cuenta suspendida o desactivada no puede escribir | Una sesión vieja de una cuenta suspendida seguiría publicando |
| Triggers de contadores | `post_stats`, `user_stats`, `public_post_count` siempre exactos | Contadores desincronizados con concurrencia |
| `mentions_require_mutuals` | Solo se menciona a quien se sigue mutuamente | Spam de menciones a desconocidos |
| `comments_reply_check` | Respuestas de un nivel y del mismo post | Hilos infinitos o respuestas cruzadas |
| `post_media_check` | 10 medios, 8 fotos o GIF, 2 vídeos | Publicaciones gigantes saltándose la web |
| `user_badges_check` | Las otorgadas, solo la cuenta dueña con MFA | Insignias falsas |
| `posts_short_id_guard` | Genera otro enlace corto si el azar repite uno; no se puede cambiar después | Colisiones o enlaces robados |
| `moderation_log` sin UPDATE ni DELETE para la app | Auditoría inmutable | Un moderador podría borrar sus huellas |

**Lección aprendida (PL/pgSQL).** Un `CASE` que menciona `NEW.columna` falla en tablas que no tienen esa columna aunque esa rama no se ejecute: se usa `IF/ELSIF` por tabla. Y al borrar en cascada, el padre de la fila de contadores puede haber desaparecido ya: los triggers comprueban `AND EXISTS (SELECT 1 FROM <padre> ...)` (fallo real: la purga de cuentas se atascaba cada noche).

### 9.4 Mínimo privilegio

| Rol | Puede | No puede |
|---|---|---|
| `sonora_app` (la API y el worker en ejecución) | `SELECT`, `INSERT`, `UPDATE`, `DELETE`; ejecutar funciones | `DROP`, `ALTER`, `CREATE`, `TRUNCATE`; tocar `moderation_log`; cambiar de rol |
| Dueño del esquema | Todo | Solo se usa para migrar |

Lo que necesita DDL en ejecución (crear particiones) va en funciones `SECURITY DEFINER` con `search_path` fijo que solo reciben números. **Las pruebas se ejecutan con un usuario de mínimo privilegio**, así que se demuestra que la app funciona con él.

### 9.5 Rendimiento en la BD

| Técnica | Dónde | Efecto |
|---|---|---|
| Índices compuestos para cada orden de listado | `(author_id, created_at DESC, id DESC)`, `(user_id, discovered_at DESC, song_id DESC)`… | Las páginas por cursor leen solo lo necesario |
| Índices parciales | `post_colors_retry ... WHERE hex IS NULL`, solicitudes ARCO abiertas | Índices pequeños para consultas frecuentes |
| GIN con trigramas y `tsvector` | Nombres, títulos, descripciones | Búsqueda rápida sin tildes y en español |
| Tablas de contadores (`post_stats`, `user_stats`) | Mantenidas por triggers | Mostrar «7 me gusta» sin contar filas |
| `plays` particionada por mes | Reproducciones | Borrar 3 meses viejos es soltar una partición, no un `DELETE` enorme |
| Índice en cada clave foránea | Comprobado por `tests/modules/indices.test.ts` | Borrar una cuenta no recorre tablas enteras |
| `is_discoverable` antes de `can_view_post` | Ranking de «Para ti» | La función solo corre para lo no público (310 → 134 ms) |

### 9.6 Probar las reglas directamente

`apps/api/db/tests/rules_smoke.sql` ejecuta casos contra la BD de pruebas con `psql`:

```bash
docker exec -i sonora-db-test-1 psql -U sonora -d sonora_test -v ON_ERROR_STOP=1 -q < apps/api/db/tests/rules_smoke.sql
```

> En Windows, ejecútalo desde Bash: PowerShell estropea el UTF-8 al redirigir archivos.

---

## 10. Migraciones: qué son y cómo se hacen

### 10.1 Qué es una migración y para qué sirve

Una migración es **un archivo SQL con un cambio del esquema** (crear una tabla, añadir una columna, un índice, una función). Las migraciones se aplican en orden y la BD recuerda cuáles ya tiene en la tabla `schema_migrations`.

Sirven para:

- **Reproducir la BD en cualquier sitio**: tu equipo, la BD de pruebas, el CI y producción quedan idénticos aplicando los mismos archivos.
- **Versionar el esquema con el código**: cada cambio va en el mismo commit que el código que lo usa.
- **Desplegar sin pasos manuales**: el worker aplica las pendientes al arrancar.
- **Poder deshacer**: cada archivo trae su sección para revertirlo.

```mermaid
flowchart LR
  A["0001_base.sql"] --> B["0002_catalog.sql"] --> C["…"] --> D["0041_color_portadas.sql"]
  D --> T[("schema_migrations<br/>versiones aplicadas")]
```

### 10.2 El formato (dbmate)

Sonora usa **dbmate**: archivos `.sql` con dos secciones. El nombre empieza por la fecha y hora, lo que fija el orden.

```sql
-- db/migrations/20261220000041_color_portadas.sql

-- migrate:up
CREATE TABLE post_colors (
  post_id    uuid PRIMARY KEY REFERENCES posts (id) ON DELETE CASCADE,
  hex        text CHECK (hex ~ '^#[0-9a-f]{6}$'),
  ...
);
CREATE INDEX post_colors_retry ON post_colors (checked_at) WHERE hex IS NULL;

-- migrate:down
DROP TABLE post_colors;
```

- `migrate:up` es lo que se aplica. Se ejecuta **dentro de una transacción**: si una línea falla, no queda nada a medias.
- `migrate:down` deshace exactamente lo anterior.

### 10.3 Comandos

| Comando (desde la raíz) | Qué hace |
|---|---|
| `npm run db:new <nombre> -w @sonora/api` | Crea `db/migrations/<fecha>_<nombre>.sql` con las dos secciones vacías |
| `npm run db:migrate -w @sonora/api` | Aplica las pendientes en la BD de desarrollo (`DATABASE_URL`) |
| `npm run db:test:migrate -w @sonora/api` | Lo mismo en la BD de pruebas (`TEST_DATABASE_URL`); `npm test` lo hace solo |
| `npm run db:rollback -w @sonora/api` | Revierte la última |
| `npm run db:types -w @sonora/api` | Regenera `src/server/db/types.generated.ts` leyendo la BD real (Kysely) |

### 10.4 Flujo completo para cambiar el esquema

```mermaid
flowchart TB
  N["1. db:new mi_cambio"] --> E["2. Escribir up y down"]
  E --> M["3. db:migrate (y db:test:migrate)"]
  M --> T["4. db:types: tipos nuevos"]
  T --> C["5. Usar las columnas en el módulo dueño"]
  C --> P["6. Pruebas + rules_smoke.sql"]
  P --> G["7. Commit con el código"]
  G --> D["8. Despliegue: el worker la aplica antes que la API"]
```

### 10.5 Reglas que no se rompen

1. **Nunca se edita una migración publicada.** Ya está aplicada en producción; cambiarla no la vuelve a ejecutar y deja las bases distintas. Se crea una nueva.
2. **Cada clave foránea nueva lleva su índice** (o una justificación en `tests/modules/indices.test.ts`, que falla si falta).
3. **Tablas nuevas con acciones de usuario** llevan el trigger `assert_active_actor`.
4. **Valores nuevos de un enum** no se pueden usar como literal en la misma transacción (ni en un índice parcial): en un `CHECK`, `kind::text IN (...)`.
5. **Después de migrar, `db:types`.** Si no, el código no ve las columnas nuevas y no compila.

### 10.6 Si Windows bloquea dbmate

El Control de aplicaciones de Windows puede bloquear `dbmate.exe`. **No se desactiva la protección**: se usa `scripts/migrar-docker.sh`, que hace lo mismo que dbmate con `psql` dentro del contenedor (sección `migrate:up` en una transacción y la versión en `schema_migrations`).

```bash
bash scripts/migrar-docker.sh sonora-db-1 sonora apps/api/db/migrations
bash scripts/migrar-docker.sh sonora-db-test-1 sonora_test apps/api/db/migrations
# Revertir una concreta:
bash scripts/migrar-docker.sh sonora-db-test-1 sonora_test apps/api/db/migrations down 20261220000041
```

### 10.7 Si una migración falla

| Dónde | Qué pasa | Qué hacer |
|---|---|---|
| Local | La transacción se deshace; `schema_migrations` no cambia | Corregir el archivo (aún no está publicado) y volver a aplicar |
| CI | El paso de pruebas falla y no se despliega nada | Igual |
| Producción | El worker no arranca (el pre-despliegue falla) y la API vieja sigue funcionando con el esquema viejo | No desplegar la API nueva; crear una migración nueva que corrija; desplegar el worker otra vez |

---

## 11. Frontend: la web

### 11.1 Estructura

```
apps/web/src/
├─ proxy.ts             CSP con nonce por petición, reenvío de /api/*, dirección única
├─ app/                 Rutas (App Router de Next.js 16)
│  ├─ layout.tsx        Layout raíz: fuentes, tema oscuro, proveedores, connection()
│  ├─ globals.css       Tokens de color, vidrio, aurora, movimiento
│  ├─ (landing)/        Presentación para quien no tiene sesión
│  ├─ (auth)/           login, register, check-email, mfa, forgot-password, reset-password
│  ├─ (app)/            La red social: inicio, explorar, perfil (u), post (p), publish,
│  │                    search, library, notificaciones, song, artist, tag, settings,
│  │                    onboarding, staff
│  └─ (legal)/          términos y privacidad
├─ components/
│  ├─ ui/               Primitivas (botón, diálogo, menú, select…) sobre Radix, en vidrio
│  ├─ app/              Estructura: cabecera, barra del móvil, reproductor, tutorial, avisos
│  ├─ post/             Tarjeta, muro, carrusel, comentarios, letra, publicar, editar
│  ├─ explore/          Lienzo infinito, filtro, fichas
│  ├─ space/            Space del perfil y estado
│  ├─ profile/          Recortador, fondo, compartir perfil
│  └─ gif/, staff/, brand/, landing/
├─ lib/                 api(), cliente de Better Auth, hooks, CSP, utilidades
└─ stores/player.ts     Reproductor global (Zustand)
```

### 11.2 Cómo fluyen los datos

```mermaid
flowchart LR
  P[Pantalla] --> Q["useQuery / useInfiniteQuery<br/>TanStack Query: caché"]
  Q --> A["lib/api.ts<br/>fetch con cookie y tiempo límite"]
  P --> AC["lib/auth-client.ts<br/>Better Auth: login, MFA, passkeys"]
  A -->|"/api/*"| API[(API)]
  AC -->|"/api/auth/*"| API
  P --> ST["stores/player.ts<br/>canción actual y cola"]
  ST --> AU[["&lt;audio&gt; o reproductor oficial"]]
  T{{"@sonora/contracts"}} -.->|tipos| Q
```

- **Única puerta a los datos:** `lib/api.ts` y el cliente de Better Auth. Ningún componente hace SQL ni importa código del servidor (ESLint lo impide).
- **Caché:** TanStack Query guarda cada respuesta por su clave y la renueva al volver a la pestaña (los muros no, para no reordenarse mientras lees).
- **Estado global mínimo:** solo el reproductor, que vive en el layout y sigue sonando al cambiar de pantalla.

### 11.3 `lib/`: funciones de apoyo

| Archivo | Funciones | Para qué | Si falla |
|---|---|---|---|
| `api.ts` | `api<T>(path, opts)` | Llama a la API con `credentials: "include"`, JSON o multipart y un **tiempo límite** (20 s; 120 s en subidas) hecho a mano para que funcione en iOS antiguos | Lanza `ApiError` con el código y el mensaje en español de la API; si se agota el tiempo, «La conexión está tardando demasiado»; si un proxy devuelve HTML, «El servidor no respondió bien» |
| | `errorMessage(e)` | Texto para mostrar a partir de cualquier error | «No se pudo conectar. Revisa tu conexión.» |
| | `safeNext(valor)` | Ruta de vuelta tras entrar (`?next=`), solo del propio sitio | `//otro.com` o `https://…` vuelven a `/` (evita la redirección abierta) |
| | `webUrl(path)` | Dirección absoluta para los retornos de la API | — |
| `auth-client.ts` | `authClient`, `authErrorMessage` | Cliente de Better Auth (entrar, registrarse, MFA, passkeys, Google) | Mensajes traducidos |
| `hooks.ts` | `useMe`, `useGenres`, `usePlayerMode`, `useGoogleSignIn`, `useGifsEnabled`, `useLyricsEnabled`, `isStaff` | Consultas comunes con su caché | Cada pantalla muestra su estado de error |
| `csp.ts` | `contentSecurityPolicy(nonce)` | Construye la CSP (ver §11.6) | — |
| `edge.ts` | `edgeTarget`, `EDGE_HEADER` | A dónde reenviar `/api/*` con la cabecera secreta | Sin variables, `null`: se usa el rewrite normal |
| `canonical.ts` | `canonicalRedirect` | `*.vercel.app` → `sonora.kikisait0.me` (308) | — |
| `cover.ts` | `cover(url, tamaño)`, `coverSrcSet`, `isCover` | Pide la portada del tamaño justo (250, 500, 1000 px) | — |
| `fade-img.ts` | `fadeImg` | Fundido al cargar una imagen; nunca oculta las que ya están en caché ni las que fallan | Si falla, la imagen se ve sin fundido |
| `lazy-part.tsx` | `lazyPart` | Carga bajo demanda de diálogos pesados; si no hay conexión, avisa y reintenta la próxima vez | Antes, un diálogo sin descargar tumbaba toda la app (fallo real corregido) |
| `colors.ts` | `safeHex`, `luminance`, `prefersDarkText`, `SWATCHES` | Colores de las personas, siempre `#rrggbb` validado | Un color inválido se ignora |
| `explore-button.ts` | `useButtonPrefs`, `saveButtonPrefs`, `EXPLORE_COLORS`, `colorFromParam`, `inkOn` | Preferencias del botón de filtros y colores del filtro de Explorar, validadas campo a campo | Un valor manipulado vuelve al de siempre |
| `recent-searches.ts`, `search-prefs.ts` | Búsquedas recientes y qué sugiere el buscador | Solo en el dispositivo (`localStorage`) | Sin almacenamiento, vale para esa visita |
| `sounds.ts` | `play(sonido)`, `soundsEnabled` | Sonidos sutiles sintetizados con Web Audio (sin archivos) | Sin Web Audio, silencio |
| `time.ts` | `timeAgo`, `fullDate`, `postTime` | «hoy, 2:32 p. m.», «hace 3 h» | — |
| `tour.ts` | `startTour` | Abre el tutorial | — |
| `fonts.ts` | `FONTS`, `fontClass` | Las 8 tipografías del usuario (el mismo catálogo que la API y la BD) | — |
| `server-api.ts` | `serverApi`, `publicCard` | Lecturas públicas desde el servidor de la web (tarjeta para compartir) | — |

### 11.4 `stores/player.ts`: el reproductor

```ts
const usePlayer = create((set, get) => ({
  current: null, queue: [], playing: false,
  async play(post, queue) {
    if (get().current?.id === post.id) return get().toggle();   // mismo post: pausa/sigue
    set({ current: post, loading: true });
    const { playable } = await api(`/api/posts/${post.id}/play`);
    if (!playable) return set({ error: "Audio no disponible" });
    audio.src = post.previewStartSec > 0 ? `${playable.url}#t=${post.previewStartSec}` : playable.url;
    await audio.play();
  },
  // toggle, seek, next, prev, addListened (cuenta la reproducción a los 5 s)
}));
```

**Optimización:** cada tarjeta lee del reproductor solo lo suyo (`usePlayer((s) => s.current?.id === post.id)`). Antes se suscribían al estado entero y pulsar reproducir volvía a pintar todo el muro (464 → 88 ms de respuesta).

### 11.5 Pantallas y componentes clave

| Pantalla | Componentes | Qué hay que saber |
|---|---|---|
| `/` Inicio | `PostFeed`, `PostCard`, `Suggestions`, `WelcomeSteps`, `Tour` | Sin sesión, `proxy.ts` muestra la presentación (solo mira si existe la cookie, no toca la BD) |
| `/explorar` | `ExploreCanvas`, `ExploreFilter`, `PostSheet`, `CatalogSheet`, `SheetFrame` | Lienzo virtualizado (unas 60 fichas montadas aunque haya cientos), inercia, zoom, teclado y vista de lista accesible. Las fichas van en un portal para quedar por encima de la barra del móvil |
| `/p/:id` | `PostCard`, `SongPanel`, `PostLyrics`, `Comments`, `GifPicker` | Acepta el enlace corto o el uuid |
| `/publish` | `TrackPicker`, `MediaPicker`, `LyricsPicker`, `PostStylePicker`, `VisibilityPicker`, `MentionTextarea` | Las fotos se suben al elegirlas; vista previa en vivo con `PostCard preview` |
| `/u/:usuario` (y `/@usuario`) | `SpaceEditor`, `SpaceTileView`, `Backdrop`, `BadgeRow`, `ShareProfile` | El Space se edita arrastrando, con teclado y con «mantener pulsado» en el móvil |
| `/settings` | `SettingsNav`, `PrivacySettings`, secciones | Índice pegado que marca dónde estás |
| `/staff` | `OwnerPanel` | Solo staff con MFA; la cuenta dueña ve métricas, insignias y equipo |
| Todas | `AppShell`, `MobileNav`, `PlayerBar`, `NotificationsBell`, `TermsUpdate`, `UiSounds` | Cabecera, barra inferior en el móvil, reproductor persistente, reaceptación de términos |

### 11.6 Seguridad en la web

| Medida | Dónde | Qué evita |
|---|---|---|
| CSP con **nonce** nuevo en cada petición, `strict-dynamic`, sin `'unsafe-inline'` en scripts | `proxy.ts` + `lib/csp.ts` | Que un script inyectado se ejecute (XSS) |
| `connect-src` solo la web y la API; imágenes y audio solo del bucket y de los proveedores; iframes solo de los reproductores oficiales; `frame-ancestors 'none'`; `object-src 'none'` | `lib/csp.ts` | Exfiltrar datos a otro dominio; *clickjacking* |
| HSTS con preload, `nosniff`, `X-Frame-Options: DENY`, COOP y CORP `same-origin`, `Permissions-Policy`, `Referrer-Policy` | `next.config.ts` | Rebajar a http, adivinar tipos, incrustar la web |
| React escapa todo el texto | Componentes | Un `<script>` en una descripción se ve como texto |
| `safeNext` | Login y MFA | Redirección abierta tras entrar |
| Colores solo `#rrggbb` validado | `lib/colors.ts` | CSS inyectado con el color de un perfil |
| Datos personales nunca en la URL | `check-email` usa `sessionStorage` | Que el correo quede en el historial o en la cabecera Referer |
| `error.tsx` y `global-error.tsx` | `app/` | Pantalla en blanco ante un error inesperado |

**Lección aprendida.** La CSP con nonce exige HTML generado en cada petición: el layout raíz llama a `connection()`. Si se volvieran a precompilar las páginas, los scripts perderían el nonce y la web dejaría de funcionar.

### 11.7 Identidad visual y movimiento

- **«Vidrio»:** blanco y negro; superficies `.glass` / `.glass-strong`; lo activo en blanco sólido con texto negro; títulos en Bricolage Grotesque (`.font-display`); el único color libre es el tono que elige cada persona para su perfil.
- **Movimiento:** solo `transform` y `opacity`, con los tokens `--ease-out`, `--ease-in` y `--dur-*`; nunca `transition-all`. Todo se apaga con «reducir movimiento». Las transiciones entre pantallas usan `<ViewTransition>` de React en `app-shell.tsx`.
- **Accesibilidad:** contraste AA, «Saltar al contenido», foco visible, diálogos con trampa de foco, vista de lista para Explorar, `aria-pressed` en los interruptores.

### 11.8 Qué pasa si la API falla, vista desde la web

| Situación | Qué ve la persona |
|---|---|
| API caída | Aviso «No se pudo cargar…» con «Reintentar» en cada pantalla, nunca una pantalla en blanco |
| API lenta | Esqueletos con brillo mientras espera; a los 20 s, aviso de conexión lenta |
| API responde 500 o HTML | «El servidor no respondió bien. Inténtalo de nuevo en un momento.» |
| Sin conexión a mitad de uso | Al volver la conexión, sigue cargando |
| 429 | El mensaje de la API («Demasiadas peticiones; espera un momento») |

---

## 12. Docker: para qué se usa y cómo

### 12.1 Qué es Docker, en corto

Docker ejecuta programas dentro de **contenedores**: cajas aisladas que traen todo lo que el programa necesita (su sistema, sus librerías, su configuración). Una **imagen** es la receta congelada; un **contenedor** es esa receta en marcha.

Sonora usa Docker para dos cosas distintas:

| Uso | Archivo | Para qué |
|---|---|---|
| **Infraestructura local** | `docker-compose.yml` | Tener en tu equipo, con un comando, la misma base de datos, almacenamiento y correo que en producción, sin instalarlos |
| **Imágenes de producción** | `apps/api/Dockerfile`, `apps/web/Dockerfile` | Que Railway (o cualquier otro proveedor) construya y arranque la API y el worker siempre igual |

### 12.2 `docker-compose.yml`: la infraestructura local

```mermaid
flowchart LR
  subgraph "Tu equipo (127.0.0.1)"
    API["npm run dev:api<br/>:4000"] --> DB[("db<br/>postgres:17<br/>:5442")]
    TEST["npm test"] --> DBT[("db-test<br/>postgres:17 en memoria<br/>:5443")]
    API --> ST[("storage<br/>RustFS (S3)<br/>:9000, consola :9001")]
    API --> ML["mail<br/>Mailpit<br/>SMTP :1025, web :8025"]
    WEB["npm run dev:web<br/>:3000"] --> API
  end
```

| Servicio | Imagen | Puerto local | Para qué | Detalle |
|---|---|---|---|---|
| `db` | `postgres:17` | 5442 | BD de desarrollo | Volumen `db-data`: los datos sobreviven a reinicios |
| `db-test` | `postgres:17` | 5443 | BD de las pruebas | En memoria (`tmpfs`): rápida y se vacía al reiniciar; `npm test` la vuelve a migrar |
| `storage` | `rustfs/rustfs` | 9000 (API S3), 9001 (consola) | Almacenamiento compatible con S3 | Sustituye a MinIO, que dejó de publicar imágenes. El bucket lo crea la API la primera vez |
| `mail` | `axllent/mailpit` | 1025 (SMTP), 8025 (web) | Captura los correos | Abre http://localhost:8025 para ver los correos de verificación |

**Endurecimiento del entorno local:** los puertos solo escuchan en `127.0.0.1` (antes en todas las interfaces: cualquiera en tu red podía conectarse a la BD con la contraseña de desarrollo) y `no-new-privileges` en todos los contenedores. Las contraseñas de este archivo son **solo para desarrollo**.

| Comando | Qué hace |
|---|---|
| `npm run infra:up` | `docker compose up -d`: arranca los cuatro servicios |
| `npm run infra:down` | Los detiene (los volúmenes se conservan) |
| `docker compose ps` | Estado de cada servicio |
| `docker compose logs -f db` | Registros de la BD |
| `docker compose down -v` | Detiene **y borra los datos locales** (útil para empezar de cero) |
| `docker exec -it sonora-db-1 psql -U sonora -d sonora` | Consola SQL de la BD de desarrollo |

### 12.3 Los Dockerfile de producción

Son **multietapa**: cada etapa parte de la anterior y la imagen final solo contiene lo necesario para ejecutar.

```mermaid
flowchart LR
  D["deps<br/>npm ci (solo el paquete)"] --> B["build<br/>next build"]
  B --> W["worker<br/>+ cliente de Postgres 18<br/>tsx src/worker/index.ts"]
  B --> A["api (última etapa)<br/>.next/standalone<br/>node apps/api/server.js"]
```

| Etapa | Qué hace | Por qué |
|---|---|---|
| `deps` | Copia los `package.json` y ejecuta `npm ci` del paquete | Docker reutiliza esta capa mientras no cambien las dependencias: builds más rápidos |
| `build` | Compila con `next build` en modo `standalone` | Next genera una carpeta con solo lo que el servidor necesita |
| `worker` | Añade el cliente de Postgres para `pg_dump` | Las copias de seguridad |
| `api` (o `web`) | Copia solo el resultado compilado | Imagen pequeña |

**Medidas de seguridad en las imágenes:**

- Usuario `sonora` sin privilegios (nunca root).
- El código pertenece a root y es de **solo lectura** para el proceso; solo `.next/cache` es escribible. Si alguien comprometiera el proceso, no podría reescribir el código.
- Se eliminan `npm`, `npx` y `corepack` de la imagen final (no hacen falta para ejecutar).
- `apk upgrade` aplica los parches del sistema.
- `HEALTHCHECK` contra `/api/health` (API) o `/terminos` (web).

**Lección aprendida:** Docker construye por defecto la **última** etapa. Por eso la de la API va al final y el worker se pide con `--target worker`.

```bash
docker build -f apps/api/Dockerfile -t sonora-api .
docker build -f apps/api/Dockerfile --target worker -t sonora-worker .
docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=/ -t sonora-web .
```

> Los tres se construyen **desde la raíz** del monorepo (el punto final), porque necesitan `packages/contracts`.

---

## 13. Guía: correr Sonora en tu propia máquina

### 13.1 Requisitos

| Herramienta | Versión | Para qué |
|---|---|---|
| **Git** | Cualquiera reciente | Descargar el proyecto |
| **Node.js** | **24** (el proyecto usa 24.12) | Ejecutar la API, la web y las herramientas |
| **npm** | El que trae Node | Dependencias (workspaces) |
| **Docker Desktop** (o Docker Engine + Compose) | Reciente | Base de datos, almacenamiento y correo |
| Un editor (VS Code recomendado) | — | — |
| En Windows: **Git Bash** | — | Para los scripts `.sh` |

No hace falta instalar Postgres ni nada más: todo lo demás va en Docker.

### 13.2 Paso a paso

```mermaid
flowchart TB
  A["1. git clone"] --> B["2. npm install"]
  B --> C["3. Copiar los .env"]
  C --> D["4. npm run infra:up"]
  D --> E["5. Migrar la BD"]
  E --> F["6. (Opcional) datos de demostración"]
  F --> G["7. API en :4000"]
  G --> H["8. Web en :3000"]
  H --> I["9. Crear cuenta y verificar en Mailpit"]
```

**1. Descargar el proyecto**

```bash
git clone https://github.com/kikisaito/sonora.git
cd sonora
```

**2. Instalar dependencias** (los tres paquetes a la vez gracias a los workspaces)

```bash
npm install
```

**3. Crear los archivos de configuración**

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Los valores de ejemplo funcionan tal cual con Docker. Solo conviene cambiar dos en `apps/api/.env`:

- `BETTER_AUTH_SECRET`: genera uno con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
- `DEMO_PASSWORD`: si vas a usar los datos de demostración (12 caracteres o más).

Google, GIPHY y Resend son opcionales: sin sus claves, esas funciones simplemente no aparecen.

**4. Arrancar la infraestructura**

```bash
npm run infra:up
docker compose ps    # espera a que db diga "healthy"
```

**5. Crear las tablas**

```bash
npm run db:migrate -w @sonora/api
```

Si Windows bloquea `dbmate.exe` (Control de aplicaciones), no desactives la protección; usa el script alternativo desde Git Bash:

```bash
bash scripts/migrar-docker.sh sonora-db-1 sonora apps/api/db/migrations
```

**6. (Opcional) Datos de demostración**: 10 personas y 18 publicaciones reales, con la contraseña de `DEMO_PASSWORD`.

```bash
npm run seed:demo -w @sonora/api
```

**7. Arrancar la API** (terminal 1)

```bash
npm run dev:api
curl http://localhost:4000/api/health   # {"status":"ok",...}
```

**8. Arrancar la web** (terminal 2)

```bash
npm run dev:web
```

Abre http://localhost:3000.

**9. Crear una cuenta.** Regístrate con cualquier correo (por ejemplo `yo@prueba.test`). El correo de verificación no sale a internet: ábrelo en **http://localhost:8025** (Mailpit) y pulsa el enlace.

**10. (Opcional) El worker** (terminal 3), para recomendaciones, colores, insignias y limpiezas:

```bash
npm run worker -w @sonora/api
# o una sola tarea:
npm run worker -w @sonora/api -- --once post-colors
```

### 13.3 Comandos del día a día

| Comando (desde la raíz) | Qué hace |
|---|---|
| `npm run typecheck` | Tipos de los tres paquetes, incluido el contrato |
| `npm run lint` | Estilo y la frontera web/API (sin avisos permitidos) |
| `npm test` | Pruebas de la API (migra primero la BD de pruebas) y de la web |
| `npm run test:stress -w @sonora/api` | Concurrencia y carga (~1 min, 10 000 publicaciones) |
| `npm run build` | Compila la API y la web para producción |
| `npm run db:types -w @sonora/api` | Regenera los tipos tras una migración |
| `npm run start -w @sonora/web` | Sirve la web compilada (tras `npm run build -w @sonora/web`) |

Antes de hacer commit deben pasar `npm run typecheck`, `npm run lint` y `npm test`; el CI repite todo eso más las reglas SQL y los dos builds.

### 13.4 Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `dbmate.exe` bloqueado en Windows | Control de aplicaciones | `bash scripts/migrar-docker.sh …` (§10.6) |
| `ECONNREFUSED 127.0.0.1:5442` | Docker no está arrancado | Abre Docker Desktop y `npm run infra:up` |
| Puerto 3000 o 4000 ocupado | Un servidor anterior sigue vivo | Ciérralo; en PowerShell: `Get-NetTCPConnection -LocalPort 3000` para ver el proceso |
| 403 «Origen no permitido» | `WEB_URL` no coincide con la dirección desde la que abres la web | Usa `http://localhost:3000` (no `127.0.0.1`) o ajusta `WEB_URL` |
| No llega el correo | En local nunca sale a internet | Míralo en http://localhost:8025 |
| 429 al entrar varias veces | Límites de inicio de sesión | Espera un minuto o, solo en local, `docker exec sonora-db-1 psql -U sonora -d sonora -c "delete from auth_rate_limits;"` |
| Cambié `auth/auth.ts` y no pasa nada | Better Auth vive en `globalThis` | Reinicia `npm run dev:api` |
| Las pruebas fallan tras reiniciar Docker | La BD de pruebas vive en memoria | `npm test` la vuelve a migrar; si no, `npm run db:test:migrate -w @sonora/api` |
| El código no ve una columna nueva | Faltan los tipos | `npm run db:types -w @sonora/api` |
| PowerShell rompe tildes al pasar un `.sql` a `psql` | Codificación | Usa Bash para redirigir archivos |

---

## 14. Dependencias

### 14.1 API (`apps/api`)

| Paquete | Para qué | Riesgo y cómo se controla |
|---|---|---|
| `next` 16.5.1 | Servidor HTTP y rutas `/api` | Versión fijada; Dependabot avisa de parches |
| `react`, `react-dom` | Requisito de Next | — |
| `kysely` | Consultas SQL con tipos | Prohibidos `sql.raw`, `sql.lit`, `sql.id`, `sql.ref` (auditoría automática) |
| `pg` | Driver de Postgres | Pool con tiempos máximos |
| `better-auth`, `@better-auth/passkey` | Cuentas, sesiones, MFA, passkeys | Un solo hook `before` y uno `after`; pruebas de MFA, bloqueo y passkeys |
| `zod` | Validación de toda entrada | — |
| `sharp` | Procesar imágenes | Solo recibe archivos ya identificados por sus bytes; límite de píxeles |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | Almacenamiento y URLs firmadas | Bucket privado |
| `nodemailer` | SMTP en local | En producción se usa la API de Resend |
| `pg-boss` | Cola de tareas del worker | Solo ESM |
| `@sonora/contracts` | Tipos del contrato | Sin código |
| Desarrollo: `typescript`, `vitest`, `eslint`, `eslint-config-next`, `dbmate`, `kysely-codegen`, `tsx`, `@types/*` | Compilar, probar, migrar, generar tipos, ejecutar scripts | No llegan a producción |

### 14.2 Web (`apps/web`)

| Paquete | Para qué |
|---|---|
| `next` 16.5.1, `react` 19.3.1 | Framework de la interfaz |
| `@tanstack/react-query` | Caché y paginación de las peticiones |
| `zustand` | Estado del reproductor |
| `better-auth`, `@better-auth/passkey` | Cliente de inicio de sesión, MFA y passkeys |
| `radix-ui`, `shadcn`, `class-variance-authority`, `cn` | Componentes accesibles (diálogos, menús, select…) y sus variantes |
| `lucide-react` | Iconos |
| `sonner` | Avisos emergentes (toasts) |
| `next-themes` | Tema oscuro |
| `qrcode` | Código QR al activar el MFA |
| `tw-animate-css` | Animaciones de entrada de Radix |
| Desarrollo: `tailwindcss` 4.3.3, `@tailwindcss/turbopack`, `typescript`, `vitest`, `eslint` | Estilos, tipos, pruebas |

### 14.3 Herramientas fuera de npm

| Herramienta | Dónde | Para qué |
|---|---|---|
| Docker y Docker Compose | Local y Railway | Infraestructura e imágenes |
| PostgreSQL 17 (18 el cliente de copias) | Docker y Railway | Base de datos |
| RustFS | Docker | S3 local |
| Mailpit | Docker | Correo local |
| GitHub Actions, CodeQL, Dependabot, OWASP ZAP | GitHub | CI, análisis estático, avisos de dependencias, escaneo dinámico (manual) |
| Playwright (solo scripts de estrés del front) | Local | Escenarios en un navegador real |

**Control de dependencias:** `npm audit --omit=dev --audit-level=high` en cada CI (0 vulnerabilidades), Dependabot semanal para npm y mensual para Actions y Docker, y `package-lock.json` versionado para que todas las instalaciones sean idénticas. Licencias de terceros: [LICENCIAS_TERCEROS.md](LICENCIAS_TERCEROS.md).

---

## 15. Seguridad: cómo podría vulnerarse y qué lo impide

### 15.1 Cómo se razonó: defensa en profundidad

La idea guía es que **ninguna defensa dependa de otra**. Si una capa falla, la siguiente sigue protegiendo.

```mermaid
flowchart TB
  A["Atacante"] --> L1["1. Red e infraestructura<br/>Vercel y Railway, HTTPS, HSTS"]
  L1 --> L2["2. Proxy de la API<br/>tamaño, límite por IP y global, CORS, entrada única"]
  L2 --> L3["3. route()<br/>sesión, CSRF por Origin, errores seguros"]
  L3 --> L4["4. Módulos<br/>Zod, safeText, límites por acción, ids validados"]
  L4 --> L5["5. Base de datos<br/>privacidad en SQL, triggers, mínimo privilegio, SQL parametrizado"]
  L5 --> D[("Datos")]
```

Referencias usadas: **OWASP Top 10 (2021)**, **OWASP ASVS 4.0**, la guía de pruebas WSTG y la **LFPDPPP** (ley mexicana de datos personales).

### 15.2 Matriz de amenazas

Para cada ataque: cómo se intentaría, qué lo impide hoy y qué se podría añadir.

| # | Ataque | Cómo se intentaría | Qué lo impide hoy | Mejora posible |
|---|---|---|---|---|
| 1 | **Inyección SQL** | `' OR 1=1 --` en la búsqueda, un cursor o un @usuario | Todas las consultas son parametrizadas (Kysely); auditoría automática que falla si aparece `sql.raw` o SQL concatenado; 27 técnicas probadas en 10 puntos de entrada; rol `sonora_app` sin DDL | — |
| 2 | **XSS** (inyectar scripts) | `<img src=x onerror=…>` en una descripción o un nombre | React escapa el texto; CSP con nonce sin `'unsafe-inline'` en scripts; `safeText` | Quitar también `'unsafe-inline'` de estilos cuando las librerías lo permitan |
| 3 | **CSRF** (acciones con tu cookie desde otra web) | Un formulario oculto en otro sitio que hace POST a la API | Cookie `SameSite=Lax`; la API exige `Origin` igual a la web en toda petición que cambia datos | — |
| 4 | **IDOR** (ver lo de otro cambiando un id) | `GET /api/posts/<id ajeno privado>` | `can_view_post` en la BD; 404 igual que si no existiera; enlaces cortos aleatorios de ~59 bits | — |
| 5 | **Escalada de privilegios** | Falsificar un `Viewer` con rol admin, o ser admin sin MFA | El `Viewer` lo construye el servidor; `requireStaff` exige MFA; `is_staff` y `can_moderate_user` lo vuelven a exigir en SQL | MFA obligatorio también para cuentas con muchos seguidores |
| 6 | **Fuerza bruta de contraseñas** | Probar miles de contraseñas | Límites por IP (proxy y Better Auth), bloqueo por cuenta (10 fallos → 15 min), contraseñas de 12+ caracteres y filtradas rechazadas | CAPTCHA (Cloudflare Turnstile) en el registro |
| 7 | **Enumeración de cuentas** | Ver si un correo «ya existe» al registrarse o recuperar la contraseña | Misma respuesta y tiempos equivalentes exista o no | — |
| 8 | **Secuestro de cuenta con Google** | Registrar tu correo sin verificar y esperar a que entres con Google | La cuenta sin verificar se borra al entrar con Google; nunca se unen | — |
| 9 | **Robo de cookie** | XSS o red insegura | Cookie `httpOnly` (JS no la lee), `Secure`, HSTS con preload; para tocar el MFA en cuentas sin contraseña hace falta una sesión de menos de 10 min | Revocar sesiones desde Ajustes («cerrar en todos los dispositivos») |
| 10 | **DoS de aplicación** | Miles de peticiones válidas, consultas caras | Límite por IP y global en memoria, límites por persona y acción, descarte de carga por espera estimada, tiempos máximos, «Para ti» reutilizado y limitado | — |
| 11 | **DDoS volumétrico** | Gigabits de tráfico | Solo la infraestructura (Vercel y Railway absorben parte) | Cloudflare delante de la API y `EDGE_SECRET` activo |
| 12 | **Saltarse la web** | Llamar directamente a la dirección de Railway e inventar `x-vercel-forwarded-for` | `edge-guard.ts` lo rechaza **si `EDGE_SECRET` está configurado**; si no, siguen frenando el bloqueo por cuenta y los límites por persona | **Configurar `EDGE_SECRET` en Vercel y Railway** (pendiente) |
| 13 | **Archivos maliciosos** | SVG con JS, HTML disfrazado, bomba de descompresión, vídeo con duración falsa | Tipo por los bytes; 25 Mpx; 300 fotogramas; duración real; metadatos borrados; 10 000 vídeos mutados sin fallos | — |
| 14 | **SSRF** (hacer que el servidor pida URLs internas) | Dar una URL de portada `http://169.254.169.254/` o un GIF de otro dominio | Lista blanca de dominios https; `fetchImage` sin redirecciones; los GIF solo por id | — |
| 15 | **Suplantación con Unicode** | Nombres con caracteres invisibles o invertidos | `cleanText` los elimina | — |
| 16 | **Fuga de errores** | Provocar errores para ver tablas o rutas | `fromDbError` y `toHttpError`: solo código, mensaje y un `errorId` | — |
| 17 | **Bucket público** | Listar o leer fotos sin permiso | Bucket privado, URLs firmadas de 2 h, rutas con forma fija | Bajar el TTL si hace falta revocar al instante |
| 18 | **Clickjacking** | Incrustar Sonora en un iframe invisible | `X-Frame-Options: DENY` y `frame-ancestors 'none'` | — |
| 19 | **Redirección abierta** | `/login?next=//sitio-malo.com` | `safeNext` | — |
| 20 | **Contrabando de peticiones** | `Transfer-Encoding` junto a `Content-Length` | Cualquier `Transfer-Encoding` → 411 | — |
| 21 | **Dependencia comprometida** | Un paquete de npm con código malicioso | `package-lock.json`, `npm audit` en el CI, Dependabot, CodeQL | Revisar a mano cada actualización mayor |
| 22 | **Secretos expuestos** | Clave en git o en el JavaScript público | `.env` fuera de git; nada secreto en `NEXT_PUBLIC_*`; mapas de código no se sirven; revisado el historial | Rotar los secretos con periodicidad |
| 23 | **Pérdida de datos** | Borrado accidental o ransomware | Copias diarias cifradas (14 días), papelera de 30 días, `moderation_log` inmutable | Copiar las copias también fuera de Railway |
| 24 | **Abuso de terceros a través de Sonora** | Buscar sin freno para agotar la cuota de GIPHY o golpear a Deezer | Límites por persona, cachés, peticiones iguales compartidas, cortacircuitos | — |
| 25 | **Datos personales en la URL** | El correo en `?email=` queda en historiales y registros | Se pasa por `sessionStorage` | — |

### 15.3 Privacidad y cumplimiento (LFPDPPP)

- **Consentimiento expreso y trazable:** casillas separadas y desmarcadas; `consent_records` guarda versión, IP cifrada, navegador y hora exacta, y no se puede modificar.
- **Cifrado en reposo** de IPs y solicitudes ARCO (AES-256-GCM).
- **Derechos ARCO:** exportación JSON de todos tus datos, solicitudes con plazo de 20 días hábiles, panel del staff con MFA.
- **Oposición al perfilado:** sin afinidades ni similitud para quien se opone, y nadie usa sus datos para perfilar a otros.
- **Minimización:** el panel de métricas nunca ve correos, IPs ni contenido privado; los registros de seguridad no llevan datos personales.

Detalle: [CUMPLIMIENTO.md](CUMPLIMIENTO.md) y [AVISO_DE_PRIVACIDAD.md](AVISO_DE_PRIVACIDAD.md).

---

## 16. Endurecimiento aplicado (hardening)

El endurecimiento se hizo por rondas: en cada una se escribieron pruebas de ataque y de estrés **antes** de corregir, se ejecutaron (muchas fallaron), se corrigió y se repitió hasta que todo pasó.

### 16.1 Cronología

| Versión | Qué se endureció | Fallos reales encontrados |
|---|---|---|
| 1.0–1.1 | OWASP Top 10 completo; anti-DoS en 7 capas | 15 de seguridad (por ejemplo, `getProfileById("")` devolvía el perfil de otra persona; cuentas suspendidas seguían publicando) y 16 de DoS (no había ningún límite por IP) |
| 1.2 | Inyección SQL en profundidad, mínimo privilegio, MFA | La app se conectaba como dueña del esquema; un nombre de tabla interpolado |
| 1.3 | CSP con nonce, bloqueo por cuenta, contraseñas filtradas, passkeys | — |
| 1.4 | Separación web/API: CORS, CSRF, CSP propia | — |
| 1.5 | Subidas (fotos, GIF, vídeos), Docker | 7: redirección abierta, límite de fotos de perfil, cuerpo troceado, GPS en vídeos, fuga de URLs temporales, puertos de Docker abiertos a la red, código escribible en el worker |
| 1.6 | Privacidad, SAST (CodeQL) y DAST (ZAP), revisión externa | 6 de estrés (ARCO simultáneas, orden del historial…); enumeración de cuentas al registrarse; 14 acciones sin límite |
| v3 | Enlaces cortos, notas, fondo del perfil, copias de seguridad, entrada única | Sin copias de la BD en producción; la dirección de Railway permitía saltarse Vercel |
| Revisión externa | Excepción de subidas demasiado amplia, copias sin cifrar, contraseña de la BD visible en procesos, longitudes negativas | 6, todos corregidos |
| 3.6–3.14 | Rondas de estrés por versión | Ver §17 y [RENDIMIENTO_Y_ESTRES.md](RENDIMIENTO_Y_ESTRES.md) |

### 16.2 Resumen por capa

| Capa | Medidas |
|---|---|
| Red | HTTPS obligatorio, HSTS con preload, mismo origen, IP real desde cabeceras de confianza |
| Proxy de la API | 404 fuera de `/api`; CORS solo para la web; cuerpo máximo por ruta exacta; 411 sin longitud; cubo de fichas por IP (IPv6 por /64) y global; entrada única con secreto |
| HTTP | `route()` en todas las rutas: sesión, CSRF, `no-store`, errores seguros, `readForm` sin 500 |
| Módulos | Zod + `safeText` en toda entrada; `rateLimit` en **todas** las acciones (también las de deshacer); ids con `UUID_RE`; terceros solo con `fetchJson`/`fetchImage`; datos de proveedores con `sanitizeTrack` |
| Autenticación | 12+ caracteres, scrypt, correo verificado, bloqueo por cuenta, HIBP, MFA, passkeys, sesión reciente para acciones sensibles, respuesta de registro uniforme |
| Archivos | Tipo por bytes, recodificación, límites de píxeles, fotogramas, peso y duración; metadatos borrados; bucket privado |
| Base de datos | Privacidad en SQL, `assert_active_actor`, contadores con guarda de cascada, mínimo privilegio, auditoría inmutable, tiempos máximos |
| Web | CSP con nonce, cabeceras, `safeNext`, colores validados, `error.tsx`, tiempo máximo en `api()` |
| Docker | Usuario sin privilegios, código de solo lectura, sin npm, parches, puertos locales solo en `127.0.0.1` |
| Operación | Copias cifradas diarias, registros de seguridad en JSON, CodeQL, Dependabot, `npm audit`, rama `main` protegida |

### 16.3 Endurecimiento de esta versión (3.14.x)

| Qué | Medida |
|---|---|
| Explorar por color | Color validado en el servidor (422 si es raro, nunca quita el filtro); 200 peticiones hostiles a la vez solo dan 200, 422 o 429 |
| Color de las portadas | Solo se descargan portadas de dominios de la lista; sin redirecciones; bombas de descompresión y archivos falsos se apuntan sin color |
| Vista previa de los éxitos (3.14.1) | Solo para canciones de la lista actual (no sirve para pedir cualquier pista); id numérico; límite propio; los fallos no se guardan en caché |
| Filtro de Explorar | Preferencias del botón validadas campo a campo; dos cambios rápidos no se pisan |
| Fichas en el móvil | En un portal por encima de la barra de navegación: «Escuchar» siempre visible |

---

## 17. Optimizaciones

### 17.1 Base de datos y API

| Optimización | Antes | Después | Cómo |
|---|---:|---:|---|
| Ranking de «Para ti» | 310 ms | 134 ms | `is_discoverable` antes de `can_view_post`; las 5 señales con joins en vez de 5 subconsultas por candidato |
| Recalcular 50 usuarios | 5 854 ms | 4 217 ms | La similitud solo lee interacciones con mis canciones |
| «Para ti» por persona | 240 cálculos/min posibles | 6/min, reutilizado 1 min | Sesión reutilizada, cálculo compartido, límite propio |
| Descubrimientos | — | 7 ms | Índice `(user_id, discovered_at DESC, song_id DESC)` |
| Explorar por color con 10 000 posts | — | p95 3–31 ms | Tabla aparte `post_colors` (no reescribe `posts` ni dispara sus triggers) |
| Abrir un post (400 personas a la vez) | se descartaba el 95 % | se sirven todas | Descarte por espera estimada en lugar de tope de cola |
| Purgas nocturnas | fallaban con volumen | por tandas | `inBatches` con `SKIP LOCKED` |
| Borrar cuentas | recorría tablas sin índice | índices en las 8 FK importantes | Migración 37; prueba que exige índice en cada FK |
| Mostrar contadores | contar filas | leer `post_stats` | Triggers que mantienen los contadores |
| Hidratar un muro | una consulta por tarjeta | número fijo | `hydratePosts` agrupa por ids |
| Llamadas a terceros | esperar el tiempo límite en cada caída | fallar al instante | Cortacircuitos + cachés (búsqueda 5 min, éxitos 1 h, GIF 10 min) |
| Imágenes | URL nueva en cada petición | caché del navegador | URLs firmadas agrupadas por hora |

Con 10 000 publicaciones y 60 000 me gusta: Explorar 7 ms, Siguiendo 10 ms, detalle de post 4 ms, búsqueda global 5 ms.

### 17.2 Frontend

| Optimización | Resultado |
|---|---|
| Medidas reservadas para imágenes y esqueletos | Saltos de diseño (CLS): Inicio 0,68 → 0; Ajustes 0,85 → 0,05; Post 0,13 → 0 |
| Presentación con vídeo y fotos comprimidos | 3 067 → 1 727 KB |
| Portadas del tamaño justo (`srcset`, según el zoom en Explorar) | Explorar −21 % e Inicio −39 % en imágenes |
| Diálogos y editores bajo demanda (`lazyPart`) | 17–27 KB de JS comprimido menos por pantalla |
| Cada tarjeta se suscribe solo a su parte del reproductor | Reproducir: 464 → 88 ms de respuesta (INP) |
| Menú «⋯» no modal | Abrirlo: 392 → 104 ms |
| Explorar virtualizado | ~60 fichas montadas con cientos de portadas; memoria 8 → 13 MB tras 300 arrastres |
| `preconnect` a las portadas y al almacenamiento | DNS y TLS listos antes de la primera imagen |
| Animaciones solo de `transform` y `opacity` | Ningún fotograma de más de 200 ms en un scroll de 200 tarjetas |
| Muros sin reordenarse al volver a la pestaña | Menos peticiones y nada «salta» mientras lees |

---

## 18. Pruebas y calidad

| Batería | Dónde | Cuántas | Qué cubre |
|---|---|---|---|
| Funcionales de la API | `apps/api/tests/modules`, `tests/api` | 475 en total con seguridad | Cada caso de uso contra una Postgres real, HTTP con sesiones reales |
| Seguridad | `apps/api/tests/security` | (incluidas) | Validación de entradas, control de acceso, SQLi, anti-DoS, CORS, MFA, passkeys, plataforma |
| Estrés | `apps/api/tests/stress` | 91 | Concurrencia, carga de 10 000 posts, fuzzing de archivos, barrido HTTP de 86 rutas |
| Web | `apps/web/tests` | 39 | CSP, `safeNext`, cliente de la API, preferencias manipuladas, sonidos, hora |
| Reglas SQL | `apps/api/db/tests/rules_smoke.sql` | — | Privacidad y triggers directamente en psql |
| Navegador real | `scripts/estres-front/*.mjs` | 24 + 17 + 8 + 7 + 7 + 6 escenarios | Explorar, estrés general, tutorial, movimiento, UX, reposts y sonidos |
| CI | `.github/workflows/ci.yml` | En cada push | `npm audit`, tipos, lint, pruebas con Postgres, S3 y correo reales, reglas SQL, builds |
| Análisis estático | `codeql.yml` | En cada push | CodeQL `security-extended` |

**Las pruebas usan un usuario de mínimo privilegio**: solo `resetDb`, `ownerQuery` y el setup global usan la conexión de dueño. Las llamadas a Deezer, iTunes y GIPHY se simulan (`vi.stubGlobal("fetch", ...)`): ninguna prueba depende de la red.

---

## 19. Riesgos pendientes y mejoras posibles

| Riesgo | Por qué queda | Qué haría |
|---|---|---|
| `EDGE_SECRET` no configurado en producción | Requiere poner el mismo valor en Vercel y Railway | Configurarlo: cierra la entrada directa a Railway y las IPs inventadas |
| Sin CDN/WAF delante de la API | Coste y configuración | Cloudflare delante; `CLIENT_IP_HEADER=cf-connecting-ip` |
| Copias de la BD solo en el bucket de Railway | Simplicidad | Copiar también a otro proveedor |
| CI no obligatorio en `main` | Decisión pendiente | Exigir el check antes de fusionar |
| Sin CAPTCHA en el registro | Requiere cuenta de Cloudflare | Turnstile |
| MFA opcional para usuarios | Fricción | Exigirlo a cuentas con muchos seguidores |
| Una URL firmada vale hasta 2 h aunque el post se restrinja | Precio de cachear | Bajar el TTL |
| Límites por IP por instancia | Están en memoria para ser baratos | Con varias instancias, límite global en la CDN |
| Logs sin alertas | Railway los guarda pero no avisa | Alertas para `unhandled_error` y `rate_limited` |
| Periodo de prueba de Railway (termina hacia el 30/12/2026) y dominio con renovación automática desactivada (vence el 04/03/2027) | Decisiones de pago | Elegir plan y renovar a tiempo; guía en [MIGRACION.md](MIGRACION.md) |
| Letras de LRCLIB y algunas chapas de terceros | Derechos de autor | Interruptor `LYRICS_ENABLED`; sustituir chapas por propias |
| Una sola persona mantiene todo | Proyecto académico | Esta documentación, `AGENTS.md`, CI y pruebas permiten que otra persona continúe |

---

## 20. Glosario

| Término | Significado |
|---|---|
| **API** | El servidor que recibe peticiones y devuelve datos en JSON |
| **Monorepo** | Un repositorio con varios paquetes que se desarrollan juntos |
| **Contrato** | Los tipos que describen lo que viaja entre la web y la API (`@sonora/contracts`) |
| **Viewer** | Quién hace la petición (id, rol, onboarding, MFA), construido por el servidor a partir de la sesión |
| **Módulo dueño** | El único módulo que puede escribir en una tabla |
| **Migración** | Archivo SQL versionado que cambia el esquema de la BD |
| **Trigger** | Código de la BD que se ejecuta solo al insertar, cambiar o borrar filas |
| **Kysely** | Librería para escribir SQL con tipos de TypeScript |
| **Zod** | Librería que valida datos en tiempo de ejecución |
| **pg-boss** | Cola de tareas guardada en Postgres |
| **Cursor** | Marcador de «dónde me quedé» para pedir la página siguiente |
| **CSP** | Content-Security-Policy: lista de lo que el navegador puede cargar y ejecutar |
| **Nonce** | Número aleatorio de un solo uso que marca los scripts permitidos |
| **CORS** | Reglas que deciden qué otras webs pueden leer las respuestas de la API |
| **CSRF** | Ataque que usa tu sesión desde otra web para hacer acciones sin que lo sepas |
| **IDOR** | Ver o modificar algo ajeno cambiando un identificador |
| **MFA / TOTP** | Verificación en dos pasos con códigos de 6 dígitos que cambian cada 30 s |
| **Passkey** | Inicio de sesión con huella, cara o PIN del dispositivo, sin contraseña |
| **Cortacircuitos** | Mecanismo que deja de llamar a un servicio caído durante un rato |
| **Descarte de carga** | Rechazar al instante (503) cuando el servidor está saturado, en vez de dejar a todos esperando |
| **URL firmada** | Enlace temporal a un archivo privado |
| **Preview** | Fragmento de 30 s de una canción que dan Deezer o iTunes |
| **Modo embed** | Usar el reproductor oficial del proveedor en lugar del propio |
| **Space** | El mosaico personal del perfil |
| **ARCO** | Derechos de Acceso, Rectificación, Cancelación y Oposición sobre tus datos (LFPDPPP) |
| **Hardening** | Endurecer: cerrar huecos de seguridad y robustez |
| **p95** | El tiempo que no supera el 95 % de las peticiones |
| **INP / LCP / CLS** | Métricas de experiencia: respuesta a una interacción, tiempo hasta lo principal, saltos de diseño |
