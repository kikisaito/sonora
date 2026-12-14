# Sonora — Arquitectura

> 13/12/2026. Cómo está organizado el proyecto y qué reglas lo mantienen así. Si una regla de este documento choca con el código, se corrige el código.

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

```
          navegador
              │  HTTPS
   ┌──────────┴───────────┐
   │ web (Next.js)        │  pantallas, CSP con nonce
   │ musica.kikisait0.me  │
   └──────────┬───────────┘
              │  fetch con cookie (CORS: solo este origen)
   ┌──────────┴───────────┐        ┌───────────┐
   │ api (Next.js)        │───────▶│ Postgres  │
   │ api.musica.…         │───────▶│ S3        │
   │  + worker (pg-boss)  │───────▶│ SMTP      │
   └──────────────────────┘───────▶│ Deezer/   │
                                   │ iTunes    │
                                   └───────────┘
```

### Regla de dependencias

```
@sonora/web ──▶ @sonora/contracts ◀── @sonora/api
     ✗ ─────────────────────────────────▶ (prohibido)
```

- **La web no importa nada de la API.** No hay SQL, ni Kysely, ni `pg`, ni código de `src/server` en la web: todo dato llega por HTTP. ESLint lo impide (`apps/web/eslint.config.mjs`, regla `no-restricted-imports`) y el CI lo comprueba.
- **El contrato no depende de nada.** Son solo tipos: la web no puede arrastrar código del servidor a través de él.
- **La API cumple el contrato.** `apps/api/src/server/http/contract.ts` comprueba en compilación que lo que devuelve cada módulo encaja con `@sonora/contracts`. Si un módulo cambia su respuesta y deja de encajar, falla `npm run typecheck`.

## 2. La API (`apps/api`)

Arquitectura en capas. Cada capa solo conoce a la de abajo:

| Capa | Dónde | Responsabilidad | No puede |
|------|-------|-----------------|----------|
| **Entrada HTTP** | `src/app/api/**/route.ts` (56 rutas), `src/proxy.ts` | Traducir HTTP: nivel de acceso, leer el cuerpo, llamar a **un** caso de uso y devolver JSON. Proxy: CORS, tamaño máximo del cuerpo, límites por IP | Tener reglas de negocio ni consultas a la BD |
| **Transversal HTTP** | `src/server/http/route.ts` | El envoltorio `route(access, fn)`: sesión, origen (CSRF), errores seguros, `no-store` | Saber de módulos concretos |
| **Casos de uso y dominio** | `src/server/modules/<módulo>/` | Reglas de negocio y validación (Zod). Cada módulo expone su API pública en `index.ts` | Leer cookies o cabeceras (recibe un `Viewer`); importar de `src/app` |
| **Acceso a datos** | dentro de cada módulo (Kysely) + reglas SQL en `db/migrations` | Cada tabla tiene **un único módulo dueño** que escribe en ella. La privacidad se decide en la BD (`can_view_post`, `can_view_profile`) | Escribir en tablas de otro módulo |
| **Infraestructura** | `src/server/core` (env, db, errores, límites, logs, salud), adaptadores en módulos (`catalog/providers`, `media`, `mail`) | Conexiones, terceros con tiempo límite y cortacircuitos | Tener reglas de negocio |
| **Worker** | `src/worker` | Tareas programadas (pg-boss) que llaman a los mismos módulos | Saltarse los módulos |

**Por qué el acceso a datos va dentro de cada módulo** y no en una capa de "repositorios" aparte: con 14 módulos y un único dueño por tabla, separar repositorios duplicaría cada consulta sin ganar aislamiento. El límite que importa (nadie más toca mis tablas) ya lo impone la regla del módulo dueño. Si un módulo crece mucho, se le añade un `repository.ts` interno sin cambiar su `index.ts`.

**Puertos y adaptadores donde hay terceros:** la música entra por la interfaz `MusicProvider` (Deezer e iTunes son adaptadores intercambiables); el correo por `mail`; las imágenes por `media` (S3). Cambiar de proveedor no toca los casos de uso.

Mapa de módulos y su API: [BACKEND.md](BACKEND.md).

## 3. La web (`apps/web`)

