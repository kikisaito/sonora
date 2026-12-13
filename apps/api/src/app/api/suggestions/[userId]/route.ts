import { dismissSuggestion } from "@/server/modules/reco";
import { UUID_RE } from "@/server/core/pagination";
import { AppError } from "@/server/core/errors";
import { route } from "@/server/http/route";

export const DELETE = route<{ userId: string }>("user", async (_req, { viewer, params }) => {
  if (!UUID_RE.test(params.userId)) throw new AppError("NOT_FOUND", "No encontrado");
  await dismissSuggestion(viewer!, params.userId);
  return { ok: true };
});
