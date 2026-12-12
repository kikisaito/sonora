import { z } from "zod";
import { completeOnboarding, getMyAccount } from "@/server/modules/users";
import { readJson, route } from "@/server/http/route";

export const POST = route("session", async (req, { viewer }) => {
  await completeOnboarding(viewer!, await readJson(req, z.record(z.string(), z.unknown())) as never);
  return getMyAccount(viewer!);
});