| Capa | Dónde | Responsabilidad |
|------|-------|-----------------|
| **Pantallas** | `src/app/(app)`, `(auth)`, `(legal)` | Componer componentes y decidir qué pedir a la API |
| **Componentes** | `src/components/ui` (shadcn), `app/`, `post/`, `brand/` | Presentación. Sin llamadas a la red salvo a través de `lib/` |
| **Acceso a la API** | `src/lib/api.ts`, `src/lib/auth-client.ts`, `src/lib/hooks.ts` | Único sitio que conoce la URL de la API. `credentials: "include"` |
| **Estado del cliente** | `src/stores` (Zustand), TanStack Query | Reproductor y caché de peticiones |
| **Tipos** | `src/lib/types.ts` → `@sonora/contracts` | Todo lo que llega de la API |
| **Seguridad** | `src/proxy.ts` + `src/lib/csp.ts` | CSP con nonce por petición; `connect-src` solo a la API |

Piezas destacadas: `components/explore` (lienzo infinito con virtualización y modo sonido, detalle en vidrio) y `components/space` (Space del perfil: fichas, editor, buscador de canciones y estado).

Identidad visual y reglas de estilo: [identidad/README.md](identidad/README.md) y la regla 18 de `AGENTS.md`.

## 4. Sesiones, CORS y seguridad entre web y API

| Tema | Cómo funciona |
|------|---------------|
| **Sesión** | Better Auth vive en la API y pone una cookie `httpOnly`, `SameSite=Lax` (`Secure` en https). La web y la API están en el **mismo sitio** (`musica.kikisait0.me` y `api.musica.kikisait0.me`; en local, `localhost:3000` y `localhost:4000`), así que la cookie viaja en las peticiones `fetch` con `credentials: "include"` sin necesidad de `SameSite=None` |
| **CORS** | `apps/api/src/proxy.ts` solo devuelve `Access-Control-Allow-Origin` para `WEB_URL` exacto (nunca `*`), con `Allow-Credentials`. Las preflight se contestan en el proxy |
| **CSRF** | Además de CORS, toda petición que cambia datos debe traer `Origin` igual a `WEB_URL` (`route.ts`); si no, 403 |
| **Retornos** | Los enlaces de los correos (verificar, restablecer) y Google pasan por la API y vuelven a la web; Better Auth solo acepta `callbackURL` de `trustedOrigins` (la web) |
| **Passkeys** | La ceremonia ocurre en la web: `rpID` y `origin` salen de `WEB_URL` |
| **CSP** | API: `default-src 'none'`. Web: nonce por petición, `connect-src 'self' <API>`, imágenes del almacenamiento y de los proveedores, iframes solo de los reproductores oficiales |
| **Anti-DoS** | En la API (proxy y límites en Postgres). La web no tiene datos ni rutas caras; la protegen nginx y la CDN |

## 5. Configuración por app

| Variable | App | Para qué |
|----------|-----|----------|
| `API_URL` | api | Dirección pública de la API (Better Auth, enlaces) |
| `WEB_URL` | api | Origen de la web: CORS, CSRF, retornos, passkeys, enlaces de los correos |
| `DATABASE_URL`, `S3_*`, `SMTP_*`, `BETTER_AUTH_SECRET`, `PLAYER_MODE`… | api | Ver `apps/api/.env.example` |
| `NEXT_PUBLIC_API_URL` | web | Dirección de la API. **Se fija al compilar** (build arg en Docker) |
| `MEDIA_ORIGIN` | web | Origen público del almacenamiento de imágenes (CSP `img-src`) |

## 6. Cómo añadir algo sin romper la arquitectura

**Un dato nuevo que la web necesita:**
1. Añade el tipo en `packages/contracts/src/index.ts`.
2. Implementa el caso de uso en el módulo dueño (`apps/api/src/server/modules/<módulo>`) y expórtalo en su `index.ts`.
3. Crea la ruta en `apps/api/src/app/api/.../route.ts` con `route(access, fn)`: una línea que llama al caso de uso.
4. Añade la comprobación en `apps/api/src/server/http/contract.ts`.
5. En la web, llama con `api<MiTipo>("/api/...")` desde un hook o una pantalla.
6. Pruebas: el caso de uso en `apps/api/tests/modules`, la ruta en `apps/api/tests/api`.

**Una tabla nueva:** migración en `apps/api/db/migrations`, `npm run db:types -w @sonora/api`, un único módulo dueño y el trigger `assert_active_actor` si guarda acciones de usuario.

**Una pantalla nueva:** en `apps/web/src/app/...`. Si suena música, debe funcionar en los dos `PLAYER_MODE`.

## 7. Comandos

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
