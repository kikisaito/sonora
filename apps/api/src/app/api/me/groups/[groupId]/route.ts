import { z } from "zod";
import { deleteGroup, renameGroup } from "@/server/modules/social";
import { readJson, route } from "@/server/http/route";

export const PATCH = route<{ groupId: string }>("user", async (req, { viewer, params }) => {
  const { name } = await readJson(req, z.object({ name: z.string() }));
  await renameGroup(viewer!, params.groupId, name);
  return { ok: true };
});

export const DELETE = route<{ groupId: string }>("user", async (_req, { viewer, params }) => {
  await deleteGroup(viewer!, params.groupId);
  return { ok: true };
});
