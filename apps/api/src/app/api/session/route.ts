import { getMyAccount } from "@/server/modules/users";
import { route } from "@/server/http/route";

/**
 * ¿Hay sesión? Responde 200 con la cuenta o con null. La web la usa al
 * arrancar: así, sin sesión, el navegador no registra un 401 como error.
 * /api/me sigue exigiendo sesión.
 */
export const GET = route("session-optional", async (_req, { viewer }) => ({ account: viewer ? await getMyAccount(viewer) : null }));
