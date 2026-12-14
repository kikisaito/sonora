import { z } from "zod";
import { completeOnboarding, getMyAccount } from "@/server/modules/users";
import { readJson, requestMeta, route } from "@/server/http/route";

export const POST = route("session", async (req, { viewer }) => {
  await completeOnboarding(viewer!, (await readJson(req, z.record(z.string(), z.unknown()))) as never, requestMeta(req));
  return getMyAccount(viewer!);
});
