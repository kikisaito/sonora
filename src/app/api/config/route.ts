import { playerMode } from "@/server/modules/catalog";
import { route } from "@/server/http/route";

/** Configuración pública que necesita la interfaz (sin secretos). */
export const GET = route("public", async () => ({ playerMode: playerMode() }));
