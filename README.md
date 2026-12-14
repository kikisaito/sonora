# Sonora

Red social para descubrir música: un feed tipo Pinterest donde cada publicación es una canción (con su preview de 30 s), una foto y un dato.

## Estado

| Parte | Estado |
|-------|--------|
| Arquitectura: API, web y contrato separados, con la frontera vigilada por ESLint y el typecheck | ✅ [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) |
| Base de datos (20 migraciones, reglas de privacidad, triggers, rol de mínimo privilegio) | ✅ Hecha y probada |
| Backend: 15 módulos + worker | ✅ Hecho y probado |
| API HTTP (61 rutas en `src/app/api`) | ✅ Hecha y probada |
| Web: inicio (Para ti, Siguiendo), **Explorar en lienzo infinito con modo sonido**, **perfil con Space editable (fotos, GIFs y vídeos en mosaico de tamaño y color libres) y estado**, publicaciones con estilo propio, publicar, búsqueda, ajustes, staff, login con MFA y passkeys | ✅ Verificado en el navegador (escritorio y móvil), identidad v2 «Vidrio»: blanco y negro con vidrio ([docs/identidad](docs/identidad/)) |
| Páginas legales (`/terminos`, `/privacidad`) | ✅ Borrador: **falta revisión legal** |
| Seguridad (OWASP Top 10), anti-DoS, inyección SQL, MFA, CSP con nonce, passkeys | ✅ 305 pruebas en verde (274 de la API, 6 de la web y 25 de estrés) con un usuario de BD de mínimo privilegio ([docs/SEGURIDAD.md](docs/SEGURIDAD.md)) |
| CI (GitHub Actions), imagen Docker, copias de seguridad, nginx probado | ✅ Listos ([deploy/](deploy/)) |
| Proveedores de música | ⚠️ El uso actual **choca con sus términos**: ver [docs/PROVEEDORES.md](docs/PROVEEDORES.md). Plan B listo: reproductores oficiales con `PLAYER_MODE=embed` |
| Configuración que te toca a ti (Google, Resend, dominio, alojamiento) | ⏳ Guía paso a paso en [docs/CONFIGURACION.md](docs/CONFIGURACION.md) |

## Documentación

| Documento | Contenido |
|-----------|-----------|
| [docs/REQUISITOS.md](docs/REQUISITOS.md) | Alcance del MVP, roles, historias de usuario y reglas de negocio |
| [docs/DISENO_BD.md](docs/DISENO_BD.md) | Diseño de la base de datos (v0.2, tras la prueba de estrés) |
| [docs/STACK.md](docs/STACK.md) | Stack tecnológico y alternativas descartadas |
| [docs/DOCUMENTACION_TECNICA.md](docs/DOCUMENTACION_TECNICA.md) | **Documento único**: diagramas de la BD, arquitectura del back, cada módulo y estructura del front |
| [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) | Arquitectura limpia: paquetes, capas, frontera web/API, sesiones y CORS |
| [docs/BACKEND.md](docs/BACKEND.md) | Arquitectura del backend, API de cada módulo y algoritmos |
| [docs/SEGURIDAD.md](docs/SEGURIDAD.md) | Pruebas de estrés y seguridad, hardening OWASP y riesgos que quedan |
| [docs/PROVEEDORES.md](docs/PROVEEDORES.md) | Términos de Deezer e iTunes frente al uso de Sonora, y opciones |
| [docs/identidad/](docs/identidad/) | Identidad visual v2 «Vidrio» (vigente) y la v1 archivada |
| [docs/CONFIGURACION.md](docs/CONFIGURACION.md) | Lo que falta configurar con tus cuentas: Google, secretos, correo, dominio |
| [docs/CUMPLIMIENTO.md](docs/CUMPLIMIENTO.md) | Matriz de cumplimiento del material de Ética y Legislación en TI y de Seguridad Informática |
| [docs/API.md](docs/API.md) | Especificación de los endpoints |
| [LICENSE](LICENSE) | Licencia propietaria |
| [AGENTS.md](AGENTS.md) | Reglas del proyecto para colaboradores y agentes de IA |
| [docs/prototipo/](docs/prototipo/index.html) | Prototipo inicial en un solo HTML |

