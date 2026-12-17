---
trigger: always_on
description: Reglas del proyecto Sonora (siempre activas)
---

# Sonora

- **Responde siempre en español.** La persona dueña del proyecto escribe en español y quiere las respuestas en español.
- La guía completa del proyecto es `AGENTS.md` (raíz): estructura, comandos, reglas de arquitectura y de seguridad obligatorias, mapa de módulos y lecciones aprendidas. Léela antes de cambiar código.
- Lee también `docs/ARQUITECTURA.md`, `docs/BACKEND.md`, `docs/SEGURIDAD.md` y `docs/AUDITORIA_NORMAS.md` según la tarea.
- Estado actual y pendientes: `.agent/SESION.md` (empieza con `/continuar`).
- Workflows del proyecto: `/continuar`, `/migrar`, `/probar`, `/desplegar`, `/nueva-funcion` (carpeta `.agent/workflows`). En OpenCode son los mismos comandos (`.opencode/commands`, que remiten a esos workflows).

## Límites (no negociables)

- Nunca pegues, escribas ni pidas secretos (claves, tokens, contraseñas) en el chat ni en archivos del repo. Viven solo en Railway y Vercel y los pone la persona.
- No desactives protecciones de Windows (Control de aplicaciones bloquea `dbmate.exe`: usa `scripts/migrar-docker.sh`).
- No uses `--no-verify`, no hagas force-push (la rama `main` lo prohíbe) y no borres datos de producción.
- Aceptar condiciones de terceros, comprar o publicar algo fuera del repo lo decide la persona.
- No ejecutes Prettier sobre carpetas enteras.
- Antes de cada commit: `npm run typecheck`, `npm run lint` y las pruebas deben pasar. Commits en español con prefijo convencional y la documentación actualizada en el mismo commit.
