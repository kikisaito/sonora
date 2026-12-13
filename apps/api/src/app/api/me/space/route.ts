import { z } from "zod";
import { saveSpace } from "@/server/modules/space";
import { readJson, route } from "@/server/http/route";

/** Guarda el Space completo (la validación detallada la hace el módulo). */
export const PUT = route("user", async (req, { viewer }) => saveSpace(viewer!, await readJson(req, z.object({ tiles: z.array(z.unknown()) }).loose()) as never));
