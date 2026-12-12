import { z } from "zod";
import { getPlayable, recordPlay } from "@/server/modules/playback";
import { readJson, route } from "@/server/http/route";

/** URL de la preview (null = "Audio no disponible"). */
export const GET = route<{ id: string }>("user", async (_req, { viewer, params }) => ({ playable: await getPlayable(viewer!, params.id) }));

/** Registrar una reproducción (cuenta desde 5 s, una por día). */
export const POST = route<{ id: string }>("user", async (req, { viewer, params }) => {
  const { listenedMs } = await readJson(req, z.object({ listenedMs: z.number().int().nonnegative().max(3_600_000) }));
  return { counted: await recordPlay(viewer!, params.id, listenedMs) };
});
