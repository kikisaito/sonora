---
description: Retomar el trabajo de Sonora donde se quedó (lee el estado y comprueba que todo esté en verde)
---

1. Lee `.agent/SESION.md` (estado, pendientes y cómo probar) y `AGENTS.md`.
2. Comprueba el repositorio: `git status` y `git log --oneline -5` (rama `main`, al día con `origin`).
// turbo
3. Comprueba producción: `curl -s https://sonora.kikisait0.me/api/health` debe devolver `"status":"ok"`.
4. Resume a la persona, en español, en qué punto está el proyecto y qué queda pendiente, y pregúntale qué quiere hacer.
5. Al cerrar una tarea grande, actualiza `.agent/SESION.md` en el mismo commit.
