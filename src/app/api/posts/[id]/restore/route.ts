import { restorePost } from "@/server/modules/posts";
import { route } from "@/server/http/route";

export const POST = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await restorePost(viewer!, params.id);
  return { ok: true };
});
