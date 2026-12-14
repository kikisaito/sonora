import { z } from "zod";
import { updateArcoRequest } from "@/server/modules/privacy";
import { readJson, route } from "@/server/http/route";

export const PATCH = route<{ id: string }>("staff", async (req, { viewer, params }) => {
  await updateArcoRequest(viewer!, params.id, (await readJson(req, z.object({ status: z.string(), response: z.string().nullish() }))) as never);
  return { ok: true };
});
