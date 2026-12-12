import { z } from "zod";
import { report } from "@/server/modules/moderation";
import { readJson, route } from "@/server/http/route";

export const POST = route("user", async (req, { viewer }) => {
  await report(viewer!, (await readJson(req, z.record(z.string(), z.unknown()))) as never);
  return { ok: true };
});
