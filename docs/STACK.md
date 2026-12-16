# Sonora — Stack tecnológico

> Versión 0.1 · 12/12/2026 · **16/12/2026:** el alojamiento ya está elegido: la web en Vercel y la API, el worker, Postgres y el almacenamiento S3 en Railway; el correo sale por la API HTTP de Resend (Railway bloquea el SMTP). Ver [ARQUITECTURA.md](ARQUITECTURA.md).
> Criterio: primero se desarrolla en local y el alojamiento se elige después. Por eso cada pieza externa se usa a través de un **protocolo estándar** (Postgres, S3, SMTP), para poder cambiar de proveedor sin reescribir código.

## 1. Decisiones

| Decisión | Elección | Motivo |
|----------|----------|--------|
| Arquitectura | **Un solo proyecto fullstack** + un proceso *worker* para tareas en segundo plano | Un repositorio, tipos compartidos y el reproductor persistente entre páginas |
| Lenguaje | **TypeScript** en todo el proyecto | El trabajo depende de la BD y la red, no de la CPU. Rust no aportaría velocidad y obligaría a separar el frontend del backend (ver §4) |
| Acceso a BD | **Migraciones en SQL puro + Kysely** | El diseño usa triggers, funciones y particiones: se escriben tal cual en SQL. Kysely genera consultas con tipos, sin esconder el SQL |
| Interfaz | **Tailwind CSS + shadcn/ui** | Componentes accesibles y personalizables; *mobile-first*; el color de acento se aplica con una variable CSS |

## 2. Piezas

| Capa | Herramienta | Para qué |
|------|-------------|----------|
| Framework | **Next.js** (App Router) + React | Páginas, API (Route Handlers) y Server Actions |
| Lenguaje | **TypeScript** (modo estricto) | |
| Base de datos | **PostgreSQL 17** | Con `citext`, `pg_trgm` y `unaccent` |
| Migraciones | **dbmate** | Archivos `.sql` con secciones *up* y *down*; no depende del ORM |
| Consultas | **Kysely** + **kysely-codegen** | Los tipos TypeScript se generan desde la BD real después de cada migración |
| Login | **Better Auth** | Google OAuth, email + contraseña con verificación y sesiones guardadas en nuestra Postgres (ver §3) |
| Tareas en segundo plano | **pg-boss** (en el *worker*) | Cola y tareas programadas (cada 5 min, diarias, mensuales) guardadas en la misma Postgres, sin Redis |
| Imágenes | API **S3** + **sharp** | Las fotos se comprimen en el navegador y se validan y redimensionan en el servidor |
| Correos | **Nodemailer** (SMTP) + plantillas HTML propias | El SMTP se cambia por configuración. React Email se descartó al implementar: para 3 correos no compensaba |
| Validación | **Zod** | Formularios, Server Actions y respuestas del proveedor de música |
| Estado del cliente | **TanStack Query** (feeds infinitos) + **Zustand** (reproductor) | El reproductor vive en el layout raíz y no se corta al navegar |
| Pruebas | **Vitest** + **Playwright** | Las reglas de privacidad se prueban contra una Postgres real |
| Calidad | **ESLint** + **Prettier** | |
| Gestor de paquetes | **npm** | Ya está instalado |

### Entorno local (Docker Compose)

| Servicio | Imagen | Uso |
|----------|--------|-----|
| `db` | `postgres:17` | Base de datos de desarrollo |
| `db-test` | `postgres:17` | Base de datos desechable para las pruebas |
| `storage` | **MinIO** | Almacenamiento compatible con S3 |
| `mail` | **Mailpit** | Captura los correos y los muestra en `localhost:8025` |

Cuando elijamos el alojamiento solo cambian variables de entorno: la URL de Postgres, el endpoint S3 (R2, S3, Supabase Storage…) y el servidor SMTP (Resend…).

## 3. Ajuste pendiente: Better Auth y el diseño de la BD

Better Auth trae sus propias tablas (`user`, `session`, `account`, `verification`). Así encajan con [DISENO_BD.md](DISENO_BD.md):

| Better Auth | Nuestro diseño | Cómo se resuelve |
|-------------|----------------|------------------|
| `user` | `users` | Better Auth se configura para usar nuestra tabla `users`, mapeando sus campos |
| `account` | `user_identities` | Se renombra a `user_identities` |
| `session` | — (nueva) | Se añade `sessions` |
| `verification` | Tokens de `pending_signups` | Se usa su tabla para los tokens |

⚠️ **Punto a resolver:** Better Auth crea la fila del usuario **al registrarse**, antes de verificar el email. Eso choca con la defensa contra el secuestro de cuentas (hallazgo 2), que exige que el usuario no exista hasta verificar. Hay dos opciones:
1. Mantener el diseño: un *hook* de Better Auth que, cuando alguien entra con Google usando un email ya registrado **sin verificar**, borra esa cuenta pendiente y nunca la une. La unión de cuentas solo se permite si el email está verificado.
2. Escribir el registro a mano con nuestra tabla `pending_signups`. Es más control, pero más código y más riesgo.

Se recomienda la **opción 1**. Se decide al implementar el módulo M1, con pruebas específicas del ataque.

## 4. Alternativas descartadas

| Alternativa | Por qué no |
|-------------|------------|
| Backend en **Rust** | La app depende de la BD y de la red, no de la CPU. Obliga a separar el frontend del backend, duplicar tipos y desarrollar más lento, con menos librerías maduras para login y correo |
| Backend en **Java / Python** | Obliga a separar el frontend del backend. Python podría volver más adelante como servicio aparte para recomendaciones con *machine learning* |
| **Prisma** | Le cuestan los triggers, funciones y particiones del diseño |
| **Drizzle** | Válido, pero el SQL avanzado igual iría aparte. Con SQL puro hay una sola fuente de verdad |
| **Supabase** como plataforma | Se descartó por ahora para no atarse a un proveedor. Postgres, S3 y SMTP son estándar y Supabase puede ser el alojamiento más adelante |
| **Redis** para colas | pg-boss usa la misma Postgres: una pieza menos |

## 5. Estructura prevista del repositorio

```
sonora/
├─ db/
│  ├─ migrations/        # .sql de dbmate (fuente de verdad del esquema)
│  └─ seed/              # datos de prueba
├─ src/
│  ├─ app/               # rutas de Next.js (páginas y API)
│  ├─ components/        # UI (shadcn/ui + propios)
│  ├─ server/
│  │  ├─ db/             # cliente Kysely + tipos generados
│  │  ├─ auth/           # Better Auth
│  │  ├─ music/          # MusicProvider: deezer.ts, itunes.ts
│  │  ├─ reco/           # servicio de recomendaciones
│  │  ├─ storage/        # cliente S3
│  │  └─ email/          # plantillas y envío
│  ├─ worker/            # proceso de pg-boss (tareas programadas)
│  └─ lib/               # utilidades compartidas
├─ tests/                # Vitest (incluye privacidad) y Playwright
├─ docker-compose.yml
└─ .env.example
```
