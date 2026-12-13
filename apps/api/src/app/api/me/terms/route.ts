import { acceptTerms } from "@/server/modules/users";
import { route } from "@/server/http/route";

export const POST = route("session", async (_req, { viewer }) => {
  await acceptTerms(viewer!);
  return { ok: true };
});
