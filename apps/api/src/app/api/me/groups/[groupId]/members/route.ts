import { z } from "zod";
import { addGroupMember, listGroupMembers } from "@/server/modules/social";
import { readJson, route } from "@/server/http/route";

export const GET = route<{ groupId: string }>("user", async (_req, { viewer, params }) => ({
  members: await listGroupMembers(viewer!, params.groupId),
}));

export const POST = route<{ groupId: string }>("user", async (req, { viewer, params }) => {
  const { userId } = await readJson(req, z.object({ userId: z.string() }));
  await addGroupMember(viewer!, params.groupId, userId);
  return { ok: true };
});
