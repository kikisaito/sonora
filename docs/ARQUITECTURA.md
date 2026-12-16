# Sonora — Arquitectura

> 15/12/2026. Cómo está organizado el proyecto y qué reglas lo mantienen así. Si una regla de este documento choca con el código, se corrige el código.

## 1. Visión general

Sonora es un **monorepo con tres paquetes** que se despliegan por separado:

```
sonora/
├─ apps/
│  ├─ api/          @sonora/api       Servicio HTTP + worker. Único dueño de los datos.
│  └─ web/          @sonora/web       Interfaz. Solo pantallas; habla con la API por HTTP.
├─ packages/
│  └─ contracts/    @sonora/contracts Contrato HTTP: solo tipos, sin código.
├─ docs/            Requisitos, diseño, seguridad, identidad, esta guía…
├─ deploy/          nginx de ejemplo y copias de seguridad
└─ docker-compose.yml  Infraestructura local (Postgres, S3, correo)
```

### En producción

```
                     navegador
                         │ HTTPS  https://sonora.kikisait0.me
            ┌────────────┴─────────────┐
            │ Vercel · web (Next.js 16) │  pantallas, CSP con nonce,
            │ proxy.ts + rewrites       │  *.vercel.app → 308 al dominio
            └────────────┬─────────────┘
                         │ /api/*  (API_PROXY_URL, mismo origen para el navegador)
            ┌────────────┴─────────────┐        ┌──────────────────────────┐
            │ Railway · sonora-api      │──────▶│ PostgreSQL (Railway)     │
            │ (Next.js, solo /api)      │──────▶│ S3: fotos y vídeos       │
            ├──────────────────────────┤──────▶│ Resend: correo           │
            │ Railway · sonora-worker   │──────▶│ Deezer · iTunes · GIPHY  │
            │ (pg-boss: tareas)         │──────▶│ LRCLIB (letras)          │
            │                           │──────▶│ Google (inicio de sesión)│
            └──────────────────────────┘        └──────────────────────────┘
```

- **Web (Vercel):** sirve las pantallas y las imágenes fijas (chapas de insignias, iconos). Reenvía `/api/*` a Railway: para el navegador web y API son **el mismo origen**, así que la cookie de sesión es de primera parte. Las direcciones `*.vercel.app` redirigen (308) a `sonora.kikisait0.me` (`lib/canonical.ts`).
- **API (Railway, `sonora-api`):** las 76 rutas HTTP. Es lo único que toca la base de datos, el almacenamiento y los servicios externos.
- **Worker (Railway, `sonora-worker`):** antes de arrancar aplica las migraciones (dbmate), ajusta el rol de mínimo privilegio y asigna el staff. Después ejecuta las tareas programadas (`src/worker/jobs.ts`): recomendaciones cada 5 min, insignias cada 10 min, limpieza del almacenamiento cada hora, **copia de seguridad diaria de la BD**, purgas diarias, particiones de reproducciones y disponibilidad del catálogo.
- **Orden de despliegue:** primero el worker (migraciones) y después la API. La web se despliega sola desde `main`.
- **En local:** la web en `localhost:3000` llama a la API en `localhost:4000` directamente (CORS); Postgres, S3 (RustFS) y correo (Mailpit) en Docker.

### Regla de dependencias

```
@sonora/web ──▶ @sonora/contracts ◀── @sonora/api
     ✗ ─────────────────────────────────▶ (prohibido)
```

- **La web no importa nada de la API.** No hay SQL, ni Kysely, ni `pg`, ni código de `src/server` en la web: todo dato llega por HTTP. ESLint lo impide (`apps/web/eslint.config.mjs`, regla `no-restricted-imports`) y el CI lo comprueba.
- **El contrato no depende de nada.** Son solo tipos: describen la forma del JSON que viaja entre las dos apps. La web no puede arrastrar código del servidor a través de él.
- **La API cumple el contrato.** `apps/api/src/server/http/contract.ts` comprueba en compilación que lo que devuelve cada módulo encaja con `@sonora/contracts`. Si un módulo cambia su respuesta y deja de encajar, falla `npm run typecheck`. Así la API puede cambiar todo por dentro mientras siga cumpliéndolo.

