import { z } from "zod";
import { setPrivacy } from "@/server/modules/users";
import { readJson, route } from "@/server/http/route";

export const PUT = route("user", async (req, { viewer }) => {
  const { isPrivate } = await readJson(req, z.object({ isPrivate: z.boolean() }));
  await setPrivacy(viewer!, isPrivate);
  return { ok: true };
});
