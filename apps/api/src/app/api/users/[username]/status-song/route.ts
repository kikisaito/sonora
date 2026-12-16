import { statusPlayable } from "@/server/modules/space";
import { route } from "@/server/http/route";

/** La canción del estado de alguien, para escucharla (null = audio no disponible). */
export const GET = route<{ username: string }>("user", async (_req, { viewer, params }) => ({ playable: await statusPlayable(viewer!, params.username) }));