## 2. La API (`apps/api`)

Arquitectura en capas. Cada capa solo conoce a la de abajo:

| Capa | Dónde | Responsabilidad | No puede |
|------|-------|-----------------|----------|
| **Entrada HTTP** | `src/app/api/**/route.ts` (76 rutas), `src/proxy.ts` | Traducir HTTP: nivel de acceso, leer el cuerpo, llamar a **un** caso de uso y devolver JSON. Proxy: CORS, tamaño máximo del cuerpo (21 MB en las rutas con vídeo), límites por IP con la IP real del visitante (`core/ip-guard.ts`) | Tener reglas de negocio ni consultas a la BD |
| **Transversal HTTP** | `src/server/http/route.ts` | El envoltorio `route(access, fn)`: sesión, origen (CSRF), errores seguros, `no-store` | Saber de módulos concretos |
| **Casos de uso y dominio** | `src/server/modules/<módulo>/` | Reglas de negocio y validación (Zod). Cada módulo expone su API pública en `index.ts` | Leer cookies o cabeceras (recibe un `Viewer`); importar de `src/app` |
| **Acceso a datos** | dentro de cada módulo (Kysely) + reglas SQL en `db/migrations` | Cada tabla tiene **un único módulo dueño** que escribe en ella. La privacidad se decide en la BD (`can_view_post`, `can_view_profile`) | Escribir en tablas de otro módulo |
| **Infraestructura** | `src/server/core` (env, db, errores, límites, logs, salud, `http-client.ts`), adaptadores en módulos (`catalog/providers`, `media`, `mail`, `gifs`) | Conexiones; terceros solo con `fetchJson` (tiempo límite, tamaño máximo y cortacircuitos) | Tener reglas de negocio |
| **Worker** | `src/worker` | Tareas programadas (pg-boss) que llaman a los mismos módulos | Saltarse los módulos |

**Los 21 módulos:** `auth`, `users`, `social`, `catalog`, `media`, `posts`, `interactions`, `playback`, `feed`, `reco`, `search`, `moderation`, `space`, `mail`, `privacy`, `comments`, `notifications`, `gifs`, `metrics`, `badges` y `lyrics`. Qué tablas es dueño cada uno: [AGENTS.md](../AGENTS.md) y [BACKEND.md](BACKEND.md).

**Por qué el acceso a datos va dentro de cada módulo** y no en una capa de "repositorios" aparte: con 21 módulos y un único dueño por tabla, separar repositorios duplicaría cada consulta sin ganar aislamiento. El límite que importa (nadie más toca mis tablas) ya lo impone la regla del módulo dueño. Si un módulo crece mucho, se le añade un `repository.ts` interno sin cambiar su `index.ts`.

**Puertos y adaptadores donde hay terceros:** la música entra por la interfaz `MusicProvider` (Deezer e iTunes son adaptadores intercambiables); el correo por `mail` (API de Resend o SMTP); las imágenes y vídeos por `media` (S3); los GIF por `gifs` (GIPHY, solo con el id: nunca se acepta una URL del cliente). Cambiar de proveedor no toca los casos de uso.

## 3. La web (`apps/web`)

| Capa | Dónde | Responsabilidad |
|------|-------|-----------------|
| **Presentación** | `src/app/(landing)/bienvenida` y `components/landing` | Lo que ve quien no tiene sesión. `proxy.ts` muestra esta página en `/` si no hay cookie de sesión (sin tocar la BD); el vídeo de fondo es propio (`public/landing/`) |
| **Pantallas** | `src/app/(app)`: inicio, Explorar, perfil (`u`), publicación (`p`), publicar, búsqueda, biblioteca, notificaciones, artista, canción, hashtag, ajustes, panel del staff y onboarding. `(auth)`: entrar, registro, verificación en dos pasos, recuperar contraseña. `(legal)`: aviso y términos | Componer componentes y decidir qué pedir a la API |
| **Componentes** | `src/components/ui` (shadcn), `app/` (cabecera, buscador con sugerencias, insignias, reproductor), `post/`, `explore/`, `space/`, `gif/`, `staff/`, `brand/` | Presentación. Sin llamadas a la red salvo a través de `lib/` |
| **Acceso a la API** | `src/lib/api.ts`, `src/lib/auth-client.ts`, `src/lib/hooks.ts` | Único sitio que conoce la URL de la API. `credentials: "include"` |
| **Estado del cliente** | `src/stores` (Zustand), TanStack Query, `lib/recent-searches.ts` | Reproductor compartido, caché de peticiones (se renueva al volver a la pestaña; los muros no se reordenan) y búsquedas recientes (solo en el dispositivo) |
| **Tipos** | `src/lib/types.ts` → `@sonora/contracts` | Todo lo que llega de la API |
| **Seguridad** | `src/proxy.ts` + `src/lib/csp.ts` + `src/lib/canonical.ts` | CSP con nonce por petición; `connect-src` solo a la API; redirección a la dirección única |
| **Archivos fijos** | `public/` | Iconos y el catálogo de chapas de insignias (`public/chapas/`) |

