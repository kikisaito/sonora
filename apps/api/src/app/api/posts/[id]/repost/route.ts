import { repost, unrepost } from "@/server/modules/interactions";
import { route } from "@/server/http/route";

/** Compartir en el perfil (pestaña «Reposts») o dejar de compartir. */
export const POST = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await repost(viewer!, params.id);
  return { ok: true };
});

export const DELETE = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await unrepost(viewer!, params.id);
  return { ok: true };
});
