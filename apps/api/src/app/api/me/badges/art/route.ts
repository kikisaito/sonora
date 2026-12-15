import { z } from "zod";
import { setBadgeArt } from "@/server/modules/badges";
import { readJson, route } from "@/server/http/route";

/** Elegir la chapa de una de mis insignias: { badge, art } (solo del catálogo). */
export const PUT = route("user", async (req, { viewer }) => setBadgeArt(viewer!, await readJson(req, z.object({ badge: z.string(), art: z.string() }))));
