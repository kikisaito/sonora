import { acceptTerms } from "@/server/modules/users";
import { requestMeta, route } from "@/server/http/route";

export const POST = route("session", async (req, { viewer }) => {
  await acceptTerms(viewer!, requestMeta(req));
  return { ok: true };
});
