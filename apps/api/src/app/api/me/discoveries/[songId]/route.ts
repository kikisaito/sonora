import { forgetDiscovery } from "@/server/modules/interactions";
import { route } from "@/server/http/route";

export const DELETE = route<{ songId: string }>("user", async (_req, { viewer, params }) => {
  await forgetDiscovery(viewer!, params.songId);
  return { ok: true };
});
