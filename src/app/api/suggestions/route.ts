import { listSuggestions } from "@/server/modules/reco";
import { route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer }) => ({ suggestions: await listSuggestions(viewer!) }));
