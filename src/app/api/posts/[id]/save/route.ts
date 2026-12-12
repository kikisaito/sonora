import { save, unsave } from "@/server/modules/interactions";
import { route } from "@/server/http/route";

export const POST = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await save(viewer!, params.id);
  return { ok: true };
});

export const DELETE = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await unsave(viewer!, params.id);
  return { ok: true };
});
