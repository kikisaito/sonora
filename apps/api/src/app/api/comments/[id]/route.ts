import { deleteComment } from "@/server/modules/comments";
import { route } from "@/server/http/route";

export const DELETE = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await deleteComment(viewer!, params.id);
  return { ok: true };
});