## Stack

Next.js 16 + TypeScript · PostgreSQL 17 (migraciones SQL con dbmate, consultas con Kysely) · Better Auth (email verificado y Google) · pg-boss (tareas) · S3 (imágenes, con sharp) · SMTP (Nodemailer) · Deezer e iTunes (previews) · Vitest.

## Arquitectura

Monorepo con tres paquetes que se despliegan por separado. Detalle y reglas en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

| Paquete | Qué es | Puerto local |
|---------|--------|--------------|
| [apps/api](apps/api) (`@sonora/api`) | API HTTP + worker: módulos de negocio, base de datos, migraciones. **Único dueño de los datos** | 4000 |
| [apps/web](apps/web) (`@sonora/web`) | Web: solo pantallas. Habla con la API por HTTP; **sin SQL ni código del servidor** (lo impide ESLint) | 3000 |
| [packages/contracts](packages/contracts) (`@sonora/contracts`) | Contrato HTTP: solo tipos. La API comprueba en compilación que lo cumple | — |

## Puesta en marcha (local)

Requisitos: Node 24 y Docker Desktop.

```bash
npm install                              # los tres paquetes (workspaces)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
npm run infra:up                         # Postgres, Postgres de pruebas, RustFS (S3) y Mailpit
npm run db:migrate -w @sonora/api        # migraciones de la BD de desarrollo
npm test                                 # pruebas de la API (contra la BD de pruebas) y de la web
npm run dev:api                          # API en http://localhost:4000
npm run dev:web                          # web en http://localhost:3000 (otra terminal)
npm run worker -w @sonora/api            # tareas en segundo plano (otra terminal)
```

### Servicios locales

| Servicio | Dirección | Notas |
|----------|-----------|-------|
| Web | http://localhost:3000 | |
| API | http://localhost:4000/api/… | solo JSON; fuera de `/api` responde 404 |
| Postgres (desarrollo) | `localhost:5442` | usuario y contraseña `sonora` |
| Postgres (pruebas) | `localhost:5443` | se vacía al reiniciar el contenedor |
| RustFS (S3) | http://localhost:9000 (consola en :9001) | `sonora` / `sonora-dev-secret` |
| Mailpit | http://localhost:8025 | aquí llegan los correos de verificación y bienvenida |

Los puertos de Postgres no son los estándar (5432) para no chocar con un Postgres instalado en el equipo.

### Comandos

Desde la raíz. Los de la API llevan `-w @sonora/api`.

| Comando | Qué hace |
|---------|----------|
| `npm run typecheck` · `npm run lint` · `npm test` | Tipos, lint y pruebas de los tres paquetes (igual que el CI) |
| `npm run build` | Builds de producción de la API y la web |
| `npm run test:stress -w @sonora/api` | Concurrencia y carga con 10 000 posts (~1 min) |
| `npm run db:new <nombre> -w @sonora/api` | Crea una migración SQL nueva |
| `npm run db:rollback -w @sonora/api` | Deshace la última migración |
| `npm run db:types -w @sonora/api` | Regenera los tipos de Kysely desde la BD |
| `npm run seed:demo -w @sonora/api` | 10 personas y 18 publicaciones con canciones reales de Deezer (**solo BD local**; contraseña: `DEMO_PASSWORD` de `apps/api/.env`) |
| `npm run worker -w @sonora/api -- --once <tarea>` | Ejecuta una tarea una vez: `reco-recompute`, `daily-purge`, `storage-cleanup`, `plays-partitions`, `catalog-availability` |

Prueba directa de las reglas SQL:

```bash
docker compose exec -T db-test psql -U sonora -d sonora_test -v ON_ERROR_STOP=1 < apps/api/db/tests/rules_smoke.sql
```

