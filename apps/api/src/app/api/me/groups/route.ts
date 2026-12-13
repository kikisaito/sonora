import { z } from "zod";
import { createGroup, listMyGroups } from "@/server/modules/social";
import { readJson, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer }) => ({ groups: await listMyGroups(viewer!) }));

export const POST = route("user", async (req, { viewer }) => {
  const { name } = await readJson(req, z.object({ name: z.string() }));
  return createGroup(viewer!, name);
});
