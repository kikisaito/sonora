import { removeGroupMember } from "@/server/modules/social";
import { route } from "@/server/http/route";

export const DELETE = route<{ groupId: string; userId: string }>("user", async (_req, { viewer, params }) => {
  await removeGroupMember(viewer!, params.groupId, params.userId);
  return { ok: true };
});
