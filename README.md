# Sonora

Red social para descubrir música: un feed tipo Pinterest donde cada publicación es una canción (con su preview), una foto y un dato.

## Documentación

| Documento | Contenido |
|-----------|-----------|
| [docs/REQUISITOS.md](docs/REQUISITOS.md) | Alcance del MVP, roles, historias de usuario y reglas de negocio |
| [docs/DISENO_BD.md](docs/DISENO_BD.md) | Diseño de la base de datos (v0.2, tras la prueba de estrés) |
| [docs/STACK.md](docs/STACK.md) | Stack tecnológico y alternativas descartadas |
| [docs/BACKEND.md](docs/BACKEND.md) | Arquitectura del backend y sus módulos |
| [docs/prototipo/](docs/prototipo/index.html) | Prototipo inicial en un solo HTML |

## Puesta en marcha (local)

Requisitos: Node 24 y Docker Desktop.

```bash
cp .env.example .env
npm install
npm run infra:up          # Postgres (5442), Postgres de pruebas (5443), RustFS (9000/9001), Mailpit (8025)
npm run db:migrate        # aplica las migraciones de db/migrations
npm run db:test:migrate   # migra también la BD de pruebas
npm test                  # pruebas con Vitest
npm run dev               # app en http://localhost:3000
```

| Comando | Qué hace |
|---------|----------|
| `npm run db:new <nombre>` | Crea una migración SQL nueva |
| `npm run db:rollback` | Deshace la última migración |
| `npm run db:types` | Regenera los tipos de Kysely desde la BD |
| `npm run typecheck` | Comprueba los tipos de TypeScript |
| `npm run worker` | Arranca el proceso de tareas en segundo plano |
