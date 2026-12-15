import { getMetrics } from "@/server/modules/metrics";
import { route } from "@/server/http/route";

/** Métricas de Sonora: solo la cuenta dueña (dev con MFA). */
export const GET = route("staff", async (_req, { viewer }) => getMetrics(viewer));
