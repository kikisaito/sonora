import { z } from "zod";
import { clearStatus, setStatus } from "@/server/modules/space";
import { readJson, route } from "@/server/http/route";

export const PUT = route("user", async (req, { viewer }) => {
  await setStatus(viewer!, (await readJson(req, z.object({}).loose())) as never);
  return { ok: true };
});

export const DELETE = route("user", async (_req, { viewer }) => {
  await clearStatus(viewer!);
  return { ok: true };
});
