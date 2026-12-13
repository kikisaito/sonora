import { removeFollower } from "@/server/modules/social";
import { route } from "@/server/http/route";

export const DELETE = route<{ userId: string }>("user", async (_req, { viewer, params }) => {
  await removeFollower(viewer!, params.userId);
  return { ok: true };
});
