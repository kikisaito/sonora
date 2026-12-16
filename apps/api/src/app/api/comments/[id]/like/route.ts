import { likeComment } from "@/server/modules/comments";
import { route } from "@/server/http/route";

/** Dar «me gusta» (nota musical) a un comentario. */
export const POST = route<{ id: string }>("user", async (_req, { viewer, params }) => likeComment(viewer!, params.id, true));

/** Quitarlo. */
export const DELETE = route<{ id: string }>("user", async (_req, { viewer, params }) => likeComment(viewer!, params.id, false));
