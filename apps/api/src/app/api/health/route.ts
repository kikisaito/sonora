import { checkHealth } from "@/server/core/health";
import { route } from "@/server/http/route";

/** Salud del servicio para el balanceador y la monitorización. */
export const GET = route("public", () => checkHealth());