Piezas destacadas: `components/explore` (lienzo infinito con virtualización y modo sonido), `components/space` (Space del perfil), `components/post/song-panel.tsx` (información de la canción en el detalle), `components/app/search-suggest.tsx` (menú de coincidencias y búsquedas recientes) y `components/app/badges.tsx` (insignias, chapas y aviso «¡Nueva insignia!»).

Identidad visual y reglas de estilo: [identidad/README.md](identidad/README.md) y la regla 18 de `AGENTS.md`.

## 4. La base de datos (PostgreSQL)

- **Esquema en SQL puro**, en `apps/api/db/migrations` (27 migraciones, unas 50 tablas). Nunca se edita una migración publicada; después de cambiar el esquema se regeneran los tipos (`npm run db:types`). Detalle de cada tabla: [DISENO_BD.md](DISENO_BD.md).
- **Áreas:** cuentas y sesiones; perfil, insignias y chapas; seguir y grupos de audiencia; catálogo canónico (canciones, artistas, géneros, pistas del proveedor); publicaciones con foto, vídeo o GIF; me gusta, guardados, reproducciones y comentarios con respuestas; notificaciones; feed y recomendaciones; Space; moderación; privacidad (consentimientos, preferencias, ARCO); límites de peticiones.
- **Reglas en la propia BD** (no se reimplementan en TypeScript):
  - Privacidad: `can_view_post`, `can_view_profile` y `posts.is_discoverable` filtran toda consulta de posts o perfiles.
  - Integridad: triggers como `assert_active_actor` (una cuenta suspendida no escribe), respuestas de un solo nivel, un solo medio por publicación, insignias otorgadas solo por la cuenta dueña con MFA.
  - Notificaciones: las crean triggers (seguir, me gusta, guardados, comentarios, menciones, insignias).
  - Contadores (`post_stats`, `user_stats`) mantenidos por triggers.
- **Mínimo privilegio:** la app se conecta con el rol `sonora_app`, que solo puede leer y escribir datos. Lo que necesita DDL va en funciones `SECURITY DEFINER` con `search_path` fijo.
- **Paginación por cursor**, nunca con `OFFSET`.

## 5. Sesiones, CORS y seguridad entre web y API

| Tema | Cómo funciona |
|------|---------------|
| **Sesión** | Better Auth vive en la API y pone una cookie `httpOnly`, `SameSite=Lax`, `Secure`. En producción la web reenvía `/api/*` a la API, así que el navegador solo ve `sonora.kikisait0.me` y la cookie es de primera parte. En local (`localhost:3000` y `localhost:4000`) son el mismo sitio y la cookie viaja con `credentials: "include"` |
| **CORS** | Solo hace falta en local: `apps/api/src/proxy.ts` devuelve `Access-Control-Allow-Origin` para `WEB_URL` exacto (nunca `*`), con `Allow-Credentials` |
| **CSRF** | Toda petición que cambia datos debe traer `Origin` igual a `WEB_URL` (`route.ts`); si no, 403 |
| **IP real** | Detrás de Vercel → Railway, la IP del visitante sale de `x-vercel-forwarded-for` y, si no está, de `x-real-ip` (`CLIENT_IP_HEADER`), tanto para Better Auth como para los límites propios |
| **Retornos** | Los enlaces de los correos y Google vuelven a la web con direcciones absolutas; Better Auth solo acepta `callbackURL` de `trustedOrigins` |
| **Passkeys** | `rpID` y `origin` salen de `WEB_URL` (`sonora.kikisait0.me`) |
| **Verificación en dos pasos** | Obligatoria para el staff (también en SQL). En cuentas sin contraseña (Google), cambiarla exige una sesión de menos de 10 min |
| **CSP** | API: `default-src 'none'`. Web: nonce por petición, `connect-src 'self' <API>`, imágenes propias, del almacenamiento, de los proveedores y de GIPHY; iframes solo de los reproductores oficiales |
| **Anti-DoS** | En la API: proxy, límites por usuario en Postgres (`core/rate-limit.ts`) y descarte por espera estimada. La web no tiene datos ni rutas caras |

