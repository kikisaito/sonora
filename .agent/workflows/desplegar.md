---
description: Desplegar Sonora a producción (Vercel + Railway) después de hacer push a main
---

1. Pasa `/probar` y haz commit y push a `main` (no hay force-push).
2. **Web**: Vercel despliega solo desde `main`.
3. **Railway**, en este orden (proyecto 034623d4-ecb9-4149-977a-689775cdd5a9, entorno 5c891d90-ab4a-4491-a13f-2746499d8455):
   1. `sonora-worker` (03c90fe3-b565-4cb7-ac5d-d7b52a8eb793): su pre-deploy aplica las migraciones. Despliega el último commit (MCP de Railway: `redeploy` con `latestCommit`, o en el panel Ctrl+K → «Deploy Latest Commit») y espera a SUCCESS.
   2. `sonora-api` (31b28d04-092f-43be-9dce-d466590d1877): igual, después del worker.
   Si no hay migraciones nuevas, basta con la API.
4. Comprueba: `curl -s https://sonora.kikisait0.me/api/health` debe devolver `"status":"ok"`.
5. Nunca cambies variables de entorno con secretos: eso lo hace la persona en el panel.
