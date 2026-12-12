# Sonora

Red social para descubrir música: un feed tipo Pinterest donde cada publicación es una canción (con su preview de 30 s), una foto y un dato.

## Estado

| Parte | Estado |
|-------|--------|
| Base de datos (13 migraciones, reglas de privacidad, triggers, rol de mínimo privilegio) | ✅ Hecha y probada |
| Backend: 13 módulos + worker | ✅ Hecho y probado (91 pruebas funcionales) |
| Seguridad (OWASP Top 10), anti-DoS, inyección SQL, MFA y estrés | ✅ 183 pruebas en verde, ejecutadas con un usuario de BD de mínimo privilegio ([docs/SEGURIDAD.md](docs/SEGURIDAD.md)) |
| API HTTP para el frontend (Route Handlers / Server Actions) | ⏳ Solo existe `/api/auth/*` |
| Frontend (pantallas) | ⏳ Pendiente (la página de inicio es la de ejemplo de Next.js) |
| Alojamiento | ⏳ Se decide después (todo usa protocolos estándar: Postgres, S3, SMTP) |

## Documentación

| Documento | Contenido |
|-----------|-----------|
| [docs/REQUISITOS.md](docs/REQUISITOS.md) | Alcance del MVP, roles, historias de usuario y reglas de negocio |
| [docs/DISENO_BD.md](docs/DISENO_BD.md) | Diseño de la base de datos (v0.2, tras la prueba de estrés) |
| [docs/STACK.md](docs/STACK.md) | Stack tecnológico y alternativas descartadas |
| [docs/BACKEND.md](docs/BACKEND.md) | Arquitectura del backend, API de cada módulo y algoritmos |
| [docs/SEGURIDAD.md](docs/SEGURIDAD.md) | Pruebas de estrés y seguridad, hardening OWASP y riesgos que quedan |
| [AGENTS.md](AGENTS.md) | Reglas del proyecto para colaboradores y agentes de IA |
| [docs/prototipo/](docs/prototipo/index.html) | Prototipo inicial en un solo HTML |

## Stack

Next.js 16 + TypeScript · PostgreSQL 17 (migraciones SQL con dbmate, consultas con Kysely) · Better Auth (email verificado y Google) · pg-boss (tareas) · S3 (imágenes, con sharp) · SMTP (Nodemailer) · Deezer e iTunes (previews) · Vitest.

## Puesta en marcha (local)

Requisitos: Node 24 y Docker Desktop.

```bash
cp .env.example .env
npm install
npm run infra:up          # Postgres, Postgres de pruebas, RustFS (S3) y Mailpit
npm run db:migrate        # aplica db/migrations a la BD de desarrollo
npm test                  # migra la BD de pruebas y ejecuta 164 pruebas (funcionales + seguridad), como usuario de mínimo privilegio
npm run test:stress       # concurrencia y carga con 10 000 posts (~1 min)
npm run dev               # app en http://localhost:3000
npm run worker            # tareas en segundo plano (en otra terminal)
```

### Servicios locales

| Servicio | Dirección | Notas |
|----------|-----------|-------|
| App | http://localhost:3000 | |
| Postgres (desarrollo) | `localhost:5442` | usuario y contraseña `sonora` |
| Postgres (pruebas) | `localhost:5443` | se vacía al reiniciar el contenedor |
| RustFS (S3) | http://localhost:9000 · consola http://localhost:9001 | `sonora` / `sonora-dev-secret` |
| Mailpit | http://localhost:8025 | aquí llegan los correos de verificación y bienvenida |

Los puertos de Postgres no son los estándar (5432) para no chocar con un Postgres instalado en el equipo.

### Comandos

| Comando | Qué hace |
|---------|----------|
| `npm run db:new <nombre>` | Crea una migración SQL nueva |
| `npm run db:rollback` | Deshace la última migración |
| `npm run db:types` | Regenera los tipos de Kysely desde la BD |
| `npm run typecheck` | Comprueba los tipos de TypeScript |
| `npm run lint` | ESLint |
| `npm run seed:demo` | Crea 10 personas, 18 publicaciones con canciones reales de Deezer, follows y me gusta (**solo BD local**; contraseña: `DEMO_PASSWORD` de tu `.env`) |
| `npm run worker -- --once <tarea>` | Ejecuta una tarea una vez: `reco-recompute`, `daily-purge`, `storage-cleanup`, `plays-partitions`, `catalog-availability` |

Prueba directa de las reglas SQL:

```bash
docker compose exec -T db-test psql -U sonora -d sonora_test -v ON_ERROR_STOP=1 < db/tests/rules_smoke.sql
```

### Login con Google

Opcional en local. Crea un cliente OAuth en Google Cloud Console con la URL de retorno `http://localhost:3000/api/auth/callback/google` y rellena `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env`. Sin ellos, el login con Google simplemente no se activa.

## Estructura

```
db/migrations/            Esquema (fuente de verdad), en SQL puro
db/tests/                 Prueba de humo de las reglas SQL
src/app/                  Next.js (por ahora solo /api/auth/[...all])
src/proxy.ts              Primera barrera anti-DoS (límite por IP y tamaño del cuerpo)
deploy/                   Configuración de ejemplo del proxy inverso (nginx)
src/server/core/          env, db, errores, Viewer, paginación, validación
src/server/modules/       Un módulo por área; API pública en su index.ts
src/worker/               Tareas programadas (jobs.ts) y arranque de pg-boss
tests/                    Pruebas con Vitest contra la BD de pruebas
docs/                     Requisitos, diseño, stack y arquitectura
```

## Cómo usa el frontend el backend

Toda petición sigue el mismo patrón: obtener el `Viewer` de la sesión y llamar al módulo.

```ts
import { getViewer } from "@/server/modules/auth";
import { requireViewer } from "@/server/core/viewer";
import { forYou } from "@/server/modules/feed";

const viewer = requireViewer(await getViewer(request.headers));
const page = await forYou(viewer, { sessionId, cursor });
```

Los módulos lanzan `AppError` con un `code` (`NOT_FOUND`, `FORBIDDEN`, `VALIDATION`, `RATE_LIMITED`…) y su `status` HTTP; los mensajes ya están en español para mostrarlos al usuario. En la capa HTTP usa siempre `toHttpError(err)`: nunca devuelve detalles internos.

## Seguridad en producción

- La app **se niega a arrancar** en producción con secretos de ejemplo, URLs sin https o la BD sin SSL (`checkProductionEnv`).
- El bucket de imágenes es **privado**: las imágenes se sirven con URLs firmadas de 2 h.
- La app se conecta con un usuario **miembro de `sonora_app`** (sin DROP/ALTER/CREATE/TRUNCATE); las migraciones, con el dueño. Ver SEGURIDAD.md §8.
- **MFA** (TOTP + códigos de respaldo): opcional para usuarios, **obligatorio para admin y dev**. Ver SEGURIDAD.md §9.
- **Anti-DoS**: la app limita por IP y por usuario, descarta carga y corta proveedores caídos, pero **necesita** una CDN/WAF y el proxy inverso de [deploy/nginx.conf.example](deploy/nginx.conf.example) para los ataques volumétricos y las conexiones lentas.
- El proxy debe **sobrescribir** `x-forwarded-for` con la IP real (variable `CLIENT_IP_HEADER`).
- Detalle completo y riesgos pendientes en [docs/SEGURIDAD.md](docs/SEGURIDAD.md).
