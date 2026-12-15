import { lyricsForPost } from "@/server/modules/lyrics";
import { route } from "@/server/http/route";

/** Letra del fragmento de la publicación (tiempos en la vista previa), o null. */
export const GET = route<{ id: string }>("user", async (_req, { viewer, params }) => ({ lyrics: await lyricsForPost(viewer!, params.id) }));
