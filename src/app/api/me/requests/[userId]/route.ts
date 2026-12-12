import { z } from "zod";
import { acceptFollowRequest, rejectFollowRequest } from "@/server/modules/social";
import { readJson, route } from "@/server/http/route";

export const POST = route<{ userId: string }>("user", async (req, { viewer, params }) => {
  const { action } = await readJson(req, z.object({ action: z.enum(["accept", "reject"]) }));
  if (action === "accept") await acceptFollowRequest(viewer!, params.userId);
  else await rejectFollowRequest(viewer!, params.userId);
  return { ok: true };
});