### Login con Google

Opcional en local. Pasos en [docs/CONFIGURACION.md](docs/CONFIGURACION.md) §1. Sin `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `apps/api/.env`, el login con Google simplemente no se activa.

## Estructura

```
apps/api/
  src/app/api/            Entrada HTTP: 61 rutas delgadas (route(access, fn) → un caso de uso)
  src/proxy.ts            CORS (solo la web), anti-DoS (límite por IP, tamaño del cuerpo), 404 fuera de /api
  src/server/http/        route() (sesión, CSRF, errores seguros) y comprobación del contrato
  src/server/modules/     Un módulo por área: casos de uso + acceso a sus tablas; API pública en index.ts
  src/server/core/        env, db, errores, Viewer, paginación, límites, logs, salud
  src/worker/             Tareas programadas (pg-boss)
  db/migrations/          Esquema (fuente de verdad), en SQL puro
  tests/                  Vitest contra la BD de pruebas (usuario de mínimo privilegio)
  scripts/seed-demo.mts   Contenido de demostración
  Dockerfile              Imagen de la API (por defecto) y del worker (--target worker)
apps/web/
  src/app/                Pantallas: (auth), (app) la red social, (legal)
  src/components/         UI: shadcn/ui en ui/, piezas en app/, post/, brand/
  src/lib/                Cliente de la API y de Better Auth, hooks, CSP
  src/stores/             Reproductor (Zustand)
  src/proxy.ts            CSP con nonce por petición
  Dockerfile              Imagen de la web
packages/contracts/       Tipos del contrato HTTP
deploy/                   nginx de ejemplo (probado) y copias de seguridad
docs/                     Requisitos, diseño, arquitectura, seguridad, identidad…
.github/workflows/ci.yml  CI del monorepo
```

## Cómo habla la web con la API

```ts
// apps/web: el único acceso a datos es HTTP; los tipos vienen del contrato
import { api } from "@/lib/api";
import type { FeedPage } from "@/lib/types"; // = @sonora/contracts

const page = await api<FeedPage>("/api/feed/for-you");
```

```ts
// apps/api: cada ruta es una línea que llama a un caso de uso
export const GET = route("user", (req, { viewer, url }) => forYou(viewer!, { cursor: url.searchParams.get("cursor") }));
```

Los errores llegan como `{ error, message }` (`ApiErrorBody` del contrato) con el mensaje ya en español.

## Seguridad en producción

- La app **se niega a arrancar** en producción con secretos de ejemplo, URLs sin https o la BD sin SSL (`checkProductionEnv`).
- El bucket de imágenes es **privado**: las imágenes se sirven con URLs firmadas de 2 h.
- La app se conecta con un usuario **miembro de `sonora_app`** (sin DROP/ALTER/CREATE/TRUNCATE); las migraciones, con el dueño. Ver SEGURIDAD.md §8.
- **MFA** (TOTP + códigos de respaldo): opcional para usuarios, **obligatorio para admin y dev**. Ver SEGURIDAD.md §9.
- **Passkeys**, bloqueo por cuenta tras 10 contraseñas fallidas y rechazo de contraseñas filtradas (`PASSWORD_BREACH_CHECK`). Ver SEGURIDAD.md §11.
- **CSP con nonce** por petición: ningún script en línea sin nonce.
- **Copias de seguridad** diarias con [deploy/backup.sh](deploy/backup.sh), guardadas fuera del servidor.
- **Anti-DoS**: la app limita por IP y por usuario, descarta carga y corta proveedores caídos, pero **necesita** una CDN/WAF y el proxy inverso de [deploy/nginx.conf.example](deploy/nginx.conf.example) para los ataques volumétricos y las conexiones lentas.
- El proxy debe **sobrescribir** `x-forwarded-for` con la IP real (variable `CLIENT_IP_HEADER`).
- Detalle completo y riesgos pendientes en [docs/SEGURIDAD.md](docs/SEGURIDAD.md).