## 6. Configuración por app

| Variable | App | Para qué |
|----------|-----|----------|
| `API_URL` · `WEB_URL` | api | Dirección pública (en producción las dos son `https://sonora.kikisait0.me`): Better Auth, CORS, CSRF, retornos, passkeys, correos |
| `DATABASE_URL`, `S3_*`, `RESEND_API_KEY`/`SMTP_*`, `BETTER_AUTH_SECRET`, `GOOGLE_*`, `PLAYER_MODE`… | api | Ver `apps/api/.env.example` y [CONFIGURACION.md](CONFIGURACION.md) |
| `GIPHY_API_KEY` | api | Activa los GIF (sin ella, los botones de GIF no aparecen) |
| `CLIENT_IP_HEADER` | api | Cabeceras de las que sale la IP real (`x-vercel-forwarded-for,x-real-ip`) |
| `EDGE_SECRET` | api y web | Mismo valor en las dos: la web lo manda en `x-sonora-edge` y la API rechaza lo que no lo trae (solo a través de la web) |
| `NEXT_PUBLIC_API_URL` | web | Dirección de la API. **Se fija al compilar** |
| `API_PROXY_URL` | web | Si está, `/api/*` se reenvía a la API (modo mismo origen de producción) |
| `CANONICAL_URL` | web | Dirección única: `*.vercel.app` redirige aquí |
| `MEDIA_ORIGIN` | web | Origen público del almacenamiento de imágenes y vídeos (CSP) |

## 7. Cómo añadir algo sin romper la arquitectura

**Un dato nuevo que la web necesita:**
1. Añade el tipo en `packages/contracts/src/index.ts`.
2. Implementa el caso de uso en el módulo dueño (`apps/api/src/server/modules/<módulo>`) y expórtalo en su `index.ts`.
3. Crea la ruta en `apps/api/src/app/api/.../route.ts` con `route(access, fn)`: una línea que llama al caso de uso.
4. Añade la comprobación en `apps/api/src/server/http/contract.ts`.
5. En la web, llama con `api<MiTipo>("/api/...")` desde un hook o una pantalla.
6. Pruebas: el caso de uso en `apps/api/tests/modules`, la ruta en `apps/api/tests/api`.

**Una tabla nueva:** migración en `apps/api/db/migrations`, `npm run db:types -w @sonora/api`, un único módulo dueño y el trigger `assert_active_actor` si guarda acciones de usuario.

**Una pantalla nueva:** en `apps/web/src/app/...`. Si suena música, debe funcionar en los dos `PLAYER_MODE`.

## 8. Comandos

| Comando (desde la raíz) | Qué hace |
|-------------------------|----------|
| `npm install` | Instala los tres paquetes (workspaces) |
| `npm run infra:up` | Postgres, Postgres de pruebas, S3 y correo en Docker |
| `npm run dev:api` / `npm run dev:web` | API en :4000 / web en :3000 |
| `npm run typecheck` · `npm run lint` · `npm test` | Lo mismo que el CI, en los tres paquetes |
| `npm run build` | Builds de producción de la API y la web |
| `npm run db:migrate -w @sonora/api` | Migraciones (y el resto de scripts de BD con `-w @sonora/api`) |
| `docker build -f apps/api/Dockerfile .` | Imagen de la API (`--target worker` para el worker) |
| `docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=… .` | Imagen de la web |
